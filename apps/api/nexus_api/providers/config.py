"""Provider configuration (never parsed from request input without validation)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field

from .trust import TrustPolicy, normalize_host_list

# A local model may need a long time to load on the first request. Wait 180 s by
# default, and never longer than 300 s. The user can set the value per provider.
PROVIDER_TIMEOUT_SECONDS = 180.0
PROVIDER_TIMEOUT_MIN_SECONDS = 5.0
PROVIDER_TIMEOUT_MAX_SECONDS = 300.0


def clamp_timeout_seconds(value: float | str | None) -> float:
    """Bound a timeout so a cold start wait stays finite."""
    try:
        seconds = float(value) if value is not None else PROVIDER_TIMEOUT_SECONDS
    except (TypeError, ValueError):
        return PROVIDER_TIMEOUT_SECONDS
    if seconds != seconds:  # NaN
        return PROVIDER_TIMEOUT_SECONDS
    return max(PROVIDER_TIMEOUT_MIN_SECONDS, min(seconds, PROVIDER_TIMEOUT_MAX_SECONDS))


def default_timeout_seconds() -> float:
    raw = os.environ.get("NEXUS_PROVIDER_TIMEOUT_SECONDS", "").strip()
    return clamp_timeout_seconds(raw) if raw else PROVIDER_TIMEOUT_SECONDS


@dataclass(frozen=True)
class ProviderTrust:
    """Explicit user approvals that widen the default destination policy."""

    allow_private: bool = False
    allowed_hosts: tuple[str, ...] = ()
    local_ports: tuple[int, ...] = ()

    def policy(self) -> TrustPolicy:
        return TrustPolicy(
            allow_private=self.allow_private,
            allowed_public_hosts=frozenset(host.lower() for host in self.allowed_hosts),
            approved_local_ports=frozenset(self.local_ports),
        )

    def as_record(self) -> dict[str, object]:
        return {
            "allowPrivate": self.allow_private,
            "allowedHosts": list(self.allowed_hosts),
            "localPorts": list(self.local_ports),
        }


@dataclass(frozen=True)
class ProviderConfig:
    url: str | None
    model: str
    api_key: str | None
    timeout_seconds: float
    trust: ProviderTrust = field(default_factory=ProviderTrust)
    secret_ref: str | None = None
    fingerprint: str | None = None

    @property
    def configured(self) -> bool:
        return bool(self.url)

    def __repr__(self) -> str:  # never print the key
        return (
            f"ProviderConfig(url={self.url!r}, model={self.model!r}, "
            f"api_key={'set' if self.api_key else None}, "
            f"timeout_seconds={self.timeout_seconds!r})"
        )


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_ports(name: str) -> tuple[int, ...]:
    raw = os.environ.get(name, "")
    ports: list[int] = []
    for item in raw.split(","):
        text = item.strip()
        if not text:
            continue
        port = int(text)
        if not 1 <= port <= 65535:
            raise ValueError(f"{name} contains an invalid port {port}")
        ports.append(port)
    return tuple(sorted(set(ports)))


def config_from_env() -> ProviderConfig:
    raw_url = os.environ.get("NEXUS_PROVIDER_URL", "").strip()
    hosts = normalize_host_list(os.environ.get("NEXUS_PROVIDER_ALLOWED_HOSTS", "").split(","))
    return ProviderConfig(
        url=raw_url or None,
        model=os.environ.get("NEXUS_PROVIDER_MODEL", "llama3.2").strip() or "llama3.2",
        api_key=(os.environ.get("NEXUS_PROVIDER_API_KEY", "").strip() or None),
        timeout_seconds=default_timeout_seconds(),
        trust=ProviderTrust(
            allow_private=_env_bool("NEXUS_PROVIDER_ALLOW_PRIVATE"),
            allowed_hosts=hosts,
            local_ports=_env_ports("NEXUS_PROVIDER_LOCAL_PORTS"),
        ),
    )
