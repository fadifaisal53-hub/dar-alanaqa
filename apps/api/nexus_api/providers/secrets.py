"""Provider secret storage.

Primary store: Windows Credential Manager through the ``keyring`` Windows
backend. If that backend is not available or is not the Windows vault, NEXUS
uses a session-only in-memory store for the life of the process. It never falls
back to plaintext on disk.

The store is verified at creation: the backend name must be the Windows vault,
and every write is read back and compared before the caller treats it as stored.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Protocol

logger = logging.getLogger("nexus.providers.secrets")

SERVICE_NAME = "NEXUS Provider"
_TRUSTED_WINDOWS_BACKEND = "keyring.backends.Windows.WinVaultKeyring"


class SecretStoreUnavailable(Exception):
    """The secure store is not usable. Never contains key material."""


class SecretStore(Protocol):
    name: str
    secure: bool

    def get(self, ref: str) -> str | None: ...

    def set(self, ref: str, value: str) -> None: ...

    def delete(self, ref: str) -> None: ...


@dataclass(frozen=True)
class SecretBackendStatus:
    name: str
    secure: bool
    detail: str


def _backend_name(keyring_module) -> str:
    backend = keyring_module.get_keyring()
    return f"{type(backend).__module__}.{type(backend).__name__}"


class KeyringSecretStore:
    """Windows Credential Manager-backed store."""

    def __init__(self, keyring_module) -> None:
        self._keyring = keyring_module
        self.name = _backend_name(keyring_module)
        self.secure = True

    def get(self, ref: str) -> str | None:
        try:
            return self._keyring.get_password(SERVICE_NAME, ref)
        except Exception as exc:  # keyring raises backend-specific errors
            raise SecretStoreUnavailable(
                "the Windows credential store could not be read"
            ) from exc

    def set(self, ref: str, value: str) -> None:
        try:
            self._keyring.set_password(SERVICE_NAME, ref, value)
        except Exception as exc:
            raise SecretStoreUnavailable(
                "the Windows credential store could not be written"
            ) from exc
        try:
            stored = self._keyring.get_password(SERVICE_NAME, ref)
        except Exception as exc:
            raise SecretStoreUnavailable(
                "the Windows credential store could not be read back"
            ) from exc
        if stored != value:
            raise SecretStoreUnavailable(
                "the Windows credential store did not keep the value; refusing to continue"
            )

    def delete(self, ref: str) -> None:
        try:
            self._keyring.delete_password(SERVICE_NAME, ref)
        except Exception:
            # A missing entry is not an error for cleanup.
            return


class SessionSecretStore:
    """In-process store. Cleared when the process exits; never written to disk."""

    name = "session-memory"
    secure = True  # not plaintext at rest, but not persistent either

    def __init__(self) -> None:
        self._values: dict[str, str] = {}

    def get(self, ref: str) -> str | None:
        return self._values.get(ref)

    def set(self, ref: str, value: str) -> None:
        self._values[ref] = value

    def delete(self, ref: str) -> None:
        self._values.pop(ref, None)


def create_secret_store() -> tuple[SecretStore, SecretBackendStatus]:
    """Choose the strongest available store. Never returns a disk fallback."""
    try:
        import keyring  # imported lazily so tests can run without keyring
    except Exception:
        status = SecretBackendStatus(
            name="session-memory",
            secure=True,
            detail=(
                "the keyring package is not installed; the provider key is kept in "
                "memory for this process only and is lost on restart"
            ),
        )
        logger.warning("provider secrets: session-only store (keyring missing)")
        return SessionSecretStore(), status

    backend = _backend_name(keyring)
    if backend == _TRUSTED_WINDOWS_BACKEND:
        status = SecretBackendStatus(
            name=backend,
            secure=True,
            detail="Windows Credential Manager",
        )
        return KeyringSecretStore(keyring), status

    status = SecretBackendStatus(
        name="session-memory",
        secure=True,
        detail=(
            f"keyring backend {backend} is not the Windows credential vault; "
            "the provider key is kept in memory for this process only"
        ),
    )
    logger.warning("provider secrets: session-only store (backend=%s)", backend)
    return SessionSecretStore(), status


def mask_secret_present(value: str | None) -> bool:
    return bool(value)
