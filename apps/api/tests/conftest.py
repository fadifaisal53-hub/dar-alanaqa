"""Shared pytest fixtures: a fresh app, a fake provider server, in-memory secrets.

Provider tests use a real loopback HTTP server on an ephemeral port, approved
through the normal trust policy. No external network is used, and no real
credential store is touched: every test gets an in-memory secret store.
"""

from __future__ import annotations

import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from nexus_api.kernel.config import Settings  # noqa: E402
from nexus_api.main import create_app  # noqa: E402
from nexus_api.providers.secrets import SecretBackendStatus, SessionSecretStore  # noqa: E402

ALLOWED_ORIGIN = "http://127.0.0.1:5173"


@pytest.fixture(autouse=True)
def isolated_secret_store(monkeypatch: pytest.MonkeyPatch):
    """Never write to the machine's real credential store during tests."""
    store = SessionSecretStore()
    status = SecretBackendStatus(
        name="tests.memory", secure=True, detail="in-memory test store"
    )
    monkeypatch.setattr(
        "nexus_api.providers.credentials.create_secret_store", lambda: (store, status)
    )
    return store


class _ProviderHandler(BaseHTTPRequestHandler):
    state = None  # type: ignore[assignment]

    def log_message(self, *args) -> None:  # keep test output clean
        return

    def _send(self, status: int, payload: dict, headers: dict[str, str] | None = None) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        self.state["requests"].append(
            {"method": "GET", "path": self.path, "authorization": self.headers.get("Authorization")}
        )
        forced = self.state.get("force_status")
        if forced:
            self._send(int(forced), {"error": "forced"})
            return
        if self.path.endswith("/models"):
            self._send(200, {"data": [{"id": "m1"}, {"id": "m2"}]})
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else b""
        self.state["requests"].append(
            {"method": "POST", "path": self.path, "authorization": self.headers.get("Authorization")}
        )
        if self.state.get("redirect"):
            self._send(307, {"error": "moved"}, {"Location": self.state["redirect"]})
            return
        forced = self.state.get("force_status")
        if forced:
            self._send(int(forced), {"error": "forced"})
            return
        self._send(200, {"choices": [{"message": {"content": "Hello from model [1]."}}]})


@pytest.fixture()
def provider_server():
    """A loopback OpenAI-compatible stub. Returns (base_url, state)."""
    state: dict = {"requests": [], "redirect": None}
    handler = type("BoundProviderHandler", (_ProviderHandler,), {"state": state})
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_address[1]
    try:
        yield f"http://127.0.0.1:{port}", state, port
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


@pytest.fixture()
def client(tmp_path: Path):
    settings = Settings(
        db_path=tmp_path / "test.db",
        cors_origins=(ALLOWED_ORIGIN,),
    )
    with TestClient(
        create_app(settings),
        client=("127.0.0.1", 50000),
        headers={"Origin": ALLOWED_ORIGIN},
    ) as test_client:
        yield test_client
