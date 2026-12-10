"""Reliability: terminal runs, restart recovery, non-blocking settings, task list."""

from __future__ import annotations

import time
from pathlib import Path

from fastapi.testclient import TestClient

from nexus_api.kernel.config import Settings
from nexus_api.kernel.models import ErrorBody, Run, StageState
from nexus_api.main import create_app
from nexus_api.orchestration.pipeline import STAGES
from nexus_api.storage.repository import Repository, now_iso

ORIGIN = "http://127.0.0.1:5173"


def _running_run(repository: Repository) -> str:
    at = now_iso()
    run = Run(
        id="run_interrupted1",
        input={"text": "Explain heat islands", "locale": "en", "include_memory": False},
        status="running",
        stages=[StageState(stage=stage, status="pending") for stage in STAGES],
        artifact_ids=[],
        created_at=at,
        updated_at=at,
    )
    run.stages[0].status = "running"
    repository.create_run(run)
    return run.id


def test_unexpected_runner_failure_still_reaches_a_terminal_state(client: TestClient, monkeypatch) -> None:
    def explode(text: str):
        raise RuntimeError("simulated classifier failure")

    monkeypatch.setattr("nexus_api.orchestration.planner.Planner.classify", explode)
    accepted = client.post("/v1/runs", json={"text": "Explain entropy"})
    assert accepted.status_code == 202
    run = client.get(f"/v1/runs/{accepted.json()['runId']}").json()
    assert run["status"] == "failed"
    assert run["error"]["code"] == "internal_error"
    assert "unexpectedly" in run["error"]["detail"]


def test_interrupted_runs_are_failed_at_startup_and_not_rerun(tmp_path: Path) -> None:
    repository = Repository(tmp_path / "recover.db")
    run_id = _running_run(repository)
    recovered = repository.recover_interrupted_runs()
    repository.close()

    assert recovered == 1
    reopened = Repository(tmp_path / "recover.db")
    run = reopened.get_run(run_id)
    assert run is not None
    assert run.status == "failed"
    assert run.error is not None
    assert "interrupted" in run.error.detail
    assert all(state.status == "skipped" for state in run.stages)
    assert reopened.recover_interrupted_runs() == 0
    reopened.close()


def test_settings_do_not_block_on_a_dead_provider(tmp_path: Path) -> None:
    settings = Settings(db_path=tmp_path / "slow.db", cors_origins=(ORIGIN,))
    with TestClient(create_app(settings), client=("127.0.0.1", 1), headers={"Origin": ORIGIN}) as client:
        # A closed loopback port: connection refused quickly, but the point is
        # that GET /settings never probes it.
        container = client.app.state.container
        container.repository.save_provider_config(
            url="http://127.0.0.1:9", model="m", secret_ref=None, fingerprint=None
        )
        container.provider = type(container.provider)(
            container.provider.config.__class__(
                url="http://127.0.0.1:9",
                model="m",
                api_key=None,
                timeout_seconds=60,
            )
        )
        started = time.monotonic()
        response = client.get("/v1/settings")
        elapsed = time.monotonic() - started

    assert response.status_code == 200
    assert response.json()["providers"][0]["health"] == "unknown"
    assert elapsed < 1.0


def test_task_list_endpoint_returns_every_task_in_one_request(client: TestClient) -> None:
    first = client.post("/v1/projects", json={"name": "One"}).json()
    second = client.post("/v1/projects", json={"name": "Two"}).json()
    client.post(f"/v1/projects/{first['id']}/tasks", json={"title": "A"})
    client.post(f"/v1/projects/{second['id']}/tasks", json={"title": "B"})

    response = client.get("/v1/tasks")
    assert response.status_code == 200
    assert sorted(task["title"] for task in response.json()) == ["A", "B"]


def test_health_reports_pdf_and_secret_status(client: TestClient) -> None:
    body = client.get("/v1/health").json()
    assert body["pdf"]["mode"] in {"job_object", "monitored", "unavailable", "uninitialized"}
    assert body["secrets"]["backend"]
    assert "detail" in body["secrets"]
