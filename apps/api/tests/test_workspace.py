"""Projects, tasks, activity and preferences round-trips."""

from __future__ import annotations


def test_project_task_activity_flow(client) -> None:
    created = client.post(
        "/v1/projects",
        json={"name": "Urban heat", "description": "Islands", "objective": "Quantify"},
    )
    assert created.status_code == 201
    project = created.json()
    assert project["status"] == "active"
    assert project["tags"] == []
    assert "createdAt" in project

    listed = client.get("/v1/projects").json()
    assert [item["id"] for item in listed] == [project["id"]]

    task = client.post(
        f"/v1/projects/{project['id']}/tasks", json={"title": "Collect station data"}
    ).json()
    assert task["order"] == 0
    assert task["status"] == "todo"

    done = client.patch(f"/v1/tasks/{task['id']}", json={"status": "done"}).json()
    assert done["status"] == "done"

    archived = client.patch(
        f"/v1/projects/{project['id']}", json={"status": "archived"}
    ).json()
    assert archived["status"] == "archived"

    activity = client.get("/v1/activity").json()
    types = [event["type"] for event in activity]
    assert "project.created" in types
    assert "task.added" in types
    assert "task.status" in types
    assert "project.archived" in types

    assert client.delete(f"/v1/tasks/{task['id']}").status_code == 204
    assert client.get(f"/v1/projects/{project['id']}/tasks").json() == []


def test_missing_resources_use_the_error_envelope(client) -> None:
    response = client.get("/v1/projects/prj_missing")
    assert response.status_code == 404
    error = response.json()["error"]
    assert error["code"] == "not_found"
    assert error["requestId"].startswith("req_")


def test_empty_project_name_is_rejected(client) -> None:
    response = client.post("/v1/projects", json={"name": "   "})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_input"


def test_reset_requires_confirmation_and_clears_data(client) -> None:
    client.post("/v1/projects", json={"name": "Temporary"})

    refused = client.request("DELETE", "/v1/data", json={"confirm": False})
    assert refused.status_code == 400
    assert client.get("/v1/projects").json()

    cleared = client.request("DELETE", "/v1/data", json={"confirm": True})
    assert cleared.status_code == 204
    assert client.get("/v1/projects").json() == []
    assert client.get("/v1/activity").json() == []


def test_preferences_persist_and_reset(client) -> None:
    updated = client.patch("/v1/settings", json={"locale": "ar", "density": "compact"})
    assert updated.status_code == 200
    prefs = updated.json()["preferences"]
    assert prefs["locale"] == "ar"
    assert prefs["density"] == "compact"
    assert len(updated.json()["providers"]) == 1
    assert updated.json()["providers"][0]["id"] == "local"

    reread = client.get("/v1/settings").json()["preferences"]
    assert reread["locale"] == "ar"

    assert client.patch("/v1/settings", json={"locale": "fr"}).status_code == 422
