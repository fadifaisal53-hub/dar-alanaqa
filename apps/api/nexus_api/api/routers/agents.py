from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel
from ..deps import ContainerDep
from ..errors import locale_from_header
from ..auth_deps import get_current_user
from fastapi import Depends

router = APIRouter(prefix="/agents", tags=["agents"])


def _locale(request: Request) -> str:
    return locale_from_header(request.headers.get("accept-language"))


class RunRequest(CamelModel):
    goal: str
    document_id: str | None = None
    expression: str | None = None
    x: float | None = None
    voltage: float | None = None
    resistance: float | None = None
    locale: str = "en"
    tasks: list[dict] | None = None


@router.get("")
def list_agents(container: ContainerDep):
    out = []
    for a in container.agent_service.registry.list():
        out.append({
            "id": a.id,
            "name": a.name,
            "description": a.description,
            "role": a.role,
            "capabilities": a.capabilities,
            "allowed_tools": a.allowed_tools,
            "status": a.status,
        })
    return out


@router.get("/{agent_id}")
def agent_detail(agent_id: str, container: ContainerDep):
    a = container.agent_service.registry.get(agent_id)
    if a is None:
        raise NexusError("not_found", detail=f"agent={agent_id}")
    return a.__dict__


@router.get("/{agent_id}/health")
def agent_health(agent_id: str, container: ContainerDep):
    provider_ok = True
    try:
        container.provider  # noqa
    except Exception:
        provider_ok = False
    return container.agent_service.agent_health(agent_id, provider_ok)


@router.post("/runs", status_code=201)
def create_run(payload: RunRequest, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    data = payload.model_dump()
    data["locale"] = locale
    rid = container.agent_service.start_run(payload.goal, data, owner_id=user["id"] if user else None)
    return {"id": rid}


@router.get("/runs")
def list_runs(container: ContainerDep, user=Depends(get_current_user)):
    return container.repository.list_agent_runs(owner_id=user["id"] if user else None)


@router.get("/runs/{run_id}")
def get_run(run_id: str, container: ContainerDep, user=Depends(get_current_user)):
    r = container.agent_service.get_run(run_id, owner_id=user["id"] if user else None)
    if r is None:
        raise NexusError("not_found", detail=f"run={run_id}")
    return r


@router.post("/runs/{run_id}/cancel")
def cancel_run(run_id: str, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    run = container.agent_service.get_run(run_id, owner_id=owner_id)
    if run is None:
        from ...kernel.errors import NexusError
        raise NexusError("not_found", detail=f"run={run_id}")
    container.agent_service.coordinator.cancel(run_id)
    return {"cancelled": True}