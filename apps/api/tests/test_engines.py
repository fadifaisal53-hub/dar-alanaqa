from __future__ import annotations

from fastapi.testclient import TestClient

from nexus_api.kernel.config import Settings


def test_math_engine_solve(client: TestClient) -> None:
    response = client.post(
        "/v1/engines/run",
        json={"engine": "math", "capability": "math.solve", "input": {"equation": "x**2-4", "variable": "x"}},
    )
    assert response.status_code == 200
    assert response.json()["result"]["solutions"] == ["-2", "2"]


def test_engineering_ohm(client: TestClient) -> None:
    response = client.post(
        "/v1/engines/run",
        json={"engine": "engineering", "capability": "engineering.ohm", "input": {"voltage": 12, "resistance": 4}},
    )
    assert response.status_code == 200
    assert response.json()["result"]["current"] == 3.0
