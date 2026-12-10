"""Project endpoints."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Request

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel, Project
from ..deps import ContainerDep
from ..errors import locale_from_header

router = APIRouter(prefix="/projects", tags=["projects"])


class CreateProjectRequest(CamelModel):
    name: str
    description: str | None = None
    objective: str | None = None


class UpdateProjectRequest(CamelModel):
    status: Literal["active", "archived"]


def _locale(request: Request) -> str:
    return locale_from_header(request.headers.get("accept-language"))


@router.get("", response_model=list[Project])
def list_projects(container: ContainerDep) -> list[Project]:
    return container.repository.list_projects()


@router.post("", response_model=Project, status_code=201)
def create_project(
    payload: CreateProjectRequest, request: Request, container: ContainerDep
) -> Project:
    name = payload.name.strip()
    if not name:
        raise NexusError("invalid_input", detail="name is empty", locale=_locale(request))
    if len(name) > 200:
        raise NexusError("invalid_input", detail="name exceeds 200 characters", locale=_locale(request))
    if payload.objective and len(payload.objective) > 4000:
        raise NexusError(
            "invalid_input", detail="objective exceeds 4000 characters", locale=_locale(request)
        )
    return container.repository.create_project(name, payload.description, payload.objective)


@router.get("/{project_id}", response_model=Project)
def get_project(project_id: str, request: Request, container: ContainerDep) -> Project:
    project = container.repository.get_project(project_id)
    if project is None:
        raise NexusError(
            "not_found", detail=f"project={project_id}", locale=_locale(request)
        )
    return project


@router.patch("/{project_id}", response_model=Project)
def update_project(
    project_id: str,
    payload: UpdateProjectRequest,
    request: Request,
    container: ContainerDep,
) -> Project:
    project = container.repository.set_project_status(project_id, payload.status)
    if project is None:
        raise NexusError(
            "not_found", detail=f"project={project_id}", locale=_locale(request)
        )
    return project
