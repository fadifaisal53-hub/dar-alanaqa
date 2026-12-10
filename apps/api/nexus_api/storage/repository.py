"""SQLite repository: projects, tasks, activity, preferences, runs and their event log.

Synchronous by design. FastAPI runs sync endpoints in a thread pool, so every
operation takes one lock around a single connection.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ..kernel.errors import NexusError, message_for
from ..kernel.models import (
    ActivityEvent,
    Document,
    ErrorBody,
    Project,
    Run,
    RunEvent,
    Task,
    UserPreferences,
)
from ..kernel.text import normalize

SCHEMA_VERSION = 9
PROVIDER_SECRET_STATES = frozenset({"pending", "active", "orphan"})


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


DEFAULT_PREFERENCES = UserPreferences()


class Repository:
    def __init__(self, db_path: Path | str) -> None:
        self.db_path = str(db_path)
        if self.db_path != ":memory:":
            Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA foreign_keys=ON")
        # Overwrite deleted cell content so a removed key does not linger in free pages.
        self._conn.execute("PRAGMA secure_delete=ON")
        self._create_schema()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def _create_schema(self) -> None:
        with self._lock:
            self._conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT,
                    objective TEXT,
                    status TEXT NOT NULL,
                    tags TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    status TEXT NOT NULL,
                    ordering INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS activity (
                    id TEXT PRIMARY KEY,
                    type TEXT NOT NULL,
                    at TEXT NOT NULL,
                    project_id TEXT,
                    data TEXT
                );
                CREATE TABLE IF NOT EXISTS preferences (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS runs (
                    id TEXT PRIMARY KEY,
                    project_id TEXT,
                    payload TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS run_events (
                    run_id TEXT NOT NULL,
                    seq INTEGER NOT NULL,
                    payload TEXT NOT NULL,
                    PRIMARY KEY (run_id, seq)
                );
                CREATE TABLE IF NOT EXISTS documents (
                    id TEXT PRIMARY KEY,
                    project_id TEXT,
                    title TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    mime_type TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    page_count INTEGER,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS pages (
                    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                    page INTEGER NOT NULL,
                    text TEXT NOT NULL,
                    PRIMARY KEY (document_id, page)
                );
                CREATE TABLE IF NOT EXISTS chunks (
                    id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                    page INTEGER NOT NULL,
                    char_start INTEGER NOT NULL,
                    char_end INTEGER NOT NULL,
                    text TEXT NOT NULL,
                    normalized TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS chunks_document ON chunks(document_id);
                CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                    chunk_id UNINDEXED,
                    normalized,
                    tokenize='unicode61 remove_diacritics 2'
                );
                """
            )
            self._conn.commit()
            row = self._conn.execute("SELECT value FROM preferences WHERE key = 'preferences'").fetchone()
            if row is None:
                self._conn.execute(
                    "INSERT INTO preferences(key, value) VALUES('preferences', ?)",
                    (DEFAULT_PREFERENCES.model_dump_json(by_alias=True),),
                )
                self._conn.commit()
            self._migrate_schema()

    # ------------------------------------------------------------ migrations --
    def schema_version(self) -> int:
        with self._lock:
            return int(self._conn.execute("PRAGMA user_version").fetchone()[0])

    def _migrate_schema(self) -> None:
        """Additive, idempotent migrations. Existing rows are never dropped."""
        with self._lock:
            version = int(self._conn.execute("PRAGMA user_version").fetchone()[0])
            if version >= SCHEMA_VERSION:
                return
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS provider_secrets (
                    ref TEXT PRIMARY KEY,
                    fingerprint TEXT NOT NULL,
                    state TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute("CREATE INDEX IF NOT EXISTS provider_secrets_state ON provider_secrets(state)")
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS study_artifacts (
                    id TEXT PRIMARY KEY,
                    document_id TEXT,
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS flashcards (
                    id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                    front TEXT NOT NULL,
                    back TEXT NOT NULL,
                    chunk_id TEXT,
                    page INTEGER,
                    difficulty TEXT NOT NULL DEFAULT 'medium',
                    topic TEXT,
                    explanation TEXT,
                    example TEXT,
                    last_reviewed TEXT,
                    next_review TEXT,
                    confidence INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS flashcard_reviews (
                    id TEXT PRIMARY KEY,
                    flashcard_id TEXT NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
                    reviewed_at TEXT NOT NULL,
                    confidence INTEGER NOT NULL,
                    next_review TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS study_questions (
                    id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                    question_text TEXT NOT NULL,
                    question_type TEXT NOT NULL,
                    options TEXT,
                    correct_answer TEXT NOT NULL,
                    explanation TEXT,
                    difficulty TEXT NOT NULL DEFAULT 'medium',
                    topic TEXT,
                    chunk_id TEXT,
                    page INTEGER,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS study_exams (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    document_ids TEXT NOT NULL,
                    question_ids TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS study_exam_results (
                    id TEXT PRIMARY KEY,
                    exam_id TEXT NOT NULL REFERENCES study_exams(id) ON DELETE CASCADE,
                    score INTEGER NOT NULL,
                    total INTEGER NOT NULL,
                    answers TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS visualizations (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    viz_type TEXT NOT NULL,
                    document_id TEXT,
                    pages TEXT,
                    data TEXT NOT NULL,
                    version TEXT NOT NULL DEFAULT '1',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS agent_runs (
                    id TEXT PRIMARY KEY,
                    goal TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    result TEXT,
                    error TEXT
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS agent_tasks (
                    id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    agent_id TEXT NOT NULL,
                    capability TEXT NOT NULL,
                    status TEXT NOT NULL,
                    depends_on TEXT,
                    input TEXT,
                    output TEXT,
                    error TEXT,
                    verification_status TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY(run_id) REFERENCES agent_runs(id)
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS agent_messages (
                    id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    task_id TEXT,
                    sender TEXT NOT NULL,
                    receiver TEXT NOT NULL,
                    message_type TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    correlation_id TEXT
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS agent_verifications (
                    id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    details TEXT,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'user',
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS jobs (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL,
                    status TEXT NOT NULL,
                    payload TEXT,
                    result TEXT,
                    error TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            # additive column
            try:
                self._conn.execute("ALTER TABLE documents ADD COLUMN owner_id TEXT")
            except Exception:
                pass
            for stmt in ("ALTER TABLE visualizations ADD COLUMN owner_id TEXT", "ALTER TABLE agent_runs ADD COLUMN owner_id TEXT", "ALTER TABLE flashcards ADD COLUMN owner_id TEXT", "ALTER TABLE study_exams ADD COLUMN owner_id TEXT", "ALTER TABLE jobs ADD COLUMN owner_id TEXT"):
                try:
                    self._conn.execute(stmt)
                except Exception:
                    pass
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS files (
                    id TEXT PRIMARY KEY,
                    owner_id TEXT,
                    storage_key TEXT NOT NULL,
                    mime_type TEXT,
                    size_bytes INTEGER,
                    content_hash TEXT,
                    backend TEXT,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
            self._conn.commit()
            self.cleanup_secret_remnants()

    # ------------------------------------------------------------- projects --
    def list_projects(self) -> list[Project]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM projects ORDER BY updated_at DESC").fetchall()
        return [self._project(row) for row in rows]

    def get_project(self, project_id: str) -> Project | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        return self._project(row) if row else None

    def create_project(
        self, name: str, description: str | None, objective: str | None
    ) -> Project:
        at = now_iso()
        project = Project(
            id=new_id("prj"),
            name=name,
            description=description or None,
            objective=objective or None,
            status="active",
            tags=[],
            created_at=at,
            updated_at=at,
        )
        with self._lock:
            self._conn.execute(
                "INSERT INTO projects(id, name, description, objective, status, tags, created_at, updated_at)"
                " VALUES(?,?,?,?,?,?,?,?)",
                (
                    project.id,
                    project.name,
                    project.description,
                    project.objective,
                    project.status,
                    json.dumps(project.tags),
                    project.created_at,
                    project.updated_at,
                ),
            )
            self._conn.commit()
            self._record_activity("project.created", project.id, {"name": project.name}, at)
        return project

    def set_project_status(self, project_id: str, status: str) -> Project | None:
        at = now_iso()
        with self._lock:
            row = self._conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
            if row is None:
                return None
            self._conn.execute(
                "UPDATE projects SET status = ?, updated_at = ? WHERE id = ?",
                (status, at, project_id),
            )
            self._conn.commit()
            self._record_activity(
                "project.archived" if status == "archived" else "project.restored",
                project_id,
                {"name": row["name"]},
                at,
            )
        return self.get_project(project_id)

    # ---------------------------------------------------------------- tasks --
    def list_all_tasks(self) -> list[Task]:
        return self.list_tasks(None)

    def list_tasks(self, project_id: str | None = None) -> list[Task]:
        with self._lock:
            if project_id:
                rows = self._conn.execute(
                    "SELECT * FROM tasks WHERE project_id = ? ORDER BY ordering, created_at",
                    (project_id,),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM tasks ORDER BY project_id, ordering, created_at"
                ).fetchall()
        return [self._task(row) for row in rows]

    def create_task(self, project_id: str, title: str) -> Task | None:
        at = now_iso()
        with self._lock:
            if self._conn.execute("SELECT 1 FROM projects WHERE id = ?", (project_id,)).fetchone() is None:
                return None
            count = self._conn.execute(
                "SELECT COUNT(*) AS n FROM tasks WHERE project_id = ?", (project_id,)
            ).fetchone()["n"]
            task = Task(
                id=new_id("tsk"),
                project_id=project_id,
                title=title,
                status="todo",
                order=int(count),
                created_at=at,
                updated_at=at,
            )
            self._conn.execute(
                "INSERT INTO tasks(id, project_id, title, status, ordering, created_at, updated_at)"
                " VALUES(?,?,?,?,?,?,?)",
                (task.id, task.project_id, task.title, task.status, task.order, at, at),
            )
            self._conn.commit()
            self._record_activity("task.added", project_id, {"title": title}, at)
        return task

    def set_task_status(self, task_id: str, status: str) -> Task | None:
        at = now_iso()
        with self._lock:
            row = self._conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if row is None:
                return None
            self._conn.execute(
                "UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?", (status, at, task_id)
            )
            self._conn.commit()
            self._record_activity(
                "task.status",
                row["project_id"],
                {"title": row["title"], "status": status},
                at,
            )
            updated = self._conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        return self._task(updated)

    def delete_task(self, task_id: str) -> bool:
        at = now_iso()
        with self._lock:
            row = self._conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if row is None:
                return False
            self._conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
            self._conn.commit()
            self._record_activity(
                "task.removed", row["project_id"], {"title": row["title"]}, at
            )
        return True

    # ------------------------------------------------------------- activity --
    def list_activity(self, limit: int = 50) -> list[ActivityEvent]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM activity ORDER BY at DESC, rowid DESC LIMIT ?", (limit,)
            ).fetchall()
        return [self._activity(row) for row in rows]

    def _record_activity(
        self, event_type: str, project_id: str | None, data: dict[str, Any] | None, at: str
    ) -> ActivityEvent:
        event = ActivityEvent(
            id=new_id("evt"),
            type=event_type,
            at=at,
            project_id=project_id,
            data=data,
        )
        self._conn.execute(
            "INSERT INTO activity(id, type, at, project_id, data) VALUES(?,?,?,?,?)",
            (
                event.id,
                event.type,
                event.at,
                event.project_id,
                json.dumps(event.data) if event.data is not None else None,
            ),
        )
        self._conn.commit()
        return event

    # ---------------------------------------------------------- preferences --
    def get_preferences(self) -> UserPreferences:
        with self._lock:
            row = self._conn.execute(
                "SELECT value FROM preferences WHERE key = 'preferences'"
            ).fetchone()
        if row is None:
            return DEFAULT_PREFERENCES.model_copy()
        return UserPreferences.model_validate_json(row["value"])

    def save_preferences(self, preferences: UserPreferences) -> UserPreferences:
        with self._lock:
            self._conn.execute(
                "INSERT INTO preferences(key, value) VALUES('preferences', ?)"
                " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (preferences.model_dump_json(by_alias=True),),
            )
            self._conn.commit()
        return preferences

    # ----------------------------------------------------- provider config --
    def get_provider_config(self) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT value FROM preferences WHERE key = 'provider'"
            ).fetchone()
        if row is None:
            return None
        try:
            payload = json.loads(row["value"])
        except (TypeError, ValueError):
            return None
        return payload if isinstance(payload, dict) else None

    def _write_provider_record(self, record: dict[str, Any]) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO preferences(key, value) VALUES('provider', ?)"
                " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (json.dumps(record),),
            )
            self._conn.commit()

    def save_provider_config(
        self,
        *,
        url: str | None,
        model: str,
        secret_ref: str | None = None,
        fingerprint: str | None = None,
        trust: dict[str, Any] | None = None,
        key_state: str | None = None,
        timeout: float | None = None,
    ) -> None:
        """Store provider settings. The key itself never goes into this table."""
        record: dict[str, Any] = {
            "url": url,
            "model": model,
            "secretRef": secret_ref,
            "fingerprint": fingerprint,
            "trust": trust or {},
        }
        if timeout is not None:
            record["timeout"] = float(timeout)
        if key_state:
            record["keyState"] = key_state
        self._write_provider_record(record)

    def finish_key_migration(self, *, ref: str, fingerprint: str) -> bool:
        """Bind the secret reference and drop the plaintext key in one commit."""
        with self._lock:
            row = self._conn.execute(
                "SELECT value FROM preferences WHERE key = 'provider'"
            ).fetchone()
            if row is None:
                return False
            try:
                record = json.loads(row["value"])
            except (TypeError, ValueError):
                return False
            if not isinstance(record, dict):
                return False
            record["secretRef"] = ref
            record["fingerprint"] = fingerprint
            record.pop("apiKey", None)
            self._conn.execute(
                "UPDATE preferences SET value = ? WHERE key = 'provider'",
                (json.dumps(record),),
            )
            self._conn.commit()
            return True

    # ------------------------------------------------------- provider secrets --
    def list_secret_records(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT ref, fingerprint, state, created_at, updated_at FROM provider_secrets"
            ).fetchall()
        return [dict(row) for row in rows]

    def get_secret_record(self, ref: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT ref, fingerprint, state, created_at, updated_at"
                " FROM provider_secrets WHERE ref = ?",
                (ref,),
            ).fetchone()
        return dict(row) if row else None

    def create_secret_record(self, ref: str, fingerprint: str, state: str = "pending") -> dict[str, Any]:
        if state not in PROVIDER_SECRET_STATES:
            raise ValueError(f"unknown secret state {state}")
        at = now_iso()
        with self._lock:
            existing = self._conn.execute(
                "SELECT ref, fingerprint, state, created_at, updated_at"
                " FROM provider_secrets WHERE ref = ?",
                (ref,),
            ).fetchone()
            if existing is not None:
                return dict(existing)
            self._conn.execute(
                "INSERT INTO provider_secrets(ref, fingerprint, state, created_at, updated_at)"
                " VALUES(?,?,?,?,?)",
                (ref, fingerprint, state, at, at),
            )
            self._conn.commit()
        return {
            "ref": ref,
            "fingerprint": fingerprint,
            "state": state,
            "created_at": at,
            "updated_at": at,
        }

    def set_secret_state(self, ref: str, state: str) -> None:
        if state not in PROVIDER_SECRET_STATES:
            raise ValueError(f"unknown secret state {state}")
        with self._lock:
            self._conn.execute(
                "UPDATE provider_secrets SET state = ?, updated_at = ? WHERE ref = ?",
                (state, now_iso(), ref),
            )
            self._conn.commit()

    def delete_secret_record(self, ref: str) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM provider_secrets WHERE ref = ?", (ref,))
            self._conn.commit()

    def cleanup_secret_remnants(self) -> None:
        """Truncate the WAL and compact the file after a key leaves the table."""
        with self._lock:
            self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            self._conn.execute("VACUUM")
            self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")

    def shift_provider_secret_remnants(self) -> None:
        """Best-effort page reuse without a full VACUUM (called after saves)."""
        with self._lock:
            self._conn.execute("PRAGMA secure_delete=ON")
            self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")

    # ----------------------------------------------------------------- runs --
    def create_run(self, run: Run) -> Run:
        with self._lock:
            self._conn.execute(
                "INSERT INTO runs(id, project_id, payload, created_at, updated_at) VALUES(?,?,?,?,?)",
                (
                    run.id,
                    run.project_id,
                    run.model_dump_json(by_alias=True, exclude_none=True),
                    run.created_at,
                    run.updated_at,
                ),
            )
            self._conn.commit()
        return run

    def save_run(self, run: Run) -> Run:
        with self._lock:
            self._conn.execute(
                "UPDATE runs SET payload = ?, updated_at = ? WHERE id = ?",
                (
                    run.model_dump_json(by_alias=True, exclude_none=True),
                    run.updated_at,
                    run.id,
                ),
            )
            self._conn.commit()
        return run

    def get_run(self, run_id: str) -> Run | None:
        with self._lock:
            row = self._conn.execute("SELECT payload FROM runs WHERE id = ?", (run_id,)).fetchone()
        return Run.model_validate_json(row["payload"]) if row else None

    def append_event(
        self,
        run: Run,
        event_type: str,
        stage: str | None = None,
        stage_status: str | None = None,
    ) -> RunEvent:
        with self._lock:
            last = self._conn.execute(
                "SELECT COALESCE(MAX(seq), 0) AS seq FROM run_events WHERE run_id = ?", (run.id,)
            ).fetchone()["seq"]
            event = RunEvent(
                seq=int(last) + 1,
                run_id=run.id,
                type=event_type,  # type: ignore[arg-type]
                at=now_iso(),
                stage=stage,  # type: ignore[arg-type]
                stage_status=stage_status,  # type: ignore[arg-type]
                run=run,
            )
            self._conn.execute(
                "INSERT INTO run_events(run_id, seq, payload) VALUES(?,?,?)",
                (run.id, event.seq, event.model_dump_json(by_alias=True, exclude_none=True)),
            )
            self._conn.commit()
        return event

    def list_events(self, run_id: str, after_seq: int = 0) -> list[RunEvent]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT payload FROM run_events WHERE run_id = ? AND seq > ? ORDER BY seq",
                (run_id, after_seq),
            ).fetchall()
        return [RunEvent.model_validate_json(row["payload"]) for row in rows]

    # ----------------------------------------------------------- documents --
    def create_document(
        self,
        document: Document,
        pages: list[tuple[int, str]],
        chunks: list[tuple[int, int, int, str]],
    ) -> None:
        """Insert the document, pages, chunks and index in one transaction.

        Any failure rolls the whole ingestion back: no partial document row and
        no orphan chunks.
        """
        with self._lock:
            try:
                with self._conn:  # one transaction, rolls back on any exception
                    self._conn.execute(
                        "INSERT INTO documents(id, project_id, title, filename, mime_type,"
                        " size_bytes, page_count, status, created_at, owner_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
                        (
                            document.id,
                            document.project_id,
                            document.title,
                            document.filename,
                            document.mime_type,
                            document.size_bytes,
                            document.page_count,
                            document.status,
                            document.created_at,
                            getattr(document, "owner_id", None),
                        ),
                    )
                    self._conn.executemany(
                        "INSERT INTO pages(document_id, page, text) VALUES(?,?,?)",
                        [(document.id, page, text) for page, text in pages],
                    )
                    for page, char_start, char_end, text in chunks:
                        chunk_id = new_id("chk")
                        normalized = normalize(text)
                        self._conn.execute(
                            "INSERT INTO chunks(id, document_id, page, char_start, char_end, text, normalized)"
                            " VALUES(?,?,?,?,?,?,?)",
                            (
                                chunk_id,
                                document.id,
                                page,
                                char_start,
                                char_end,
                                text,
                                normalized,
                            ),
                        )
                        self._conn.execute(
                            "INSERT INTO chunks_fts(chunk_id, normalized) VALUES(?,?)",
                            (chunk_id, normalized),
                        )
            except sqlite3.Error as exc:
                raise NexusError(
                    "storage_error", detail="the document could not be stored; nothing was saved"
                ) from exc

    def list_documents(self, project_id: str | None = None, owner_id: str | None = None) -> list[Document]:
        with self._lock:
            if owner_id is None:
                # Only ownerless (legacy) records are visible without an owner context.
                if project_id:
                    rows = self._conn.execute(
                        "SELECT * FROM documents WHERE project_id = ? AND owner_id IS NULL ORDER BY created_at DESC",
                        (project_id,),
                    ).fetchall()
                else:
                    rows = self._conn.execute(
                        "SELECT * FROM documents WHERE owner_id IS NULL ORDER BY created_at DESC"
                    ).fetchall()
            else:
                if project_id:
                    rows = self._conn.execute(
                        "SELECT * FROM documents WHERE project_id = ? AND owner_id = ? ORDER BY created_at DESC",
                        (project_id, owner_id),
                    ).fetchall()
                else:
                    rows = self._conn.execute(
                        "SELECT * FROM documents WHERE owner_id = ? ORDER BY created_at DESC",
                        (owner_id,),
                    ).fetchall()
        return [self._document(row) for row in rows]

    def get_document(self, document_id: str, owner_id: str | None = None) -> Document | None:
        with self._lock:
            if owner_id is None:
                row = self._conn.execute(
                    "SELECT * FROM documents WHERE id = ? AND owner_id IS NULL", (document_id,)
                ).fetchone()
            else:
                row = self._conn.execute(
                    "SELECT * FROM documents WHERE id = ? AND owner_id = ?", (document_id, owner_id)
                ).fetchone()
        return self._document(row) if row else None

    def delete_document(self, document_id: str, owner_id: str | None = None) -> bool:
        with self._lock:
            if owner_id is None:
                row = self._conn.execute(
                    "SELECT 1 FROM documents WHERE id = ? AND owner_id IS NULL", (document_id,)
                ).fetchone()
            else:
                row = self._conn.execute(
                    "SELECT 1 FROM documents WHERE id = ? AND owner_id = ?", (document_id, owner_id)
                ).fetchone()
            if row is None:
                return False
            self._conn.execute(
                "DELETE FROM chunks_fts WHERE chunk_id IN"
                " (SELECT id FROM chunks WHERE document_id = ?)",
                (document_id,),
            )
            self._conn.execute("DELETE FROM documents WHERE id = ?", (document_id,))
            self._conn.commit()
        return True

    def count_ready_documents(self) -> int:
        with self._lock:
            row = self._conn.execute(
                "SELECT COUNT(*) AS n FROM documents WHERE status = 'ready'"
            ).fetchone()
        return int(row["n"])

    def search_chunks(
        self,
        match: str,
        *,
        limit: int,
        document_ids: list[str] | None = None,
        owner_id: str | None = None,
    ) -> list[dict[str, Any]]:
        sql = (
            "SELECT c.id AS chunk_id, c.document_id, d.title AS document_title,"
            " c.page, c.char_start, c.char_end, c.text, c.normalized,"
            " bm25(chunks_fts) AS rank"
            " FROM chunks_fts"
            " JOIN chunks c ON c.id = chunks_fts.chunk_id"
            " JOIN documents d ON d.id = c.document_id"
            " WHERE chunks_fts MATCH ? AND d.status = 'ready'"
        )
        params: list[Any] = [match]
        if document_ids:
            placeholders = ",".join("?" for _ in document_ids)
            sql += f" AND c.document_id IN ({placeholders})"
            params.extend(document_ids)
        if owner_id is None:
            sql += " AND d.owner_id IS NULL"
        else:
            sql += " AND d.owner_id = ?"
            params.append(owner_id)
        sql += " ORDER BY rank LIMIT ?"
        params.append(limit)
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        return [dict(row) for row in rows]

    def get_page_text(self, document_id: str, page: int) -> str | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT text FROM pages WHERE document_id = ? AND page = ?",
                (document_id, page),
            ).fetchone()
        return row["text"] if row else None

    # --------------------------------------------------------- study artifacts --
    def create_study_artifact(self, *, document_id: str | None, kind: str, title: str, content: str) -> str:
        artifact_id = new_id("art")
        with self._lock:
            self._conn.execute(
                "INSERT INTO study_artifacts(id, document_id, kind, title, content, created_at) VALUES(?,?,?,?,?,?)",
                (artifact_id, document_id, kind, title, content, now_iso()),
            )
            self._conn.commit()
        return artifact_id

    def list_study_artifacts(self, document_id: str | None = None, kind: str | None = None) -> list[dict[str, Any]]:
        sql = "SELECT * FROM study_artifacts WHERE 1=1"
        params: list[Any] = []
        if document_id:
            sql += " AND document_id = ?"
            params.append(document_id)
        if kind:
            sql += " AND kind = ?"
            params.append(kind)
        sql += " ORDER BY created_at DESC"
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        return [dict(row) for row in rows]

    # ------------------------------------------------------------- flashcards --
    def create_flashcard(
        self,
        *,
        document_id: str,
        front: str,
        back: str,
        chunk_id: str | None = None,
        page: int | None = None,
        difficulty: str = "medium",
        topic: str | None = None,
        explanation: str | None = None,
        example: str | None = None,
        owner_id: str | None = None,
    ) -> str:
        fid = new_id("fc")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO flashcards(id, document_id, front, back, chunk_id, page, difficulty, topic, explanation, example, created_at, owner_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                (fid, document_id, front, back, chunk_id, page, difficulty, topic, explanation, example, at, owner_id),
            )
            self._conn.commit()
        return fid

    def list_flashcards(self, document_id: str | None = None, owner_id: str | None = None) -> list[dict[str, Any]]:
        sql = "SELECT * FROM flashcards"
        params: list[Any] = []
        clauses = []
        if document_id:
            clauses.append("document_id = ?")
            params.append(document_id)
        if owner_id is None:
            clauses.append("owner_id IS NULL")
        else:
            clauses.append("owner_id = ?")
            params.append(owner_id)
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY created_at DESC"
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        return [dict(row) for row in rows]

    def get_flashcard(self, flashcard_id: str, owner_id: str | None = None) -> dict[str, Any] | None:
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT * FROM flashcards WHERE id = ? AND owner_id IS NULL", (flashcard_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT * FROM flashcards WHERE id = ? AND owner_id = ?", (flashcard_id, owner_id)).fetchone()
        return dict(row) if row else None

    def update_flashcard_review(self, flashcard_id: str, *, confidence: int, next_review: str, reviewed_at: str) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE flashcards SET last_reviewed=?, next_review=?, confidence=? WHERE id=?",
                (reviewed_at, next_review, confidence, flashcard_id),
            )
            self._conn.execute(
                "INSERT INTO flashcard_reviews(id, flashcard_id, reviewed_at, confidence, next_review) VALUES(?,?,?,?,?)",
                (new_id("rev"), flashcard_id, reviewed_at, confidence, next_review),
            )
            self._conn.commit()

    def flashcards_due(self, document_id: str | None = None) -> list[dict[str, Any]]:
        now = now_iso()
        sql = "SELECT * FROM flashcards WHERE (next_review IS NULL OR next_review <= ?)"
        params: list[Any] = [now]
        if document_id:
            sql += " AND document_id = ?"
            params.append(document_id)
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        return [dict(row) for row in rows]

    def count_flashcards(self, document_id: str | None = None) -> int:
        sql = "SELECT COUNT(*) AS n FROM flashcards"
        params: list[Any] = []
        if document_id:
            sql += " WHERE document_id = ?"
            params.append(document_id)
        with self._lock:
            row = self._conn.execute(sql, params).fetchone()
        return int(row["n"])

    # ------------------------------------------------------------- questions --
    def create_question(
        self,
        *,
        document_id: str,
        question_text: str,
        question_type: str,
        options: list[str] | None,
        correct_answer: str,
        explanation: str | None = None,
        difficulty: str = "medium",
        topic: str | None = None,
        chunk_id: str | None = None,
        page: int | None = None,
    ) -> str:
        qid = new_id("q")
        at = now_iso()
        import json as _json
        with self._lock:
            self._conn.execute(
                "INSERT INTO study_questions(id, document_id, question_text, question_type, options, correct_answer, explanation, difficulty, topic, chunk_id, page, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                (qid, document_id, question_text, question_type, _json.dumps(options) if options is not None else None, correct_answer, explanation, difficulty, topic, chunk_id, page, at),
            )
            self._conn.commit()
        return qid

    def list_questions(self, document_id: str | None = None) -> list[dict[str, Any]]:
        sql = "SELECT * FROM study_questions"
        params: list[Any] = []
        if document_id:
            sql += " WHERE document_id = ?"
            params.append(document_id)
        sql += " ORDER BY created_at DESC"
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        return [dict(row) for row in rows]

    # --------------------------------------------------------------- exams --
    def create_exam(self, *, title: str, document_ids: list[str], question_ids: list[str], owner_id: str | None = None) -> str:
        eid = new_id("exam")
        import json as _json
        with self._lock:
            self._conn.execute(
                "INSERT INTO study_exams(id, title, document_ids, question_ids, created_at, owner_id) VALUES(?,?,?,?,?,?)",
                (eid, title, _json.dumps(document_ids), _json.dumps(question_ids), now_iso(), owner_id),
            )
            self._conn.commit()
        return eid

    def get_exam(self, exam_id: str, owner_id: str | None = None) -> dict[str, Any] | None:
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT * FROM study_exams WHERE id = ? AND owner_id IS NULL", (exam_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT * FROM study_exams WHERE id = ? AND owner_id = ?", (exam_id, owner_id)).fetchone()
        return dict(row) if row else None

    def list_exams(self, owner_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            if owner_id is None:
                rows = self._conn.execute("SELECT * FROM study_exams WHERE owner_id IS NULL ORDER BY created_at DESC").fetchall()
            else:
                rows = self._conn.execute("SELECT * FROM study_exams WHERE owner_id = ? ORDER BY created_at DESC", (owner_id,)).fetchall()
        return [dict(row) for row in rows]

    def create_exam_result(self, *, exam_id: str, score: int, total: int, answers: list[dict[str, Any]]) -> str:
        rid = new_id("res")
        import json as _json
        with self._lock:
            self._conn.execute(
                "INSERT INTO study_exam_results(id, exam_id, score, total, answers, created_at) VALUES(?,?,?,?,?,?)",
                (rid, exam_id, score, total, _json.dumps(answers), now_iso()),
            )
            self._conn.commit()
        return rid

    def count_questions(self, document_id: str | None = None) -> int:
        sql = "SELECT COUNT(*) AS n FROM study_questions"
        params: list[Any] = []
        if document_id:
            sql += " WHERE document_id = ?"
            params.append(document_id)
        with self._lock:
            row = self._conn.execute(sql, params).fetchone()
        return int(row["n"])

    def count_exams(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COUNT(*) AS n FROM study_exams").fetchone()
        return int(row["n"])

    def count_exam_results(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COUNT(*) AS n FROM study_exam_results").fetchone()
        return int(row["n"])

    def count_study_artifacts(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COUNT(*) AS n FROM study_artifacts").fetchone()
        return int(row["n"])

    # --------------------------------------------------- visualizations --
    def create_visualization(self, *, title: str, viz_type: str, document_id: str | None, pages: list[int] | None, data: dict[str, Any], owner_id: str | None = None) -> str:
        import json as _json
        vid = new_id("viz")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO visualizations(id, title, viz_type, document_id, pages, data, version, created_at, updated_at, owner_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
                (vid, title, viz_type, document_id, _json.dumps(pages) if pages else None, _json.dumps(data, ensure_ascii=False), "1", at, at, owner_id),
            )
            self._conn.commit()
        return vid

    def get_visualization(self, viz_id: str, owner_id: str | None = None) -> dict[str, Any] | None:
        import json as _json
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT * FROM visualizations WHERE id = ? AND owner_id IS NULL", (viz_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT * FROM visualizations WHERE id = ? AND owner_id = ?", (viz_id, owner_id)).fetchone()
        if row is None:
            return None
        d = dict(row)
        try:
            d["pages"] = _json.loads(d["pages"]) if d["pages"] else None
        except Exception:
            pass
        try:
            d["data"] = _json.loads(d["data"])
        except Exception:
            pass
        return d

    def list_visualizations(self, owner_id: str | None = None) -> list[dict[str, Any]]:
        import json as _json
        with self._lock:
            if owner_id is None:
                rows = self._conn.execute("SELECT * FROM visualizations WHERE owner_id IS NULL ORDER BY updated_at DESC").fetchall()
            else:
                rows = self._conn.execute("SELECT * FROM visualizations WHERE owner_id = ? ORDER BY updated_at DESC", (owner_id,)).fetchall()
        out = []
        for row in rows:
            d = dict(row)
            try:
                d["pages"] = _json.loads(d["pages"]) if d["pages"] else None
            except Exception:
                pass
            try:
                d["data"] = _json.loads(d["data"])
            except Exception:
                pass
            out.append(d)
        return out

    def update_visualization(self, viz_id: str, *, title: str | None = None, data: dict[str, Any] | None = None, owner_id: str | None = None) -> bool:
        import json as _json
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT id FROM visualizations WHERE id = ? AND owner_id IS NULL", (viz_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT id FROM visualizations WHERE id = ? AND owner_id = ?", (viz_id, owner_id)).fetchone()
            if row is None:
                return False
            if title is not None:
                self._conn.execute("UPDATE visualizations SET title = ?, updated_at = ? WHERE id = ?", (title, now_iso(), viz_id))
            if data is not None:
                self._conn.execute("UPDATE visualizations SET data = ?, updated_at = ? WHERE id = ?", (_json.dumps(data, ensure_ascii=False), now_iso(), viz_id))
            self._conn.commit()
        return True

    def delete_visualization(self, viz_id: str, owner_id: str | None = None) -> bool:
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT 1 FROM visualizations WHERE id = ? AND owner_id IS NULL", (viz_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT 1 FROM visualizations WHERE id = ? AND owner_id = ?", (viz_id, owner_id)).fetchone()
            if row is None:
                return False
            self._conn.execute("DELETE FROM visualizations WHERE id = ?", (viz_id,))
            self._conn.commit()
        return True

    # --------------------------------------------------- agents --
    def create_agent_run(self, goal: str, owner_id: str | None = None) -> str:
        import json as _json
        rid = new_id("run")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO agent_runs(id, goal, status, created_at, updated_at, owner_id) VALUES(?,?,?,?,?,?)",
                (rid, goal, "running", at, at, owner_id),
            )
            self._conn.commit()
        return rid

    def update_agent_run(self, run_id: str, status: str | None = None, result: Any = None, error: str | None = None) -> None:
        import json as _json
        with self._lock:
            if status is not None:
                self._conn.execute("UPDATE agent_runs SET status=?, updated_at=? WHERE id=?", (status, now_iso(), run_id))
            if result is not None:
                self._conn.execute("UPDATE agent_runs SET result=?, updated_at=? WHERE id=?", (_json.dumps(result, ensure_ascii=False), now_iso(), run_id))
            if error is not None:
                self._conn.execute("UPDATE agent_runs SET error=?, updated_at=? WHERE id=?", (error, now_iso(), run_id))
            self._conn.commit()

    def get_agent_run(self, run_id: str, owner_id: str | None = None) -> dict[str, Any] | None:
        import json as _json
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT * FROM agent_runs WHERE id=? AND owner_id IS NULL", (run_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT * FROM agent_runs WHERE id=? AND owner_id=?", (run_id, owner_id)).fetchone()
        if row is None:
            return None
        d = dict(row)
        if d.get("result"):
            try:
                d["result"] = _json.loads(d["result"])
            except Exception:
                pass
        return d

    def list_agent_runs(self, owner_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            if owner_id is None:
                rows = self._conn.execute("SELECT * FROM agent_runs WHERE owner_id IS NULL ORDER BY created_at DESC").fetchall()
            else:
                rows = self._conn.execute("SELECT * FROM agent_runs WHERE owner_id=? ORDER BY created_at DESC", (owner_id,)).fetchall()
        return [dict(r) for r in rows]

    def create_agent_task(self, run_id: str, agent_id: str, capability: str, depends_on: list[str] | None, inp: dict[str, Any]) -> str:
        import json as _json
        tid = new_id("task")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO agent_tasks(id, run_id, agent_id, capability, status, depends_on, input, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
                (tid, run_id, agent_id, capability, "pending", _json.dumps(depends_on or []), _json.dumps(inp, ensure_ascii=False), at, at),
            )
            self._conn.commit()
        return tid

    def update_agent_task(self, task_id: str, status: str | None = None, output: Any = None, error: str | None = None, verification_status: str | None = None) -> None:
        import json as _json
        with self._lock:
            if status is not None:
                self._conn.execute("UPDATE agent_tasks SET status=?, updated_at=? WHERE id=?", (status, now_iso(), task_id))
            if output is not None:
                self._conn.execute("UPDATE agent_tasks SET output=?, updated_at=? WHERE id=?", (_json.dumps(output, ensure_ascii=False), now_iso(), task_id))
            if error is not None:
                self._conn.execute("UPDATE agent_tasks SET error=?, updated_at=? WHERE id=?", (error, now_iso(), task_id))
            if verification_status is not None:
                self._conn.execute("UPDATE agent_tasks SET verification_status=?, updated_at=? WHERE id=?", (verification_status, now_iso(), task_id))
            self._conn.commit()

    def get_agent_task(self, task_id: str) -> dict[str, Any] | None:
        import json as _json
        with self._lock:
            row = self._conn.execute("SELECT * FROM agent_tasks WHERE id=?", (task_id,)).fetchone()
        if row is None:
            return None
        d = dict(row)
        for k in ("depends_on", "input", "output"):
            if d.get(k):
                try:
                    d[k] = _json.loads(d[k])
                except Exception:
                    pass
        return d

    def list_agent_tasks(self, run_id: str) -> list[dict[str, Any]]:
        import json as _json
        with self._lock:
            rows = self._conn.execute("SELECT * FROM agent_tasks WHERE run_id=? ORDER BY created_at", (run_id,)).fetchall()
        out = []
        for row in rows:
            d = dict(row)
            for k in ("depends_on", "input", "output"):
                if d.get(k):
                    try:
                        d[k] = _json.loads(d[k])
                    except Exception:
                        pass
            out.append(d)
        return out

    def add_agent_message(self, run_id: str, task_id: str | None, sender: str, receiver: str, message_type: str, payload: dict[str, Any], correlation_id: str | None = None) -> str:
        import json as _json
        mid = new_id("msg")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO agent_messages(id, run_id, task_id, sender, receiver, message_type, payload, created_at, correlation_id) VALUES(?,?,?,?,?,?,?,?,?)",
                (mid, run_id, task_id, sender, receiver, message_type, _json.dumps(payload, ensure_ascii=False), at, correlation_id),
            )
            self._conn.commit()
        return mid

    def list_agent_messages(self, run_id: str) -> list[dict[str, Any]]:
        import json as _json
        with self._lock:
            rows = self._conn.execute("SELECT * FROM agent_messages WHERE run_id=? ORDER BY created_at", (run_id,)).fetchall()
        out = []
        for row in rows:
            d = dict(row)
            if d.get("payload"):
                try:
                    d["payload"] = _json.loads(d["payload"])
                except Exception:
                    pass
            out.append(d)
        return out

    def add_agent_verification(self, run_id: str, task_id: str, status: str, details: dict[str, Any]) -> str:
        import json as _json
        vid = new_id("ver")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO agent_verifications(id, run_id, task_id, status, details, created_at) VALUES(?,?,?,?,?,?)",
                (vid, run_id, task_id, status, _json.dumps(details, ensure_ascii=False), at),
            )
            self._conn.commit()
        return vid

    def list_agent_verifications(self, run_id: str) -> list[dict[str, Any]]:
        import json as _json
        with self._lock:
            rows = self._conn.execute("SELECT * FROM agent_verifications WHERE run_id=? ORDER BY created_at", (run_id,)).fetchall()
        out = []
        for row in rows:
            d = dict(row)
            if d.get("details"):
                try:
                    d["details"] = _json.loads(d["details"])
                except Exception:
                    pass
            out.append(d)
        return out

    # ------------------------------------------------------------- recovery --
    def recover_interrupted_runs(self) -> int:
        """Fail runs that were active when the process stopped. Never re-runs them."""
        recovered = 0
        with self._lock:
            rows = self._conn.execute("SELECT id, payload FROM runs").fetchall()
            for row in rows:
                run = Run.model_validate_json(row["payload"])
                if run.status not in ("queued", "planning", "running"):
                    continue
                for state in run.stages:
                    if state.status in ("pending", "running"):
                        state.status = "skipped"
                        state.at = now_iso()
                run.status = "failed"
                run.error = ErrorBody(
                    code="internal_error",
                    message=message_for("internal_error", run.input.locale),
                    detail="the run was interrupted by a restart and was not retried",
                    retryable=False,
                )
                run.updated_at = now_iso()
                self._conn.execute(
                    "UPDATE runs SET payload = ?, updated_at = ? WHERE id = ?",
                    (
                        run.model_dump_json(by_alias=True, exclude_none=True),
                        run.updated_at,
                        run.id,
                    ),
                )
                recovered += 1
            self._conn.commit()
        return recovered

    # ---------------------------------------------------------------- reset --
    def reset(self) -> None:
        with self._lock:
            for table in (
                "chunks_fts",
                "chunks",
                "pages",
                "documents",
                "run_events",
                "runs",
                "tasks",
                "activity",
                "projects",
                "study_exam_results",
                "study_exams",
                "study_questions",
                "flashcard_reviews",
                "flashcards",
                "study_artifacts",
                "visualizations",
                "agent_runs",
                "agent_tasks",
                "agent_messages",
                "agent_verifications",
                "users",
                "jobs",
            ):
                self._conn.execute(f"DELETE FROM {table}")
            self._conn.execute(
                "INSERT INTO preferences(key, value) VALUES('preferences', ?)"
                " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (DEFAULT_PREFERENCES.model_dump_json(by_alias=True),),
            )
            self._conn.execute("DELETE FROM preferences WHERE key = 'provider'")
            self._conn.execute("DELETE FROM provider_secrets")
            self._conn.commit()

    # ------------------------------------------------------------- mapping --
    @staticmethod
    def _project(row: sqlite3.Row) -> Project:
        return Project(
            id=row["id"],
            name=row["name"],
            description=row["description"],
            objective=row["objective"],
            status=row["status"],
            tags=json.loads(row["tags"]),
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    @staticmethod
    def _task(row: sqlite3.Row) -> Task:
        return Task(
            id=row["id"],
            project_id=row["project_id"],
            title=row["title"],
            status=row["status"],
            order=row["ordering"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    @staticmethod
    def _document(row: sqlite3.Row) -> Document:
        return Document(
            id=row["id"],
            project_id=row["project_id"],
            title=row["title"],
            filename=row["filename"],
            mime_type=row["mime_type"],
            size_bytes=row["size_bytes"],
            page_count=row["page_count"],
            status=row["status"],
            created_at=row["created_at"],
            owner_id=row["owner_id"] if "owner_id" in row.keys() else None,
        )

    @staticmethod
    def _activity(row: sqlite3.Row) -> ActivityEvent:
        return ActivityEvent(
            id=row["id"],
            type=row["type"],
            at=row["at"],
            project_id=row["project_id"],
            data=json.loads(row["data"]) if row["data"] else None,
        )


    # --------------------------------------------------- users/jobs (v6) --
    def create_user(self, email: str, password_hash: str, role: str = "user") -> str:
        uid = new_id("user")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO users(id, email, password_hash, role, created_at) VALUES(?,?,?,?,?)",
                (uid, email, password_hash, role, at),
            )
            self._conn.commit()
        return uid

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        return dict(row) if row else None

    def get_user(self, user_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        return dict(row) if row else None

    def create_job(self, kind: str, payload: dict[str, Any], owner_id: str | None = None) -> str:
        import json as _json
        jid = new_id("job")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO jobs(id, kind, status, payload, created_at, updated_at, owner_id) VALUES(?,?,?,?,?,?,?)",
                (jid, kind, "queued", _json.dumps(payload), at, at, owner_id),
            )
            self._conn.commit()
        return jid

    def update_job(self, job_id: str, status: str | None = None, result: Any = None, error: str | None = None) -> None:
        import json as _json
        with self._lock:
            if status is not None:
                self._conn.execute("UPDATE jobs SET status=?, updated_at=? WHERE id=?", (status, now_iso(), job_id))
            if result is not None:
                self._conn.execute("UPDATE jobs SET result=?, updated_at=? WHERE id=?", (_json.dumps(result), now_iso(), job_id))
            if error is not None:
                self._conn.execute("UPDATE jobs SET error=?, updated_at=? WHERE id=?", (error, now_iso(), job_id))
            self._conn.commit()

    def get_job(self, job_id: str, owner_id: str | None = None) -> dict[str, Any] | None:
        import json as _json
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT * FROM jobs WHERE id=? AND owner_id IS NULL", (job_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT * FROM jobs WHERE id=? AND owner_id=?", (job_id, owner_id)).fetchone()
        if row is None:
            return None
        d = dict(row)
        for k in ("payload", "result"):
            if d.get(k):
                try:
                    d[k] = _json.loads(d[k])
                except Exception:
                    pass
        return d


    # --------------------------------------------------- files (v9) --
    def create_file_record(self, *, owner_id: str | None, storage_key: str, mime_type: str | None, size_bytes: int, content_hash: str | None, backend: str) -> str:
        fid = new_id("file")
        at = now_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO files(id, owner_id, storage_key, mime_type, size_bytes, content_hash, backend, created_at) VALUES(?,?,?,?,?,?,?,?)",
                (fid, owner_id, storage_key, mime_type, size_bytes, content_hash, backend, at),
            )
            self._conn.commit()
        return fid

    def list_file_records(self, owner_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            if owner_id is None:
                rows = self._conn.execute("SELECT * FROM files WHERE owner_id IS NULL ORDER BY created_at DESC").fetchall()
            else:
                rows = self._conn.execute("SELECT * FROM files WHERE owner_id = ? ORDER BY created_at DESC", (owner_id,)).fetchall()
        return [dict(r) for r in rows]

    def get_file_record(self, file_id: str, owner_id: str | None = None) -> dict[str, Any] | None:
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT * FROM files WHERE id=? AND owner_id IS NULL", (file_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT * FROM files WHERE id=? AND owner_id=?", (file_id, owner_id)).fetchone()
        return dict(row) if row else None

    def delete_file_record(self, file_id: str, owner_id: str | None = None) -> bool:
        with self._lock:
            if owner_id is None:
                row = self._conn.execute("SELECT 1 FROM files WHERE id=? AND owner_id IS NULL", (file_id,)).fetchone()
            else:
                row = self._conn.execute("SELECT 1 FROM files WHERE id=? AND owner_id=?", (file_id, owner_id)).fetchone()
            if row is None:
                return False
            self._conn.execute("DELETE FROM files WHERE id=?", (file_id,))
            self._conn.commit()
            return True
