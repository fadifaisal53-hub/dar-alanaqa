"""Provider credentials: orchestration between settings, secrets and the database.

Rules enforced here:

* the key never reaches SQLite once migration succeeds;
* a key is bound to one canonical endpoint fingerprint and is never attached to
  a different endpoint;
* every migration step is idempotent, so a crash at any point can be resumed;
* a failed migration keeps the original usable configuration.
"""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from typing import Any

from ..kernel.errors import NexusError
from ..storage.repository import Repository, new_id, now_iso
from .config import (
    ProviderConfig,
    ProviderTrust,
    clamp_timeout_seconds,
    default_timeout_seconds,
)
from .secrets import (
    SecretBackendStatus,
    SecretStore,
    SecretStoreUnavailable,
    create_secret_store,
)
from .trust import Endpoint, TrustPolicy, parse_endpoint

logger = logging.getLogger("nexus.providers.credentials")

# Two requests can load the provider at the same time. Serialize the migration
# so one thread writes the secret and the others see the finished record.
_MIGRATION_LOCK = threading.Lock()


@dataclass
class CredentialState:
    config: ProviderConfig
    secret_present: bool
    needs_reentry: bool
    warning: str | None
    backend: SecretBackendStatus
    migration: str


def _policy_from_record(record: dict[str, Any]) -> TrustPolicy:
    trust = record.get("trust") if isinstance(record.get("trust"), dict) else {}
    hosts = trust.get("allowedHosts") if isinstance(trust.get("allowedHosts"), list) else []
    ports = trust.get("localPorts") if isinstance(trust.get("localPorts"), list) else []
    return TrustPolicy(
        allow_private=bool(trust.get("allowPrivate")),
        allowed_public_hosts=frozenset(str(host).lower() for host in hosts),
        approved_local_ports=frozenset(int(port) for port in ports if isinstance(port, int)),
    )


def trust_from_record(record: dict[str, Any]) -> ProviderTrust:
    trust = record.get("trust") if isinstance(record.get("trust"), dict) else {}
    hosts = trust.get("allowedHosts") if isinstance(trust.get("allowedHosts"), list) else []
    ports = trust.get("localPorts") if isinstance(trust.get("localPorts"), list) else []
    return ProviderTrust(
        allow_private=bool(trust.get("allowPrivate")),
        allowed_hosts=tuple(str(host) for host in hosts),
        local_ports=tuple(int(port) for port in ports if isinstance(port, int)),
    )


class ProviderCredentials:
    def __init__(
        self,
        repository: Repository,
        *,
        store: SecretStore | None = None,
        backend: SecretBackendStatus | None = None,
    ) -> None:
        if store is None or backend is None:
            store, backend = create_secret_store()
        self.repo = repository
        self.store = store
        self.backend = backend
        self.warning: str | None = None
        self.migration_state = "none"

    # ------------------------------------------------------------------ load --
    def load(self) -> CredentialState:
        self.migrate_legacy()
        record = self.repo.get_provider_config() or {}
        trust = trust_from_record(record)
        url = record.get("url") or None
        model = (record.get("model") or "llama3.2").strip() or "llama3.2"
        ref = record.get("secretRef") or None
        fingerprint = record.get("fingerprint") or None
        stored_timeout = record.get("timeout")
        timeout = (
            clamp_timeout_seconds(stored_timeout)
            if isinstance(stored_timeout, (int, float))
            and not isinstance(stored_timeout, bool)
            else default_timeout_seconds()
        )

        api_key: str | None = None
        secret_present = False
        needs_reentry = False
        warning = self.warning

        if ref:
            try:
                api_key = self.store.get(str(ref))
            except SecretStoreUnavailable:
                warning = (
                    "the Windows credential store could not be read; the provider key is "
                    "unavailable for this session"
                )
                api_key = None
            secret_present = bool(api_key)
            if url and fingerprint:
                try:
                    current = parse_endpoint(url).fingerprint
                except NexusError:
                    current = None
                if current != fingerprint:
                    # Do not hand a key bound to another endpoint to the new one.
                    api_key = None
                    needs_reentry = True
                    warning = (
                        "the provider endpoint changed; re-enter the API key to approve "
                        "it for the new endpoint"
                    )
            if not secret_present and not needs_reentry:
                needs_reentry = True
                warning = warning or (
                    "the stored provider key is missing from the credential store; "
                    "re-enter it in Settings"
                )
        elif record.get("keyState") == "needs_reentry" and url:
            needs_reentry = True
            warning = warning or (
                "the provider endpoint changed; re-enter the API key to approve it for "
                "the new endpoint"
            )
        elif record.get("apiKey"):
            # Migration could not complete; the legacy value stays usable this session.
            api_key = str(record["apiKey"])
            secret_present = True
            warning = warning or (
                "the provider key is still stored in the local database because secure "
                "migration did not finish; it will be retried on the next start"
            )

        config = ProviderConfig(
            url=url,
            model=model,
            api_key=api_key,
            timeout_seconds=timeout,
            trust=trust,
            secret_ref=str(ref) if ref else None,
            fingerprint=fingerprint if isinstance(fingerprint, str) else None,
        )
        return CredentialState(
            config=config,
            secret_present=secret_present,
            needs_reentry=needs_reentry,
            warning=warning,
            backend=self.backend,
            migration=self.migration_state,
        )

    # --------------------------------------------------------------- migrate --
    def migrate_legacy(self) -> None:
        """Move a legacy plaintext key into the secure store, crash-safely."""
        with _MIGRATION_LOCK:
            self._migrate_legacy_once()

    def _migrate_legacy_once(self) -> None:
        record = self.repo.get_provider_config() or {}
        legacy = record.get("apiKey")
        if not legacy:
            self.migration_state = "not-needed" if record else "no-provider"
            return

        url = record.get("url") or ""
        try:
            fingerprint = parse_endpoint(url).fingerprint
        except NexusError:
            self.migration_state = "skipped-invalid-url"
            self.warning = (
                "the stored provider key was not migrated because the provider URL is "
                "not valid; fix the URL and save the key again"
            )
            return

        ref = record.get("secretRef") or new_id("prsk")
        try:
            # 1. pending metadata, committed before the secret is written
            self.repo.create_secret_record(ref, fingerprint, "pending")
            # 2. write and read back
            self.store.set(ref, str(legacy))
            # 3. bind the reference and remove the plaintext key in one commit
            if not self.repo.finish_key_migration(ref=ref, fingerprint=fingerprint):
                raise SecretStoreUnavailable("provider configuration could not be updated")
            # 4. promote the secret, then clean the database file
            self.repo.set_secret_state(ref, "active")
            self.repo.cleanup_secret_remnants()
            self.migration_state = "migrated"
            self.warning = None
            logger.info("provider credential migrated to %s", self.backend.name)
        except SecretStoreUnavailable as exc:
            self.migration_state = "deferred"
            self.warning = (
                f"the provider key stays in the local database: {exc}. "
                "It will be retried on the next start."
            )
            logger.warning("provider credential migration deferred: %s", exc)
        except Exception as exc:  # never log key material
            self.migration_state = "deferred"
            self.warning = "the provider key could not be migrated; it will be retried"
            logger.warning("provider credential migration failed: %s", type(exc).__name__)

    # ------------------------------------------------------------------ save --
    def save(
        self,
        *,
        url: str | None,
        model: str,
        api_key: str | None,
        clear_api_key: bool,
        trust: ProviderTrust,
        timeout_seconds: float | None = None,
    ) -> CredentialState:
        record = self.repo.get_provider_config() or {}
        previous_ref = record.get("secretRef") or None
        previous_fingerprint = record.get("fingerprint") or None
        previous_timeout = record.get("timeout")
        timeout = (
            clamp_timeout_seconds(timeout_seconds)
            if timeout_seconds is not None
            else clamp_timeout_seconds(previous_timeout)
            if isinstance(previous_timeout, (int, float))
            and not isinstance(previous_timeout, bool)
            else default_timeout_seconds()
        )

        fingerprint: str | None = None
        if url:
            endpoint = parse_endpoint(url)
            fingerprint = endpoint.fingerprint

        endpoint_changed = bool(previous_fingerprint and fingerprint != previous_fingerprint)
        new_key = (api_key or "").strip() or None

        if clear_api_key:
            if previous_ref:
                self._delete_secret(previous_ref)
            self.repo.save_provider_config(
                url=url,
                model=model,
                secret_ref=None,
                fingerprint=fingerprint,
                trust=trust.as_record(),
                timeout=timeout,
            )
            self._cleanup_after_key_removal()
            return self.load()

        if new_key:
            ref = new_id("prsk")
            self.repo.create_secret_record(ref, fingerprint or "unbound", "pending")
            try:
                self.store.set(ref, new_key)
            except SecretStoreUnavailable as exc:
                self.repo.delete_secret_record(ref)
                raise NexusError(
                    "invalid_input",
                    detail=(
                        "the provider key could not be stored securely: "
                        f"{exc}. The previous configuration was kept."
                    ),
                ) from exc
            self.repo.save_provider_config(
                url=url,
                model=model,
                secret_ref=ref,
                fingerprint=fingerprint,
                trust=trust.as_record(),
                timeout=timeout,
            )
            self.repo.set_secret_state(ref, "active")
            if previous_ref and previous_ref != ref:
                self._delete_secret(previous_ref)
            return self.load()

        # No new key supplied.
        if endpoint_changed:
            # Keep the old secret record (never delete an active key automatically)
            # but detach it so the old key cannot travel to the new endpoint.
            if previous_ref:
                self.repo.set_secret_state(previous_ref, "orphan")
            self.repo.save_provider_config(
                url=url,
                model=model,
                secret_ref=None,
                fingerprint=fingerprint,
                trust=trust.as_record(),
                key_state="needs_reentry" if url else None,
                timeout=timeout,
            )
            return self.load()

        self.repo.save_provider_config(
            url=url,
            model=model,
            secret_ref=previous_ref,
            fingerprint=fingerprint,
            trust=trust.as_record(),
            timeout=timeout,
        )
        return self.load()

    # --------------------------------------------------------------- helpers --
    def _delete_secret(self, ref: str) -> None:
        try:
            self.store.delete(ref)
        except SecretStoreUnavailable:
            logger.warning("provider secret could not be deleted from the secure store")
        self.repo.delete_secret_record(ref)

    def _cleanup_after_key_removal(self) -> None:
        try:
            self.repo.cleanup_secret_remnants()
        except Exception:  # pragma: no cover - maintenance must not fail the request
            logger.warning("database cleanup after key removal did not complete")

    def cleanup_orphans(self) -> int:
        """Remove orphan records only when no configuration references them."""
        record = self.repo.get_provider_config() or {}
        active_ref = record.get("secretRef")
        removed = 0
        for item in self.repo.list_secret_records():
            if item["state"] != "orphan" or item["ref"] == active_ref:
                continue
            self._delete_secret(item["ref"])
            removed += 1
        return removed

    def clear_all(self) -> None:
        record = self.repo.get_provider_config() or {}
        refs = {item["ref"] for item in self.repo.list_secret_records()}
        if record.get("secretRef"):
            refs.add(str(record["secretRef"]))
        for ref in refs:
            self._delete_secret(ref)

    def endpoint(self) -> Endpoint | None:
        record = self.repo.get_provider_config() or {}
        url = record.get("url")
        if not url:
            return None
        try:
            return parse_endpoint(str(url))
        except NexusError:
            return None

    def created_at(self) -> str:
        return now_iso()
