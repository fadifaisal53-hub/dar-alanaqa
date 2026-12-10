"""Run lifecycle, SSE replay and honest blockers."""

from __future__ import annotations

import json


def parse_sse(body: str) -> list[dict]:
    events: list[dict] = []
    for block in body.strip().split("\n\n"):
        data = [line[6:] for line in block.split("\n") if line.startswith("data: ")]
        if data:
            events.append(json.loads(data[0]))
    return events


def test_run_classifies_plans_and_fails_at_the_capability_gate(client) -> None:
    response = client.post("/v1/runs", json={"text": "Compare these two papers", "locale": "en"})
    assert response.status_code == 202
    accepted = response.json()
    assert accepted["status"] == "queued"

    run = client.get(f"/v1/runs/{accepted['runId']}").json()
    assert run["intent"] == "compare"
    assert run["plan"]["method"] == "rules"
    assert run["plan"]["matched"]
    assert run["plan"]["steps"][0]["capabilityId"] == "discover.compare"
    assert run["plan"]["blockers"]
    assert run["plan"]["assumptions"]

    assert run["status"] == "failed"
    assert run["error"]["code"] == "capability_planned"
    assert "discover.compare" in run["error"]["detail"]

    # Optional contract fields are omitted, not stored as null.
    assert "projectId" not in run
    assert "action" not in run["error"]
    assert "requestId" not in run["error"]

    assert run["verification"]["status"] == "skipped"
    assert all(check["status"] == "skipped" for check in run["verification"]["checks"])
    assert run["verification"]["notVerified"]

    stages = {state["stage"]: state["status"] for state in run["stages"]}
    assert stages["classify"] == "succeeded"
    assert stages["execute"] == "failed"
    assert stages["verify"] == "skipped"
    assert stages["present"] == "skipped"
    assert run["artifactIds"] == []


def test_arabic_request_classifies_with_arabic_keywords(client) -> None:
    accepted = client.post(
        "/v1/runs", json={"text": "قارن بين المصدرين", "locale": "ar"}
    ).json()
    run = client.get(f"/v1/runs/{accepted['runId']}").json()
    assert run["intent"] == "compare"
    assert run["input"]["locale"] == "ar"
    assert run["error"]["message"] == "هذه القدرة مخطّطة ولم تُنفَّذ بعد."


def test_no_keyword_falls_back_to_explain(client) -> None:
    accepted = client.post("/v1/runs", json={"text": "urban heat"}).json()
    run = client.get(f"/v1/runs/{accepted['runId']}").json()
    assert run["intent"] == "explain"
    assert run["plan"]["confidence"] == 0.2
    assert run["plan"]["steps"][0]["capabilityId"] == "create.draft"


def test_sse_replays_the_persisted_event_log(client) -> None:
    accepted = client.post("/v1/runs", json={"text": "Plan the next quarter"}).json()
    run_id = accepted["runId"]

    response = client.get(f"/v1/runs/{run_id}/events")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    events = parse_sse(response.text)
    assert events
    seqs = [event["seq"] for event in events]
    assert seqs == sorted(seqs)
    assert len(seqs) == len(set(seqs))
    assert events[0]["type"] == "run.created"
    assert events[-1]["type"] == "run.error"
    assert any(event["type"] == "run.plan" for event in events)
    assert all(event["runId"] == run_id for event in events)
    assert "action" not in events[-1]["run"]["error"]

    replayed = parse_sse(
        client.get(f"/v1/runs/{run_id}/events", headers={"Last-Event-ID": str(seqs[-2])}).text
    )
    assert [event["seq"] for event in replayed] == [seqs[-1]]


def test_cancel_after_a_terminal_state_conflicts(client) -> None:
    accepted = client.post("/v1/runs", json={"text": "Explain entropy"}).json()
    response = client.post(f"/v1/runs/{accepted['runId']}/cancel")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "invalid_input"


def test_run_input_is_validated(client) -> None:
    empty = client.post("/v1/runs", json={"text": "   "})
    assert empty.status_code == 400
    assert empty.json()["error"]["code"] == "invalid_input"

    long_text = "x" * 5000
    too_long = client.post("/v1/runs", json={"text": long_text})
    assert too_long.status_code == 400

    missing = client.get("/v1/runs/run_missing")
    assert missing.status_code == 404
