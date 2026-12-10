"""Pinned HTTP transport for provider calls.

The destination is validated by ``providers/trust.py`` first. This module then
gives httpcore a network backend that connects to one of the validated IP
addresses instead of resolving the hostname again. The request URL keeps the
original hostname, so the ``Host`` header and TLS SNI stay correct, and the
default certificate verification still checks the hostname.

Built on the public httpcore interfaces only (``ConnectionPool`` with a
``network_backend``). The installed versions are checked at import time; an
unexpected version fails closed instead of guessing.
"""

from __future__ import annotations

import ssl
import sys
from dataclasses import dataclass
from typing import Any, Iterable

import httpcore
import httpx

from .config import PROVIDER_TIMEOUT_MAX_SECONDS

from ..kernel.errors import NexusError
from .trust import ValidatedTarget

_SUPPORTED_HTTPX = "0.28"
_SUPPORTED_HTTPCORE = "1.0"

try:
    import certifi
except ImportError:  # pragma: no cover - httpx installs certifi
    certifi = None  # type: ignore[assignment]


def _check_versions() -> None:
    httpx_version = getattr(httpx, "__version__", "")
    httpcore_version = getattr(httpcore, "__version__", "")
    if not httpx_version.startswith(_SUPPORTED_HTTPX):
        raise RuntimeError(
            f"providers/transport.py supports httpx {_SUPPORTED_HTTPX}.x, found {httpx_version}"
        )
    if not httpcore_version.startswith(_SUPPORTED_HTTPCORE):
        raise RuntimeError(
            "providers/transport.py supports httpcore "
            f"{_SUPPORTED_HTTPCORE}.x, found {httpcore_version}"
        )


class PinnedNetworkBackend(httpcore.SyncBackend):
    """Connects to a validated IP address, never to a freshly resolved name."""

    def __init__(self, addresses: Iterable[str], *, port: int) -> None:
        self.addresses = tuple(addresses)
        self.port = port
        self.connected_address: str | None = None

    def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Any = None,
    ) -> httpcore.NetworkStream:
        # ``host`` is deliberately ignored: only validated addresses are used.
        last_error: Exception | None = None
        for address in self.addresses:
            try:
                stream = super().connect_tcp(
                    address,
                    self.port,
                    timeout=timeout,
                    local_address=local_address,
                    socket_options=socket_options,
                )
            except Exception as exc:  # try the next validated answer
                last_error = exc
                continue
            self.connected_address = address
            return stream
        raise httpcore.ConnectError(
            f"could not connect to any validated address for {host}"
        ) from last_error


class _ResponseStream(httpx.SyncByteStream):
    def __init__(self, stream: Any) -> None:
        self._stream = stream

    def __iter__(self):
        yield from self._stream

    def close(self) -> None:
        self._stream.close()


@dataclass
class PinnedTransport(httpx.BaseTransport):
    """One transport bound to one validated endpoint."""

    target: ValidatedTarget
    timeout: float
    backend: PinnedNetworkBackend = None  # type: ignore[assignment]
    pool: httpcore.ConnectionPool = None  # type: ignore[assignment]

    def __post_init__(self) -> None:
        _check_versions()
        self.backend = PinnedNetworkBackend(self.target.addresses, port=self.target.endpoint.port)
        context = ssl.create_default_context(cafile=certifi.where() if certifi else None)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        self.pool = httpcore.ConnectionPool(
            ssl_context=context,
            network_backend=self.backend,
            max_connections=4,
            retries=0,
        )

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        extensions = dict(request.extensions)
        # Keep the original hostname for TLS SNI and certificate verification.
        extensions["sni_hostname"] = self.target.endpoint.host
        core_request = httpcore.Request(
            method=request.method,
            url=httpcore.URL(
                scheme=request.url.raw_scheme,
                host=self.target.endpoint.host,
                port=self.target.endpoint.port,
                target=request.url.raw_path,
            ),
            headers=request.headers.raw,
            content=request.stream,
            extensions=extensions,
        )
        try:
            response = self.pool.handle_request(core_request)
        except httpcore.ConnectError as exc:
            raise NexusError(
                "provider_unreachable", detail="could not connect to the provider"
            ) from exc
        except httpcore.TimeoutException as exc:
            raise NexusError("provider_unreachable", detail="provider timed out") from exc
        except httpcore.UnsupportedProtocol as exc:
            raise NexusError(
                "provider_unreachable", detail="provider used an unsupported protocol"
            ) from exc
        except httpcore.ProxyError as exc:  # pragma: no cover - no proxies configured
            raise NexusError("provider_unreachable", detail="provider proxy error") from exc
        except (httpcore.NetworkError, httpcore.ProtocolError) as exc:
            raise NexusError("provider_unreachable", detail="provider connection failed") from exc
        return httpx.Response(
            status_code=response.status,
            headers=response.headers,
            stream=_ResponseStream(response.stream),
            extensions=response.extensions,
        )

    def close(self) -> None:
        self.pool.close()


def build_client(target: ValidatedTarget, *, timeout: float) -> httpx.Client:
    """An HTTP client that cannot follow redirects or use environment proxies."""
    bounded = max(1.0, min(float(timeout), PROVIDER_TIMEOUT_MAX_SECONDS))
    return httpx.Client(
        transport=PinnedTransport(target=target, timeout=bounded),
        timeout=bounded,
        follow_redirects=False,
        trust_env=False,
        headers={"User-Agent": "nexus-provider/1"},
    )


def httpcore_version() -> str:
    return getattr(httpcore, "__version__", "unknown")


if __name__ == "__main__":  # pragma: no cover - manual version report
    print("httpx", getattr(httpx, "__version__", "unknown"), file=sys.stderr)
    print("httpcore", httpcore_version(), file=sys.stderr)
