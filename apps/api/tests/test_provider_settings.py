"""Provider settings endpoints: save, reload, key storage and trust approvals."""

from __future__ import annotations

from fastapi.testclient import TestClient


SECRET = "sk-test-LEAK-12345"


def _trust(port: int, **extra) -> dict:
    return {"allowPrivate": False, "allowedHosts": [], "localPorts": [port], **extra}


def test_provider_test_not_configured(client: TestClient) -> None:
    response = client.post("/v1/settings/provider/test", json={"url": None, "model": "m"})
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is False
    assert body["health"] == "disabled"
    assert body["models"] == []


def test_provider_test_reports_health_and_models(client: TestClient, provider_server) -> None:
    base, state, port = provider_server
    response = client.post(
        "/v1/settings/provider/test",
        json={"url": base, "model": "m1", "trust": _trust(port)},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is True
    assert body["health"] == "ok"
    assert [m["id"] for m in body["models"]] == ["m1", "m2"]


def test_provider_save_and_reload(client: TestClient, provider_server) -> None:
    base, state, port = provider_server
    saved = client.put(
        "/v1/settings/provider",
        json={"url": base, "model": "m1", "apiKey": SECRET, "trust": _trust(port)},
    )
    assert saved.status_code == 200
    envelope = saved.json()
    assert envelope["providerUrl"] == base
    assert envelope["providerModel"] == "m1"
    assert envelope["providerKeyPresent"] is True
    assert SECRET not in saved.text

    # The key is not in the database record; only a reference and fingerprint are.
    stored = client.app.state.container.repository.get_provider_config()
    assert stored is not None
    assert "apiKey" not in stored
    assert stored["secretRef"]
    assert stored["fingerprint"]

    updated = client.put(
        "/v1/settings/provider",
        json={"url": base, "model": "m2", "apiKey": ""},
    )
    assert updated.status_code == 200
    assert updated.json()["providerModel"] == "m2"
    assert updated.json()["providerKeyPresent"] is True

    reloaded = client.get("/v1/settings").json()
    assert reloaded["providerUrl"] == base
    assert reloaded["providerModel"] == "m2"
    assert reloaded["providers"][0]["configured"] is True
    assert reloaded["providers"][0]["health"] in {"unknown", "ok"}


def test_provider_clear_key(client: TestClient, provider_server) -> None:
    base, state, port = provider_server
    client.put(
        "/v1/settings/provider",
        json={"url": base, "model": "m1", "apiKey": SECRET, "trust": _trust(port)},
    )
    cleared = client.put(
        "/v1/settings/provider",
        json={"url": base, "model": "m1", "clearApiKey": True},
    )
    assert cleared.status_code == 200
    stored = client.app.state.container.repository.get_provider_config()
    assert stored is not None
    assert stored.get("apiKey") is None
    assert stored.get("secretRef") is None
    assert client.app.state.container.credentials.store.get(stored.get("secretRef") or "x") is None


def test_provider_endpoint_change_requires_the_key_again(
    client: TestClient, provider_server
) -> None:
    base, state, port = provider_server
    client.put(
        "/v1/settings/provider",
        json={"url": base, "model": "m1", "apiKey": SECRET, "trust": _trust(port)},
    )
    changed = client.put(
        "/v1/settings/provider",
        json={"url": f"{base}/v2", "model": "m1"},
    )
    assert changed.status_code == 200
    body = changed.json()
    assert body["providerKeyPresent"] is False
    assert body["providerKeyNeedsReentry"] is True
    # The old key stays in the secure store, but it is not attached to the new endpoint.
    assert client.app.state.container.repository.get_provider_config()["secretRef"] is None


def test_provider_timeout_is_configurable(client: TestClient, provider_server) -> None:
    base, state, port = provider_server
    saved = client.put(
        "/v1/settings/provider",
        json={
            "url": base,
            "model": "m1",
            "trust": _trust(port),
            "timeoutSeconds": 240,
        },
    )
    assert saved.status_code == 200
    assert saved.json()["providerTimeoutSeconds"] == 240
    assert client.app.state.container.repository.get_provider_config()["timeout"] == 240
    reloaded = client.get("/v1/settings").json()
    assert reloaded["providerTimeoutSeconds"] == 240

    too_long = client.put(
        "/v1/settings/provider",
        json={"url": base, "model": "m1", "timeoutSeconds": 900},
    )
    assert too_long.status_code == 400
    assert too_long.json()["error"]["code"] == "invalid_input"
    # The old value survives a rejected update.
    assert client.get("/v1/settings").json()["providerTimeoutSeconds"] == 240


def test_provider_save_clears_on_null_url(client: TestClient, provider_server) -> None:
    base, state, port = provider_server
    client.put(
        "/v1/settings/provider",
        json={"url": base, "model": "m1", "trust": _trust(port)},
    )
    cleared = client.put(
        "/v1/settings/provider",
        json={"url": None, "model": "llama3.2"},
    )
    assert cleared.status_code == 200
    envelope = cleared.json()
    assert envelope["providerUrl"] is None
    reloaded = client.get("/v1/settings").json()
    assert reloaded["providerUrl"] is None
    assert reloaded["providers"][0]["configured"] is False
    assert reloaded["providers"][0]["health"] == "disabled"
