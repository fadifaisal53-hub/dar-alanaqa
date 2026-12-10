"""Supported NEXUS API launcher.

Loopback binding is the default and cannot be changed without network mode:

    py -3 apps/api/run_api.py                    # http://127.0.0.1:8000
    NEXUS_ALLOW_NETWORK=1 NEXUS_API_TOKEN=<hex> py -3 apps/api/run_api.py --host 0.0.0.0

``--host`` is validated: a non-loopback address is refused unless network mode
is on and a valid token is set. Proxy headers are never interpreted.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

API_ROOT = Path(__file__).resolve().parent
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

import uvicorn  # noqa: E402

from nexus_api.kernel.config import Settings, is_loopback_host  # noqa: E402

NETWORK_WARNING = (
    "NEXUS NETWORK MODE ENABLED — NEXUS DOES NOT PROVIDE USER ACCOUNTS. "
    "ACCESS IS PROTECTED BY A SHARED API TOKEN."
)


def bind_target(settings: Settings, host_override: str | None = None) -> tuple[str, int]:
    """Resolve the address the server will bind. Raises on an unsafe value."""
    host = (host_override or settings.bind_host).strip()
    if not settings.allow_network and not is_loopback_host(host):
        raise ValueError(
            f"refusing to bind {host!r}: network mode is off. "
            "Set NEXUS_ALLOW_NETWORK=1 and NEXUS_API_TOKEN to expose the API."
        )
    if not settings.allow_network and not is_loopback_host(settings.bind_host):
        raise ValueError(
            f"refusing to bind {settings.bind_host!r}: network mode is off."
        )
    return host, settings.bind_port


def startup_banner(settings: Settings, host: str, port: int) -> str:
    lines = ["", "NEXUS API"]
    if settings.allow_network:
        lines.append(NETWORK_WARNING)
        lines.append(f"  mode:      network (shared bearer token required)")
    else:
        lines.append("  mode:      local (loopback peers only)")
    lines.append(f"  bind:      http://{host}:{port}")
    lines.append("  network:   none" if not settings.allow_network else "  network:   exposed")
    lines.append("  proxies:   forwarded headers ignored; socket peer is authoritative")
    if not settings.allow_network:
        lines.append(f"  origins:   {', '.join(settings.cors_origins)}")
    lines.append("")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    settings = Settings.from_env()

    parser = argparse.ArgumentParser(description="Start the NEXUS API.")
    parser.add_argument(
        "--host",
        default=settings.bind_host,
        help="bind address (non-loopback requires NEXUS_ALLOW_NETWORK=1)",
    )
    parser.add_argument("--port", type=int, default=settings.bind_port)
    parser.add_argument("--reload", action="store_true", help="reload on source changes")
    args = parser.parse_args(argv)

    if not 1 <= args.port <= 65535:
        print(f"NEXUS API refused to start: port {args.port} is out of range", file=sys.stderr)
        return 2

    try:
        host, port = bind_target(settings, args.host)
    except ValueError as exc:
        print(f"NEXUS API refused to start: {exc}", file=sys.stderr)
        return 2

    print(startup_banner(settings, host, port), flush=True)
    uvicorn.run(
        "nexus_api.main:app",
        app_dir=str(API_ROOT),
        host=host,
        port=port,
        reload=args.reload,
        proxy_headers=False,
        forwarded_allow_ips=None,
        log_level="info",
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except ValueError as error:  # startup validation from Settings.from_env
        print(f"NEXUS API refused to start: {error}", file=sys.stderr)
        raise SystemExit(2)
