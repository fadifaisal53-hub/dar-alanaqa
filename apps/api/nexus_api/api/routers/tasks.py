"""Task endpoints."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Request

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel, Task
from ..deps import ContainerDep
from ..errors import locale_from_header

router = APIRouter(tags=["tasks"])


class CreateTaskRequest(CamelModel):
    title: str


class UpdateTaskRequest(CamelModel):
    status: Literal["todo", "in_progress", "blocked", "done"]


def _locale(request: Request) -> str:
    return locale_from_header(request.headers.get("accept-language"))


@router.get("/tasks", response_model=list[Task])
def list_all_tasks(container: ContainerDep) -> list[Task]:
    """One request for the whole task list (replaces per-project fan-out)."""
    return container.repository.list_all_tasks()


@router.get("/projects/{project_id}/tasks", response_model=list[Task])
def list_tasks(project_id: str, request: Request, container: ContainerDep) -> list[Task]:
    if container.repository.get_project(project_id) is None:
        raise NexusError(
            "not_found", detail=f"project={project_id}", locale=_locale(request)
        )
    return container.repository.list_tasks(project_id)


@router.post("/projects/{project_id}/tasks", response_model=Task, status_code=201)
def create_task(
    project_id: str,
    payload: CreateTaskRequest,
    request: Request,
    container: ContainerDep,
) -> Task:
    title = payload.title.strip()
    if not title:
        raise NexusError("invalid_input", detail="title is empty", locale=_locale(request))
    if len(title) > 300:
        raise NexusError(
            "invalid_input", detail="title exceeds 300 characters", locale=_locale(request)
        )
    task = container.repository.create_task(project_id, title)
    if task is None:
        raise NexusError(
            "not_found", detail=f"project={project_id}", locale=_locale(request)
        )
    return task


@router.patch("/tasks/{task_id}", response_model=Task)
def update_task(
    task_id: str,
    payload: UpdateTaskRequest,
    request: Request,
    container: ContainerDep,
) -> Task:
    task = container.repository.set_task_status(task_id, payload.status)
    if task is None:
        raise NexusError("not_found", detail=f"task={task_id}", locale=_locale(request))
    return task


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: str, request: Request, container: ContainerDep) -> None:
    if not container.repository.delete_task(task_id):
        raise NexusError("not_found", detail=f"task={task_id}", locale=_locale(request))
