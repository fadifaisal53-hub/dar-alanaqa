"""Provider error regression: unauthorized mapping and messages."""

from __future__ import annotations

import pytest

from nexus_api.kernel.errors import MESSAGES, NexusError, message_for
from nexus_api.providers.client import ProviderClient
from nexus_api.providers.config import ProviderConfig, ProviderTrust
from fastapi.testclient import TestClient


def _client(base, port, key="test-key"):
    return ProviderClient(
        ProviderConfig(
            url=base,
            model="m",
            api_key=key,
            timeout_seconds=5,
            trust=ProviderTrust(local_ports=(port,)),
        )
    )


def test_provider_client_maps_401_to_unauthorized(provider_server) -> None:
    base, state, port = provider_server
    state["force_status"] = 401
    client = _client(base, port, key="test-key")
    with pytest.raises(NexusError) as exc:
        client.chat([{"role": "user", "content": "hi"}])
    assert exc.value.code == "provider_unauthorized"
    assert exc.value.http_status == 401


def test_provider_health_reports_unauthorized(provider_server) -> None:
    base, state, port = provider_server
    state["force_status"] = 401
    client = _client(base, port, key="test-key")
    desc = client.descriptor()
    assert desc.health == "unauthorized"


def test_provider_other_errors_not_unauthorized(provider_server) -> None:
    base, state, port = provider_server
    state["force_status"] = 500
    client = _client(base, port, key="test-key")
    desc = client.descriptor()
    assert desc.health != "unauthorized"
    with pytest.raises(NexusError) as exc:
        client.chat([{"role": "user", "content": "hi"}])
    assert exc.value.code != "provider_unauthorized"


def test_provider_unauthorized_messages_exist() -> None:
    assert "provider_unauthorized" in MESSAGES
    assert message_for("provider_unauthorized", "en")
    assert message_for("provider_unauthorized", "ar")
    assert message_for("provider_unauthorized", "en") != message_for("provider_unauthorized", "ar")


def test_api_returns_401_for_unauthorized_provider(client: TestClient, provider_server) -> None:
    base, state, port = provider_server
    state["force_status"] = 401
    # save provider config pointing to forced 401 server
    saved = client.put(
        "/v1/settings/provider",
        json={"url": base, "model": "m1", "apiKey": "k", "trust": {"allowPrivate": False, "allowedHosts": [], "localPorts": [port]}},
    )
    assert saved.status_code == 200
    # upload doc
    up = client.post("/v1/documents", files={"file": ("a.md", b"Alpha passage about solar panels.", "text/markdown")})
    assert up.status_code == 201
    # synthesized answer triggers provider chat -> 401
    resp = client.post("/v1/documents/answer/synthesized", json={"query": "solar panels"})
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "provider_unauthorized"
    # Arabic message when Accept-Language ar
    resp2 = client.post(
        "/v1/documents/answer/synthesized",
        json={"query": "solar panels"},
        headers={"Accept-Language": "ar"},
    )
    assert resp2.status_code == 401
    assert resp2.json()["error"]["code"] == "provider_unauthorized"
    assert resp2.json()["error"]["message"] == message_for("provider_unauthorized", "ar")