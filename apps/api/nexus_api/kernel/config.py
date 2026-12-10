"""Environment parsing. Values are validated at startup, not at request time."""

from __future__ import annotations

import base64
import binascii
import ipaddress
import os
import string
from dataclasses import dataclass, field
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[2]

DEFAULT_CORS_ORIGINS = (
    "http://127.0.0.1:5173",
    "http://localhost:5173",
)

# 32 bytes is the floor for a shared bearer token in network mode.
MIN_API_TOKEN_BYTES = 32


def _int_env(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer, got {raw!r}") from exc
    if value <= 0:
        raise ValueError(f"{name} must be positive, got {value}")
    return value


def _float_env(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = float(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be a number, got {raw!r}") from exc
    if value <= 0:
        raise ValueError(f"{name} must be positive, got {value}")
    return value


def _bool_env(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    value = raw.strip().lower()
    if value in {"1", "true", "yes", "on"}:
        return True
    if value in {"0", "false", "no", "off"}:
        return False
    raise ValueError(f"{name} must be 0 or 1, got {raw!r}")


def _host_only(host: str) -> str:
    """Strip brackets and an IPv6 zone id before an address comparison."""
    value = host.strip()
    if value.startswith("[") and value.endswith("]"):
        value = value[1:-1]
    if "%" in value:
        value = value.split("%", 1)[0]
    return value


def is_loopback_host(host: str) -> bool:
    """True only for literal loopback addresses (127.0.0.0/8 and ::1)."""
    try:
        address = ipaddress.ip_address(_host_only(host))
    except ValueError:
        return False
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    return address.is_loopback


def decode_api_token(raw: str) -> str:
    """Validate the shared network-mode token. The value is never echoed.

    Supported representations: hexadecimal (64+ characters, 2 per byte) or
    Base64 / Base64url (standard alphabet, padding optional). Either form must
    decode to at least 32 bytes, i.e. 256 bits of entropy.
    """
    token = (raw or "").strip()
    if not token:
        raise ValueError(
            "NEXUS_ALLOW_NETWORK=1 requires NEXUS_API_TOKEN "
            f"({MIN_API_TOKEN_BYTES} random bytes, hexadecimal or Base64)"
        )
    if any(character.isspace() for character in token):
        raise ValueError("NEXUS_API_TOKEN must not contain whitespace")

    entropy_bytes = 0
    if len(token) % 2 == 0 and all(character in string.hexdigits for character in token):
        entropy_bytes = len(token) // 2
    else:
        try:
            entropy_bytes = len(base64.b64decode(token, validate=True))
        except (binascii.Error, ValueError):
            try:
                padded = token + "=" * (-len(token) % 4)
                entropy_bytes = len(base64.urlsafe_b64decode(padded))
            except (binascii.Error, ValueError) as exc:
                raise ValueError(
                    "NEXUS_API_TOKEN must be hexadecimal or Base64"
                ) from exc
    if entropy_bytes < MIN_API_TOKEN_BYTES:
        raise ValueError(
            "NEXUS_API_TOKEN is too short: "
            f"at least {MIN_API_TOKEN_BYTES} random bytes are required"
        )
    return token


@dataclass(frozen=True)
class Settings:
    env: str = "development"
    db_path: Path = field(default_factory=lambda: API_DIR / ".data" / "nexus.db")
    cors_origins: tuple[str, ...] = DEFAULT_CORS_ORIGINS
    max_input_chars: int = 4000
    run_budget_seconds: float = 120.0
    max_steps: int = 8
    max_upload_bytes: int = 26214400
    chunk_chars: int = 900
    chunk_overlap: int = 150
    allow_network: bool = False
    bind_host: str = "127.0.0.1"
    bind_port: int = 8000
    # The token is a secret: keep it out of repr() and logs.
    api_token: str | None = field(default=None, repr=False)

    @classmethod
    def from_env(cls) -> "Settings":
        origins = os.environ.get("NEXUS_CORS_ORIGINS", "")
        cors = tuple(item.strip() for item in origins.split(",") if item.strip()) or DEFAULT_CORS_ORIGINS

        allow_network = _bool_env("NEXUS_ALLOW_NETWORK", False)
        host = (os.environ.get("NEXUS_HOST") or "").strip()
        if not host:
            host = "0.0.0.0" if allow_network else "127.0.0.1"
        if not allow_network and not is_loopback_host(host):
            raise ValueError(
                f"NEXUS_HOST={host!r} is not a loopback address. "
                "Set NEXUS_ALLOW_NETWORK=1 and NEXUS_API_TOKEN to expose the API, "
                "or use 127.0.0.1."
            )

        token: str | None = None
        if allow_network:
            token = decode_api_token(os.environ.get("NEXUS_API_TOKEN", ""))

        return cls(
            env=os.environ.get("NEXUS_ENV", "development"),
            db_path=Path(os.environ.get("NEXUS_DB_PATH", str(API_DIR / ".data" / "nexus.db"))),
            cors_origins=cors,
            max_input_chars=_int_env("NEXUS_MAX_INPUT_CHARS", 4000),
            run_budget_seconds=_float_env("NEXUS_RUN_BUDGET_SECONDS", 120.0),
            max_steps=_int_env("NEXUS_MAX_STEPS", 8),
            max_upload_bytes=_int_env("NEXUS_MAX_UPLOAD_BYTES", 26214400),
            chunk_chars=_int_env("NEXUS_CHUNK_CHARS", 900),
            chunk_overlap=_int_env("NEXUS_CHUNK_OVERLAP", 150),
            allow_network=allow_network,
            bind_host=host,
            bind_port=_int_env("NEXUS_PORT", 8000),
            api_token=token,
        )
