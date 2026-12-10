"""Local access guard: socket peer, browser Origin and network-mode token.

This is the single place where request admission is decided. It runs inside the
CORS middleware, so a well-formed preflight request is answered before the guard
and never reaches an application route.

Rules:
* Local mode (default): the raw socket peer must be a loopback address. Forwarded
  headers are never read.
* Network mode (``NEXUS_ALLOW_NETWORK=1``): every request needs
  ``Authorization: Bearer <token>``. This is one shared token, not user accounts.
* State-changing requests must carry an exactly allowlisted ``Origin`` in both
  modes, so a browser page cannot drive the API from another origin.

The ASGI server is started with proxy-header interpretation disabled, so
``scope["client"]`` is the TCP peer. Newer servers expose the socket itself as
``scope["transport"]``; when it is present, it wins. Missing peer information is
denied, never treated as local.
"""

from __future__ import annotations

import hmac
import ipaddress
import logging
from dataclasses import dataclass
from typing import Any, Awaitable, Callable

from starlette.datastructures import Headers
from starlette.responses import JSONResponse

from ..kernel.config import Settings
from ..kernel.errors import NexusError
from .errors import error_envelope

logger = logging.getLogger("nexus.api.access")

STATE_CHANGING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
SEC_FETCH_SITES = frozenset({"same-origin", "same-site", "cross-site", "none"})
BEARER_PREFIX = "bearer "

ASGIApp = Callable[[dict[str, Any], Callable[[], Awaitable[dict[str, Any]]], Callable[[dict[str, Any]], Awaitable[None]]], Awaitable[None]]


def _strip_host(host: str) -> str:
    value = host.strip()
    if value.startswith("[") and value.endswith("]"):
        value = value[1:-1]
    if "%" in value:
        value = value.split("%", 1)[0]
    return value


def is_loopback_peer(peer: Any) -> bool:
    """Classify a ``(host, port)`` peer. IPv4-mapped IPv6 is unwrapped first."""
    if not peer:
        return False
    try:
        host = peer[0]
    except (TypeError, IndexError):
        return False
    if not isinstance(host, str):
        return False
    try:
        address = ipaddress.ip_address(_strip_host(host))
    except ValueError:
        return False
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    return address.is_loopback


def socket_peer(scope: dict[str, Any]) -> Any:
    """Return the raw socket peer, or ``None`` when the server did not provide it."""
    transport = scope.get("transport")
    if transport is not None:
        try:
            peername = transport.get_extra_info("peername")
        except Exception:  # pragma: no cover - a broken transport must not pass
            logger.warning("socket transport did not expose a peer address")
            peername = None
        if peername:
            return peername
    return scope.get("client")


def bearer_token(headers: Headers) -> str | None:
    raw = headers.get("authorization")
    if raw is None:
        return None
    value = raw.strip()
    if not value.lower().startswith(BEARER_PREFIX):
        return None
    token = value[len(BEARER_PREFIX) :].strip()
    return token or None


def token_matches(presented: str | None, expected: str | None) -> bool:
    """Constant-time comparison; a missing side never matches."""
    if not presented or not expected:
        return False
    return hmac.compare_digest(presented.encode("utf-8"), expected.encode("utf-8"))


def _deny(status: int, detail: str, headers: Headers) -> JSONResponse:
    locale = "ar" if (headers.get("accept-language") or "").lower().startswith("ar") else "en"
    payload = error_envelope(NexusError(code="invalid_input", detail=detail), locale)
    return JSONResponse(
        status_code=status,
        content=payload,
        headers={"Cache-Control": "no-store"},
    )


def origin_denied(headers: Headers, allowed_origins: frozenset[str]) -> str | None:
    """Return a denial reason for a state-changing request, or ``None``."""
    origin = headers.get("origin")
    if origin is None or not origin.strip():
        return "origin header is required for state-changing requests"
    if origin.strip().lower() == "null":
        return "origin 'null' is not allowed"
    if origin not in allowed_origins:
        return "origin not allowed"

    # Defense in depth only: the exact Origin above is the authority.
    fetch_site = headers.get("sec-fetch-site")
    if fetch_site is not None and fetch_site.strip().lower() not in SEC_FETCH_SITES:
        return "sec-fetch-site is not valid"

    return None


@dataclass(frozen=True)
class AccessPolicy:
    allow_network: bool
    allowed_origins: frozenset[str]
    api_token: str | None

    @classmethod
    def from_settings(cls, settings: Settings) -> "AccessPolicy":
        return cls(
            allow_network=settings.allow_network,
            allowed_origins=frozenset(settings.cors_origins),
            api_token=settings.api_token,
        )


class AccessGuardMiddleware:
    """ASGI middleware enforcing peer, token and Origin rules."""

    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self.policy = AccessPolicy.from_settings(settings)

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)

        if not self.policy.allow_network:
            peer = socket_peer(scope)
            if not is_loopback_peer(peer):
                logger.warning(
                    "denied non-loopback peer for %s %s",
                    scope.get("method"),
                    scope.get("path"),
                )
                await _deny(
                    403,
                    "local mode accepts loopback peers only",
                    headers,
                )(scope, receive, send)
                return
        elif not token_matches(bearer_token(headers), self.policy.api_token):
            logger.warning(
                "denied request without a valid bearer token for %s %s",
                scope.get("method"),
                scope.get("path"),
            )
            await _deny(401, "a valid bearer token is required", headers)(
                scope, receive, send
            )
            return

        if (scope.get("method") or "").upper() in STATE_CHANGING_METHODS:
            reason = origin_denied(headers, self.policy.allowed_origins)
            if reason is not None:
                logger.warning(
                    "denied %s %s: %s",
                    scope.get("method"),
                    scope.get("path"),
                    reason,
                )
                await _deny(403, reason, headers)(scope, receive, send)
                return

        await self.app(scope, receive, send)
