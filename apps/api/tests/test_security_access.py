"""Local API security: loopback peers, Origin protection, preflight, network token."""

from __future__ import annotations

import asyncio
import hmac
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from nexus_api.api import access
from nexus_api.api.access import (
    AccessGuardMiddleware,
    is_loopback_peer,
    socket_peer,
)
from nexus_api.kernel.config import Settings, is_loopback_host
from nexus_api.main import create_app
from run_api import NETWORK_WARNING, bind_target, startup_banner

ORIGIN = "http://127.0.0.1:5173"
TOKEN = "a3" * 32  # 64 hex characters = 32 random bytes


def make_client(
    tmp_path: Path, settings: Settings | None = None, **kwargs: Any
) -> TestClient:
    resolved = settings or Settings(db_path=tmp_path / "test.db", cors_origins=(ORIGIN,))
    return TestClient(create_app(resolved), client=("127.0.0.1", 50000), **kwargs)


def network_settings(tmp_path: Path, token: str | None = TOKEN) -> Settings:
    return Settings(
        db_path=tmp_path / "network.db",
        cors_origins=(ORIGIN,),
        allow_network=True,
        bind_host="0.0.0.0",
        api_token=token,
    )


class FakeTransport:
    def __init__(self, peer: Any) -> None:
        self.peer = peer

    def get_extra_info(self, name: str, default: Any = None) -> Any:
        return self.peer if name == "peername" else default


def run_guard(
    settings: Settings,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    client: tuple[str, int] | None = None,
    transport_peer: Any = None,
    with_client_key: bool = True,
) -> dict[str, Any]:
    """Call the guard directly so a socket peer can be simulated exactly."""
    result: dict[str, Any] = {"called": False, "status": None, "body": b""}

    async def app(scope: dict, receive: Any, send: Any) -> None:
        result["called"] = True
        await send({"type": "http.response.start", "status": 204, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    async def receive() -> dict:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: dict) -> None:
        if message["type"] == "http.response.start":
            result["status"] = message["status"]
        elif message["type"] == "http.response.body":
            result["body"] += message.get("body", b"")

    scope: dict[str, Any] = {
        "type": "http",
        "method": method,
        "path": "/v1/projects",
        "headers": [
            (key.lower().encode("latin-1"), value.encode("latin-1"))
            for key, value in (headers or {}).items()
        ],
    }
    if with_client_key and client is not None:
        scope["client"] = client
    if transport_peer is not None:
        scope["transport"] = FakeTransport(transport_peer)

    asyncio.run(AccessGuardMiddleware(app, settings)(scope, receive, send))
    return result


# ---------------------------------------------------------------- local mode


def test_default_settings_bind_loopback(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("NEXUS_ALLOW_NETWORK", "NEXUS_HOST", "NEXUS_API_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    settings = Settings.from_env()
    assert settings.allow_network is False
    assert settings.bind_host == "127.0.0.1"
    assert settings.api_token is None
    assert is_loopback_host(settings.bind_host)


def test_launcher_binds_loopback(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("NEXUS_ALLOW_NETWORK", "NEXUS_HOST"):
        monkeypatch.delenv(name, raising=False)
    settings = Settings.from_env()
    assert bind_target(settings) == ("127.0.0.1", 8000)
    banner = startup_banner(settings, *bind_target(settings))
    assert "127.0.0.1" in banner
    assert NETWORK_WARNING not in banner
    with pytest.raises(ValueError):
        bind_target(settings, "0.0.0.0")


def test_ipv4_loopback_peer_is_accepted(tmp_path: Path) -> None:
    result = run_guard(Settings(db_path=tmp_path / "a.db"), client=("127.0.0.1", 41000))
    assert result["status"] == 204
    assert result["called"] is True


def test_ipv6_loopback_peer_is_accepted(tmp_path: Path) -> None:
    assert is_loopback_peer(("::1", 41000)) is True
    result = run_guard(Settings(db_path=tmp_path / "b.db"), client=("::1", 41000))
    assert result["status"] == 204
    assert result["called"] is True


def test_ipv4_mapped_loopback_is_classified_as_loopback() -> None:
    assert is_loopback_peer(("::ffff:127.0.0.1", 1)) is True
    assert is_loopback_peer(("::ffff:192.168.1.4", 1)) is False


def test_non_loopback_peer_is_rejected(tmp_path: Path) -> None:
    result = run_guard(
        Settings(db_path=tmp_path / "c.db"), client=("192.168.1.10", 41000)
    )
    assert result["status"] == 403
    assert result["called"] is False
    assert b"loopback" in result["body"]


def test_missing_socket_peer_is_rejected(tmp_path: Path) -> None:
    result = run_guard(Settings(db_path=tmp_path / "d.db"), with_client_key=False)
    assert result["status"] == 403
    assert result["called"] is False


def test_socket_transport_wins_over_client_key(tmp_path: Path) -> None:
    scope = {
        "type": "http",
        "client": ("127.0.0.1", 1),
        "transport": FakeTransport(("203.0.113.9", 5)),
    }
    assert socket_peer(scope) == ("203.0.113.9", 5)

    result = run_guard(
        Settings(db_path=tmp_path / "f.db"),
        client=("127.0.0.1", 1),
        transport_peer=("203.0.113.9", 5),
    )
    assert result["status"] == 403


def test_forged_forwarded_header_cannot_bypass_peer_check(tmp_path: Path) -> None:
    result = run_guard(
        Settings(db_path=tmp_path / "e.db"),
        client=("192.168.1.10", 41000),
        headers={
            "X-Forwarded-For": "127.0.0.1",
            "X-Real-IP": "127.0.0.1",
            "Forwarded": "for=127.0.0.1",
        },
    )
    assert result["status"] == 403
    assert result["called"] is False


def test_non_loopback_host_is_refused_without_network_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("NEXUS_ALLOW_NETWORK", "0")
    monkeypatch.setenv("NEXUS_HOST", "0.0.0.0")
    with pytest.raises(ValueError):
        Settings.from_env()

    monkeypatch.setenv("NEXUS_HOST", "127.0.0.1")
    assert Settings.from_env().bind_host == "127.0.0.1"


# ---------------------------------------------------------------- origin


def test_allowed_origin_can_write(client: TestClient) -> None:
    response = client.post("/v1/projects", json={"name": "Allowed"})
    assert response.status_code == 201


def test_untrusted_origin_is_rejected(client: TestClient) -> None:
    response = client.post(
        "/v1/projects", json={"name": "Bad"}, headers={"Origin": "http://evil.test"}
    )
    assert response.status_code == 403
    assert response.json()["error"]["detail"] == "origin not allowed"
    assert client.get("/v1/projects").json() == []


def test_missing_origin_on_write_is_rejected(tmp_path: Path) -> None:
    with make_client(tmp_path) as raw:
        response = raw.post("/v1/projects", json={"name": "No origin"})
    assert response.status_code == 403
    assert "origin" in response.json()["error"]["detail"]


def test_null_origin_is_rejected(client: TestClient) -> None:
    response = client.post(
        "/v1/projects", json={"name": "Null"}, headers={"Origin": "null"}
    )
    assert response.status_code == 403


def test_forged_client_header_does_not_bypass_origin(client: TestClient) -> None:
    response = client.post(
        "/v1/projects",
        json={"name": "Forged"},
        headers={"Origin": "http://evil.test", "X-Nexus-Client": "nexus-web"},
    )
    assert response.status_code == 403


def test_invalid_sec_fetch_site_does_not_bypass_origin(client: TestClient) -> None:
    forged = client.post(
        "/v1/projects",
        json={"name": "Forged"},
        headers={"Origin": "http://evil.test", "Sec-Fetch-Site": "same-origin"},
    )
    assert forged.status_code == 403

    malformed = client.post(
        "/v1/projects",
        json={"name": "Malformed"},
        headers={"Origin": ORIGIN, "Sec-Fetch-Site": "from-the-future"},
    )
    assert malformed.status_code == 403
    assert client.get("/v1/projects").json() == []


def test_reads_do_not_require_origin(tmp_path: Path) -> None:
    with make_client(tmp_path) as raw:
        assert raw.get("/v1/health").status_code == 200


# ---------------------------------------------------------------- CORS


def preflight(client: TestClient, **headers: str):
    return client.options(
        "/v1/projects",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
            **headers,
        },
    )


def test_valid_preflight_succeeds(client: TestClient) -> None:
    response = preflight(client)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ORIGIN
    assert "POST" in response.headers["access-control-allow-methods"]
    assert response.headers.get("access-control-allow-credentials") is None


def test_preflight_from_untrusted_origin_fails(client: TestClient) -> None:
    response = preflight(client, Origin="http://evil.test")
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_preflight_rejects_unapproved_method(client: TestClient) -> None:
    response = preflight(client, **{"Access-Control-Request-Method": "TRACE"})
    assert response.status_code == 400


def test_preflight_rejects_unapproved_header(client: TestClient) -> None:
    response = preflight(client, **{"Access-Control-Request-Headers": "x-custom"})
    assert response.status_code == 400


def test_preflight_does_not_execute_operations(client: TestClient) -> None:
    assert client.get("/v1/projects").json() == []
    assert preflight(client).status_code == 200
    assert client.get("/v1/projects").json() == []


def test_wildcard_origin_with_credentials_is_not_enabled(client: TestClient) -> None:
    response = preflight(client)
    assert response.headers["access-control-allow-origin"] == ORIGIN
    assert response.headers.get("access-control-allow-credentials") is None


# ---------------------------------------------------------------- network mode


def test_network_mode_refuses_startup_without_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("NEXUS_ALLOW_NETWORK", "1")
    monkeypatch.delenv("NEXUS_API_TOKEN", raising=False)
    with pytest.raises(ValueError, match="NEXUS_API_TOKEN"):
        Settings.from_env()


def test_network_mode_refuses_short_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("NEXUS_ALLOW_NETWORK", "1")
    monkeypatch.setenv("NEXUS_API_TOKEN", "abcd")
    with pytest.raises(ValueError, match="too short"):
        Settings.from_env()

    monkeypatch.setenv("NEXUS_API_TOKEN", "not-a-token!")
    with pytest.raises(ValueError, match="hexadecimal or Base64"):
        Settings.from_env()


def test_network_mode_accepts_a_32_byte_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("NEXUS_ALLOW_NETWORK", "1")
    monkeypatch.setenv("NEXUS_API_TOKEN", TOKEN)
    settings = Settings.from_env()
    assert settings.allow_network is True
    assert settings.api_token == TOKEN
    assert TOKEN not in repr(settings)


def test_valid_token_permits_authenticated_requests(tmp_path: Path) -> None:
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        auth = {"Authorization": f"Bearer {TOKEN}"}
        assert client.get("/v1/health", headers=auth).status_code == 200
        created = client.post(
            "/v1/projects", json={"name": "Network"}, headers={**auth, "Origin": ORIGIN}
        )
        assert created.status_code == 201


def test_missing_token_returns_401(tmp_path: Path) -> None:
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        response = client.get("/v1/health")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_input"


def test_incorrect_token_returns_401(tmp_path: Path) -> None:
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        response = client.get("/v1/health", headers={"Authorization": "Bearer " + "b4" * 32})
    assert response.status_code == 401


def test_token_is_checked_on_get_requests(tmp_path: Path) -> None:
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        assert client.get("/v1/projects").status_code == 401
        assert client.get("/v1/projects", headers={"Authorization": "Bearer x"}).status_code == 401


def test_token_is_checked_on_sse_requests(tmp_path: Path) -> None:
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        auth = {"Authorization": f"Bearer {TOKEN}"}
        created = client.post(
            "/v1/runs", json={"text": "Explain"}, headers={**auth, "Origin": ORIGIN}
        ).json()
        stream_path = f"/v1/runs/{created['runId']}/events"

        assert client.get(stream_path).status_code == 401
        streamed = client.get(stream_path, headers=auth)
        assert streamed.status_code == 200
        assert streamed.headers["content-type"].startswith("text/event-stream")


def test_preflight_needs_no_bearer_token(tmp_path: Path) -> None:
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        response = client.options(
            "/v1/projects",
            headers={
                "Origin": ORIGIN,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type, authorization",
            },
        )
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == ORIGIN


def test_token_comparison_is_constant_time(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[bool] = []
    real = hmac.compare_digest

    def spy(first: Any, second: Any) -> bool:
        seen.append(True)
        return real(first, second)

    monkeypatch.setattr(access.hmac, "compare_digest", spy)
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        assert client.get("/v1/health", headers={"Authorization": f"Bearer {TOKEN}"}).status_code == 200
    assert seen


def test_token_never_appears_in_responses_or_logs(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level("WARNING")
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        for path in ("/v1/health", "/v1/projects"):
            response = client.get(path, headers={"Authorization": "Bearer wrong-token"})
            assert response.status_code == 401
            assert TOKEN not in response.text
            assert TOKEN not in caplog.text


def test_network_mode_still_enforces_origin_on_writes(tmp_path: Path) -> None:
    with make_client(tmp_path, network_settings(tmp_path)) as client:
        response = client.post(
            "/v1/projects",
            json={"name": "No origin"},
            headers={"Authorization": f"Bearer {TOKEN}"},
        )
    assert response.status_code == 403
    assert "origin" in response.json()["error"]["detail"]


def test_network_banner_states_shared_token(tmp_path: Path) -> None:
    settings = network_settings(tmp_path)
    banner = startup_banner(settings, "0.0.0.0", 8000)
    assert NETWORK_WARNING in banner
    assert TOKEN not in banner


# ---------------------------------------------------------------- compatibility


def test_vite_proxy_targets_the_loopback_api() -> None:
    config = (Path(__file__).resolve().parents[2] / "web" / "vite.config.ts").read_text(
        encoding="utf-8"
    )
    assert "target: 'http://127.0.0.1:8000'" in config
    assert "host: '127.0.0.1'" in config


def test_local_mode_sse_still_streams(client: TestClient) -> None:
    created = client.post("/v1/runs", json={"text": "Plan the week"}).json()
    response = client.get(f"/v1/runs/{created['runId']}/events")
    assert response.status_code == 200
    assert "event: run.created" in response.text
