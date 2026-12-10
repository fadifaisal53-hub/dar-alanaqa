from __future__ import annotations


def test_agent_list(client) -> None:
    r = client.get("/v1/agents")
    assert r.status_code == 200
    ids = [a["id"] for a in r.json()]
    assert "mathematics" in ids
    assert "orchestrator" in ids


def test_agent_run_math(client) -> None:
    r = client.post("/v1/agents/runs", json={"goal": "solve", "expression": "2+3", "x": 1})
    assert r.status_code == 201
    rid = r.json()["id"]
    run = client.get(f"/v1/agents/runs/{rid}")
    assert run.status_code == 200
    assert run.json()["status"] in ("completed", "partial")
    tasks = run.json()["tasks"]
    assert len(tasks) >= 1


def test_agent_run_document(client, tmp_path) -> None:
    # upload doc
    content = b"# Chapter\nSolar energy is renewable."
    files = {"file": ("d.md", content, "text/markdown")}
    up = client.post("/v1/documents", files=files)
    assert up.status_code == 201
    doc_id = up.json()["id"]
    r = client.post("/v1/agents/runs", json={"goal": "analyze", "document_id": doc_id})
    assert r.status_code == 201
    rid = r.json()["id"]
    run = client.get(f"/v1/agents/runs/{rid}")
    assert run.status_code == 200
    assert run.json()["status"] in ("completed", "partial")