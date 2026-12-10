"""Credential migration, crash recovery, concurrency and secret leakage."""

from __future__ import annotations

import json
import threading
from pathlib import Path

import pytest

from nexus_api.providers.config import ProviderTrust
from nexus_api.providers.credentials import ProviderCredentials
from nexus_api.providers.secrets import (
    KeyringSecretStore,
    SecretBackendStatus,
    SecretStoreUnavailable,
    SessionSecretStore,
)
from nexus_api.storage.repository import Repository

SECRET = "sk-test-MIGRATE-9f3a7c"
FINGERPRINT_URL = "http://127.0.0.1:11434"


def _repo(tmp_path: Path) -> Repository:
    repository = Repository(tmp_path / "cred.db")
    repository.save_provider_config(url=FINGERPRINT_URL, model="m1", secret_ref=None, fingerprint=None)
    record = repository.get_provider_config() or {}
    record["apiKey"] = SECRET
    repository._write_provider_record(record)
    return repository


def _creds(repo: Repository, store=None) -> ProviderCredentials:
    store = store or SessionSecretStore()
    return ProviderCredentials(
        repo,
        store=store,
        backend=SecretBackendStatus(name="tests.memory", secure=True, detail="test"),
    )


def test_migration_moves_key_out_of_sqlite(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    store = SessionSecretStore()
    creds = _creds(repo, store)
    state = creds.load()

    assert creds.migration_state == "migrated"
    record = repo.get_provider_config() or {}
    assert "apiKey" not in record
    assert record["secretRef"]
    assert record["fingerprint"] == creds.endpoint().fingerprint
    assert store.get(record["secretRef"]) == SECRET
    assert state.secret_present is True

    records = repo.list_secret_records()
    assert [item["state"] for item in records] == ["active"]

    # The key is gone from the database file and its WAL after cleanup.
    for suffix in ("", "-wal"):
        path = Path(repo.db_path + suffix)
        if path.exists():
            assert SECRET.encode() not in path.read_bytes()


def test_migration_is_idempotent(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    store = SessionSecretStore()
    _creds(repo, store).load()
    first = repo.get_provider_config()
    _creds(repo, store).load()
    assert repo.get_provider_config() == first
    assert len(repo.list_secret_records()) == 1


def test_store_failure_preserves_the_usable_configuration(tmp_path: Path) -> None:
    repo = _repo(tmp_path)

    class BrokenStore(SessionSecretStore):
        def set(self, ref: str, value: str) -> None:
            raise SecretStoreUnavailable("credential store is locked")

    creds = _creds(repo, BrokenStore())
    state = creds.load()
    record = repo.get_provider_config() or {}

    assert creds.migration_state == "deferred"
    assert record.get("apiKey") == SECRET  # still usable, never lost
    assert state.secret_present is True
    assert state.warning and "retried" in state.warning
    assert SECRET not in (state.warning or "")

    # A later attempt with a working store completes the migration.
    retry = _creds(repo, SessionSecretStore())
    retry.load()
    assert retry.migration_state == "migrated"
    assert "apiKey" not in (repo.get_provider_config() or {})


def test_crash_after_store_write_before_sqlite_update(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    store = SessionSecretStore()

    original = repo.finish_key_migration
    calls = {"n": 0}

    def failing(*, ref: str, fingerprint: str) -> bool:
        calls["n"] += 1
        raise SecretStoreUnavailable("simulated crash before the database update")

    repo.finish_key_migration = failing  # type: ignore[assignment]
    first = _creds(repo, store)
    state = first.load()
    assert state.warning is not None
    assert calls["n"] == 1

    repo.finish_key_migration = original  # type: ignore[assignment]
    second = _creds(repo, store)
    second.load()
    assert second.migration_state == "migrated"
    record = repo.get_provider_config() or {}
    assert "apiKey" not in record
    assert store.get(record["secretRef"]) == SECRET


def test_crash_before_store_write_retries_safely(tmp_path: Path) -> None:
    repo = _repo(tmp_path)

    class FailFirstSet(SessionSecretStore):
        def __init__(self) -> None:
            super().__init__()
            self.failed = False

        def set(self, ref: str, value: str) -> None:
            if not self.failed:
                self.failed = True
                raise SecretStoreUnavailable("simulated crash")
            super().set(ref, value)

    store = FailFirstSet()
    _creds(repo, store).load()
    _creds(repo, store).load()
    record = repo.get_provider_config() or {}
    assert "apiKey" not in record
    assert store.get(record["secretRef"]) == SECRET


def test_concurrent_migration_creates_one_secret(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    store = SessionSecretStore()
    errors: list[Exception] = []

    def migrate() -> None:
        try:
            _creds(repo, store).load()
        except Exception as exc:  # pragma: no cover - failure path
            errors.append(exc)

    threads = [threading.Thread(target=migrate) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert not errors
    assert len(repo.list_secret_records()) == 1
    assert repo.list_secret_records()[0]["state"] == "active"


def test_missing_keyring_entry_is_reported_not_crashing(tmp_path: Path) -> None:
    repo = Repository(tmp_path / "missing.db")
    repo.save_provider_config(
        url=FINGERPRINT_URL, model="m", secret_ref="prsk_missing", fingerprint="abc"
    )
    repo.create_secret_record("prsk_missing", "abc", "active")
    state = _creds(repo, SessionSecretStore()).load()
    assert state.secret_present is False
    assert state.needs_reentry is True
    assert state.warning is not None


def test_active_secret_is_not_deleted_by_cleanup(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    store = SessionSecretStore()
    creds = _creds(repo, store)
    creds.load()
    record = repo.get_provider_config() or {}
    active = record["secretRef"]
    repo.create_secret_record("prsk_orphan", "deadbeef", "orphan")
    store.set("prsk_orphan", "unused")
    assert creds.cleanup_orphans() == 1
    assert store.get(active) == SECRET
    assert store.get("prsk_orphan") is None


def test_key_never_appears_in_logs_or_errors(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level("DEBUG")
    repo = _repo(tmp_path)
    creds = _creds(repo, SessionSecretStore())
    creds.load()
    creds.save(
        url=FINGERPRINT_URL,
        model="m",
        api_key=SECRET,
        clear_api_key=False,
        trust=ProviderTrust(),
    )
    assert SECRET not in caplog.text
    assert SECRET not in repr(creds.load())


def test_save_without_a_store_keeps_the_previous_configuration(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    _creds(repo, SessionSecretStore()).load()
    before = repo.get_provider_config()

    class BrokenStore(SessionSecretStore):
        def set(self, ref: str, value: str) -> None:
            raise SecretStoreUnavailable("locked")

    creds = _creds(repo, BrokenStore())
    with pytest.raises(Exception) as exc:
        creds.save(
            url="http://127.0.0.1:11434",
            model="m2",
            api_key="new-key-value",
            clear_api_key=False,
            trust=ProviderTrust(),
        )
    assert "previous configuration" in str(exc.value)
    assert repo.get_provider_config() == before


def test_schema_migration_preserves_existing_rows(tmp_path: Path) -> None:
    import sqlite3

    path = tmp_path / "legacy.db"
    conn = sqlite3.connect(path)
    conn.executescript(
        """
        CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT,
            objective TEXT, status TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE tasks (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL,
            status TEXT NOT NULL, ordering INTEGER NOT NULL, created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL);
        CREATE TABLE activity (id TEXT PRIMARY KEY, type TEXT NOT NULL, at TEXT NOT NULL,
            project_id TEXT, data TEXT);
        CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE runs (id TEXT PRIMARY KEY, project_id TEXT, payload TEXT NOT NULL,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE run_events (run_id TEXT NOT NULL, seq INTEGER NOT NULL, payload TEXT NOT NULL,
            PRIMARY KEY (run_id, seq));
        CREATE TABLE documents (id TEXT PRIMARY KEY, project_id TEXT, title TEXT NOT NULL,
            filename TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL,
            page_count INTEGER, status TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE pages (document_id TEXT NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL,
            PRIMARY KEY (document_id, page));
        CREATE TABLE chunks (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, page INTEGER NOT NULL,
            char_start INTEGER NOT NULL, char_end INTEGER NOT NULL, text TEXT NOT NULL,
            normalized TEXT NOT NULL);
        CREATE VIRTUAL TABLE chunks_fts USING fts5(chunk_id UNINDEXED, normalized);
        INSERT INTO projects VALUES('prj_keep','Keep me',NULL,NULL,'active','[]','2026-01-01','2026-01-01');
        """
    )
    conn.commit()
    conn.close()

    repo = Repository(path)
    assert repo.schema_version() == 9
    assert [p.name for p in repo.list_projects()] == ["Keep me"]
    records = repo.list_secret_records()
    assert records == []
    assert repo.schema_version() == 9


def test_keyring_store_verifies_each_write() -> None:
    values: dict[str, str] = {}

    class FakeWindowVault:
        @staticmethod
        def set_password(service, ref, value):
            values[ref] = value

        @staticmethod
        def get_password(service, ref):
            return values.get(ref)

        @staticmethod
        def delete_password(service, ref):
            values.pop(ref, None)

    class FakeModule:
        @staticmethod
        def get_keyring():
            return FakeWindowVault

        set_password = staticmethod(FakeWindowVault.set_password)
        get_password = staticmethod(FakeWindowVault.get_password)
        delete_password = staticmethod(FakeWindowVault.delete_password)

    store = KeyringSecretStore(FakeModule)
    store.set("ref1", SECRET)
    assert store.get("ref1") == SECRET
    store.delete("ref1")
    assert store.get("ref1") is None

    class LyingVault(FakeWindowVault):
        @staticmethod
        def set_password(service, ref, value):
            pass

    class LyingModule:
        @staticmethod
        def get_keyring():
            return LyingVault

        set_password = staticmethod(LyingVault.set_password)
        get_password = staticmethod(LyingVault.get_password)
        delete_password = staticmethod(LyingVault.delete_password)

    with pytest.raises(SecretStoreUnavailable):
        KeyringSecretStore(LyingModule).set("ref2", SECRET)
