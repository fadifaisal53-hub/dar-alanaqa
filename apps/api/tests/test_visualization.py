from __future__ import annotations

from apps.api.tests.test_documents import upload


def test_visualization_crud_and_generation(client) -> None:
    # math plot
    r = client.post("/v1/visualizations/math-plot", json={"expression": "x*x", "x_min": -2, "x_max": 2, "points": 5})
    assert r.status_code == 200
    viz_id = r.json()["id"]

    got = client.get(f"/v1/visualizations/{viz_id}")
    assert got.status_code == 200
    assert got.json()["viz_type"] == "math_plot"

    # export
    j = client.get(f"/v1/visualizations/{viz_id}/export/json")
    assert j.status_code == 200
    svg = client.get(f"/v1/visualizations/{viz_id}/export/svg")
    assert svg.status_code == 200
    assert "svg" in svg.text

    # circuit
    c = client.post("/v1/visualizations/circuit", json={"voltage": 12, "resistance": 4})
    assert c.status_code == 200
    assert abs(c.json()["data"]["current"] - 3.0) < 1e-9

    # update + delete
    upd = client.patch(f"/v1/visualizations/{viz_id}", json={"title": "renamed"})
    assert upd.status_code == 200
    assert client.delete(f"/v1/visualizations/{viz_id}").status_code == 204
    assert client.get(f"/v1/visualizations/{viz_id}").status_code == 404


def test_document_to_visualization(client) -> None:
    created = upload(client, "x.md", "Solar panels generate electricity. Desalination uses electricity.".encode())
    doc_id = created.json()["id"]
    r = client.post("/v1/visualizations/from-document", json={"document_id": doc_id, "viz_type": "concept_map"})
    assert r.status_code == 200
    data = r.json()["data"]
    assert "nodes" in data
    assert len(data["nodes"]) >= 1

    # engine runner
    r2 = client.post("/v1/engines/run", json={"engine": "visual", "capability": "mathematical_visualization", "input": {"expression": "sin(x)"}})
    assert r2.status_code == 200


def test_invalid_graph_rejected(client) -> None:
    r = client.post("/v1/visualizations", json={"title": "bad", "viz_type": "concept_map", "data": {"nodes": [], "edges": []}})
    assert r.status_code == 400


def test_series_parallel(client) -> None:
    s = client.post("/v1/visualizations/series", json={"voltage": 12, "resistances": [2, 4]})
    assert s.status_code == 200
    assert abs(s.json()["data"]["total_resistance"] - 6) < 1e-9
    assert abs(s.json()["data"]["current"] - 2) < 1e-9
    p = client.post("/v1/visualizations/parallel", json={"voltage": 12, "resistances": [4, 4]})
    assert p.status_code == 200
    assert abs(p.json()["data"]["total_resistance"] - 2) < 1e-9


def test_math_plot_validation(client) -> None:
    # invalid domain
    r = client.post("/v1/visualizations/math-plot", json={"expression": "1/x", "x_min": -1, "x_max": 1, "points": 5})
    assert r.status_code == 200  # produces non-finite handled as null
    # excessive points
    r2 = client.post("/v1/visualizations/math-plot", json={"expression": "x", "points": 5000})
    assert r2.status_code == 400
    # multi
    m = client.post("/v1/visualizations/math-plot-multi", json={"expressions": ["x", "x*x"], "points": 5})
    assert m.status_code == 200
    assert len(m.json()["data"]["series"]) == 2


def test_math_expression_security(client) -> None:
    malicious = [
        "__import__('os').system('id')",
        "(lambda: 1)()",
        "x.__class__",
        "open('/etc/passwd').read()",
        "[x for x in range(10)]",
        "1; import os",
        "eval('1')",
        "exec('1')",
    ]
    for expr in malicious:
        r = client.post("/v1/visualizations/math-plot", json={"expression": expr, "points": 3})
        assert r.status_code == 400, expr
    # valid
    r = client.post("/v1/visualizations/math-plot", json={"expression": "sin(x)+cos(x)*2", "points": 3})
    assert r.status_code == 200
    # division by zero
    r = client.post("/v1/visualizations/math-plot", json={"expression": "1/(x-1)", "x_min": 0.5, "x_max": 1.5, "points": 3})
    assert r.status_code == 200  # non-finite handled as null