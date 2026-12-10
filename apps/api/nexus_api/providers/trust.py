"""Provider destination policy: canonical URLs, trust categories and DNS checks.

Three explicit categories:

* ``loopback`` — ``127.0.0.0/8`` or ``::1``. Allowed over HTTP or HTTPS, but only
  on the default Ollama port (11434) or a port the user approved.
* ``private`` — RFC1918, ULA, link-local, CGNAT and other non-public ranges.
  Needs explicit per-endpoint approval.
* ``public`` — needs HTTPS and an explicitly allowlisted hostname.

Every DNS answer is checked. The caller must then connect to a validated address
(see ``providers/transport.py``); validating DNS and letting the HTTP client
resolve the name again would reopen the DNS-rebinding hole.
"""

from __future__ import annotations

import hashlib
import ipaddress
import socket
from dataclasses import dataclass, field
from typing import Iterable
from urllib.parse import urlsplit

from ..kernel.errors import NexusError

DEFAULT_OLLAMA_PORT = 11434
MAX_URL_LENGTH = 2048
ALLOWED_SCHEMES = frozenset({"http", "https"})

# 100.64.0.0/10 (CGNAT) is not flagged private by the stdlib.
_CGNAT = ipaddress.ip_network("100.64.0.0/10")


@dataclass(frozen=True)
class Endpoint:
    """One canonical provider endpoint. No userinfo, no query, no fragment."""

    scheme: str
    host: str
    port: int
    path: str = ""

    @property
    def host_header(self) -> str:
        inner = f"[{self.host}]" if ":" in self.host else self.host
        default = 443 if self.scheme == "https" else 80
        return inner if self.port == default else f"{inner}:{self.port}"

    @property
    def origin(self) -> str:
        return f"{self.scheme}://{self.host_header}"

    @property
    def base_url(self) -> str:
        return f"{self.origin}{self.path}"

    @property
    def fingerprint(self) -> str:
        """Stable identity used to bind a stored credential to this endpoint."""
        canonical = f"{self.scheme}://{self.host}:{self.port}{self.path}"
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class TrustPolicy:
    allow_private: bool = False
    allowed_public_hosts: frozenset[str] = frozenset()
    approved_local_ports: frozenset[int] = frozenset()


@dataclass(frozen=True)
class ValidatedTarget:
    endpoint: Endpoint
    category: str
    addresses: tuple[str, ...] = field(default_factory=tuple)


def _fail(detail: str) -> NexusError:
    return NexusError("invalid_input", detail=detail)


def _normalize_host(raw: str) -> str:
    host = raw.strip().lower()
    if host.startswith("[") and host.endswith("]"):
        host = host[1:-1]
    if host.endswith("."):
        host = host[:-1]
    if not host:
        raise _fail("provider URL has an empty host")
    try:
        ipaddress.ip_address(host)
        return host
    except ValueError:
        pass
    if ":" in host:
        raise _fail("provider URL host is not a valid IPv6 address")
    try:
        ascii_host = host.encode("idna").decode("ascii").lower()
    except UnicodeError as exc:
        raise _fail("provider URL host is not a valid IDNA hostname") from exc
    labels = ascii_host.split(".")
    if not ascii_host or len(ascii_host) > 253:
        raise _fail("provider URL host is too long")
    for label in labels:
        if not label or len(label) > 63:
            raise _fail("provider URL host has an invalid label")
        if label[0] == "-" or label[-1] == "-":
            raise _fail("provider URL host has an invalid label")
        if not all(character.isalnum() or character == "-" for character in label):
            raise _fail("provider URL host has invalid characters")
    return ascii_host


def parse_endpoint(url: str) -> Endpoint:
    """Parse and canonicalize a provider URL. Raises ``NexusError``."""
    raw = (url or "").strip()
    if not raw:
        raise _fail("provider URL is empty")
    if len(raw) > MAX_URL_LENGTH:
        raise _fail(f"provider URL exceeds {MAX_URL_LENGTH} characters")
    if any(character.isspace() for character in raw):
        raise _fail("provider URL must not contain whitespace")

    try:
        parts = urlsplit(raw)
    except ValueError as exc:
        raise _fail("provider URL is malformed") from exc

    scheme = parts.scheme.lower()
    if not scheme:
        raise _fail("provider URL needs an explicit http:// or https:// scheme")
    if scheme not in ALLOWED_SCHEMES:
        raise _fail(f"provider URL scheme {scheme}:// is not supported; use http or https")
    if "@" in parts.netloc:
        raise _fail("provider URL must not contain user information")
    if parts.fragment:
        raise _fail("provider URL must not contain a fragment")
    if parts.query:
        raise _fail("provider URL must not contain a query string")
    if not parts.hostname:
        raise _fail("provider URL has no host")

    host = _normalize_host(parts.hostname)
    try:
        port = parts.port
    except ValueError as exc:
        raise _fail("provider URL has an invalid port") from exc
    if port is None:
        port = 443 if scheme == "https" else 80
    if not 1 <= port <= 65535:
        raise _fail("provider URL port is out of range")

    path = parts.path.rstrip("/")
    if path and not path.startswith("/"):
        raise _fail("provider URL path is malformed")
    return Endpoint(scheme=scheme, host=host, port=port, path=path)


def classify_address(address: str) -> str:
    """Return ``loopback``, ``private`` or ``public`` for one IP address."""
    parsed = ipaddress.ip_address(address)
    if isinstance(parsed, ipaddress.IPv6Address) and parsed.ipv4_mapped is not None:
        parsed = parsed.ipv4_mapped
    if parsed.is_loopback:
        return "loopback"
    if (
        parsed.is_private
        or parsed.is_link_local
        or parsed.is_reserved
        or parsed.is_multicast
        or parsed.is_unspecified
        or (isinstance(parsed, ipaddress.IPv4Address) and parsed in _CGNAT)
    ):
        return "private"
    if not parsed.is_global:
        return "private"
    return "public"


def check_endpoint_policy(endpoint: Endpoint, policy: TrustPolicy) -> str:
    """Validate the URL shape and port rules before any DNS lookup."""
    if endpoint.scheme == "http" and _is_public_literal(endpoint.host):
        raise _fail("public provider endpoints must use https://")
    if _is_literal(endpoint.host):
        category = classify_address(endpoint.host)
        if category == "loopback":
            _check_local_port(endpoint, policy)
        elif category == "private":
            if not policy.allow_private:
                raise _fail(
                    "this private endpoint is not approved; approve private network "
                    "endpoints in Settings first"
                )
        else:
            _check_public(endpoint, policy)
        return category

    # A hostname. Loopback names are treated as local; the resolved addresses
    # are still validated by resolve_and_validate().
    if endpoint.host in {"localhost", "localhost.localdomain"}:
        _check_local_port(endpoint, policy)
    return "hostname"


def _is_literal(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return False


def _is_public_literal(host: str) -> bool:
    return _is_literal(host) and classify_address(host) == "public"


def _check_local_port(endpoint: Endpoint, policy: TrustPolicy) -> None:
    if endpoint.port == DEFAULT_OLLAMA_PORT:
        return
    if endpoint.port in policy.approved_local_ports:
        return
    raise _fail(
        f"local provider port {endpoint.port} is not approved; the default is "
        f"{DEFAULT_OLLAMA_PORT} (Ollama). Approve this port in Settings to use it."
    )


def _check_public(endpoint: Endpoint, policy: TrustPolicy) -> None:
    if endpoint.scheme != "https":
        raise _fail("public provider endpoints must use https://")
    if endpoint.host not in policy.allowed_public_hosts:
        raise _fail(
            "public provider host is not allowlisted; add it to the approved "
            "provider hosts in Settings"
        )


def normalize_host_list(hosts: Iterable[str]) -> tuple[str, ...]:
    normalized: list[str] = []
    for entry in hosts:
        text = str(entry).strip()
        if not text:
            continue
        try:
            normalized.append(_normalize_host(text))
        except NexusError as exc:
            raise _fail(f"approved provider host {text!r} is invalid: {exc.detail}") from exc
    return tuple(sorted(set(normalized)))


def resolve_host(host: str, port: int) -> list[str]:
    """Return every A/AAAA answer. An empty answer is a rejection."""
    if _is_literal(host):
        return [host]
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise NexusError(
            "provider_unreachable", detail=f"DNS lookup failed for {host}"
        ) from exc
    addresses = sorted({str(info[4][0]) for info in infos})
    if not addresses:
        raise NexusError("provider_unreachable", detail=f"DNS returned no addresses for {host}")
    return addresses


def resolve_and_validate(endpoint: Endpoint, policy: TrustPolicy) -> ValidatedTarget:
    """Validate URL shape, resolve the name, and check every answer."""
    shape_category = check_endpoint_policy(endpoint, policy)
    addresses = resolve_host(endpoint.host, endpoint.port)
    if not addresses:
        raise NexusError(
            "provider_unreachable", detail=f"DNS returned no addresses for {endpoint.host}"
        )

    categories = {classify_address(address) for address in addresses}
    if len(categories) > 1:
        raise _fail(
            "provider DNS answers mix public and non-public addresses; refusing "
            "to connect to an ambiguous destination"
        )
    category = categories.pop()

    if category == "loopback":
        _check_local_port(endpoint, policy)
    elif category == "private":
        if not policy.allow_private:
            raise _fail(
                "provider host resolves to a private address that is not approved; "
                "approve private network endpoints in Settings first"
            )
    else:
        _check_public(endpoint, policy)

    if shape_category == "loopback" and category == "public":
        raise _fail("provider host resolves outside the loopback range")

    return ValidatedTarget(endpoint=endpoint, category=category, addresses=tuple(addresses))
