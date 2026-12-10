"""Health, registry and CORS surface."""

from __future__ import annotations


def test_health_reports_honest_registry_counts(client) -> None:
    response = client.get("/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["milestone"] == "M2"
    assert sum(body["engines"].values()) == 14
    assert body["engines"]["PROTOTYPE"] == 8
    assert body["routable"] is True
    assert body["executable"] is False


def test_registry_is_served_with_limits_and_limitations(client) -> None:
    response = client.get("/v1/registry/engines")
    assert response.status_code == 200
    engines = response.json()
    assert len(engines) == 14
    brain = next(engine for engine in engines if engine["id"] == "brain")
    assert brain["status"] == "PROTOTYPE"
    assert brain["capabilities"][0]["status"] == "PROTOTYPE"
    assert brain["limitations"]
    assert all("timeoutMs" in engine["limits"] for engine in engines)


def test_capability_health_lists_every_engine(client) -> None:
    response = client.get("/v1/registry/health")
    assert response.status_code == 200
    rows = response.json()
    assert len(rows) == 14
    assert all(row["executable"] is False for row in rows)


def test_cors_preflight_allows_the_vite_origin(client) -> None:
    response = client.options(
        "/v1/projects",
        headers={
            "Origin": "http://127.0.0.1:5173",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"


def test_foreign_origin_mutation_is_rejected(client) -> None:
    response = client.post(
        "/v1/projects",
        json={"name": "Blocked"},
        headers={"Origin": "https://example.com"},
    )
    assert response.status_code == 403
    assert response.json()["error"]["detail"] == "origin not allowed"
