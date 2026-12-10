from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from typing import Any

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel
from ..deps import ContainerDep
from ..errors import locale_from_header
from ..auth_deps import get_current_user

router = APIRouter(prefix="/visualizations", tags=["visualization"])


def _locale(request: Request) -> str:
    return locale_from_header(request.headers.get("accept-language"))


class CreateVizRequest(CamelModel):
    title: str
    viz_type: str
    document_id: str | None = None
    pages: list[int] | None = None
    data: dict[str, Any]


class UpdateVizRequest(CamelModel):
    title: str | None = None
    data: dict[str, Any] | None = None


class FromDocRequest(CamelModel):
    document_id: str
    viz_type: str = "concept_map"


class MathPlotRequest(CamelModel):
    expression: str
    x_min: float = -5
    x_max: float = 5
    points: int = 100


class MultiPlotRequest(CamelModel):
    expressions: list[str]
    x_min: float = -5
    x_max: float = 5
    points: int = 100


class CircuitRequest(CamelModel):
    voltage: float
    resistance: float


class SeriesRequest(CamelModel):
    voltage: float
    resistances: list[float]


class ParallelRequest(CamelModel):
    voltage: float
    resistances: list[float]


@router.get("")
def list_viz(container: ContainerDep, user=Depends(get_current_user)):
    return container.visualization_service.list(owner_id=user["id"] if user else None)


@router.post("", status_code=201)
def create_viz(payload: CreateVizRequest, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    if payload.document_id:
        container.knowledge.require_document(payload.document_id, locale)
    return {"id": container.visualization_service.create(title=payload.title, viz_type=payload.viz_type, document_id=payload.document_id, pages=payload.pages, data=payload.data, owner_id=user["id"] if user else None)}


@router.get("/{viz_id}")
def get_viz(viz_id: str, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    v = container.visualization_service.get(viz_id, owner_id=owner_id)
    if v is None:
        raise NexusError("not_found", detail=f"visualization={viz_id}")
    return v


@router.patch("/{viz_id}")
def update_viz(viz_id: str, payload: UpdateVizRequest, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    ok = container.visualization_service.update(viz_id, title=payload.title, data=payload.data, owner_id=owner_id)
    if not ok:
        raise NexusError("not_found", detail=f"visualization={viz_id}")
    return {"updated": True}


@router.delete("/{viz_id}", status_code=204)
def delete_viz(viz_id: str, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    if not container.visualization_service.delete(viz_id, owner_id=owner_id):
        raise NexusError("not_found", detail=f"visualization={viz_id}")


@router.post("/from-document")
def from_document(payload: FromDocRequest, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    owner_id = user["id"] if user else None
    container.knowledge.require_document(payload.document_id, locale, owner_id=owner_id)
    return container.visualization_service.from_document(payload.document_id, payload.viz_type, locale, owner_id=owner_id)


@router.post("/math-plot")
def math_plot(payload: MathPlotRequest, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    return container.visualization_service.math_plot(payload.expression, payload.x_min, payload.x_max, payload.points, owner_id=owner_id)


@router.post("/math-plot-multi")
def math_plot_multi(payload: MultiPlotRequest, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    return container.visualization_service.math_plot_multi(payload.expressions, payload.x_min, payload.x_max, payload.points, owner_id=owner_id)


@router.post("/circuit")
def circuit(payload: CircuitRequest, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    return container.visualization_service.engineering_circuit(payload.voltage, payload.resistance, owner_id=owner_id)


@router.post("/series")
def series(payload: SeriesRequest, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    return container.visualization_service.series_circuit(payload.voltage, payload.resistances, owner_id=owner_id)


@router.post("/parallel")
def parallel(payload: ParallelRequest, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    return container.visualization_service.parallel_circuit(payload.voltage, payload.resistances, owner_id=owner_id)


@router.post("/scene3d")
def scene3d(payload: dict[str, Any], container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    return container.visualization_service.scene3d(payload, owner_id=owner_id)


@router.get("/{viz_id}/export/json")
def export_json(viz_id: str, container: ContainerDep, user=Depends(get_current_user)):
    owner_id = user["id"] if user else None
    return container.visualization_service.export_json(viz_id, owner_id=owner_id)


@router.get("/{viz_id}/export/svg")
def export_svg(viz_id: str, container: ContainerDep, user=Depends(get_current_user)):
    from fastapi.responses import Response
    owner_id = user["id"] if user else None
    svg = container.visualization_service.export_svg(viz_id, owner_id=owner_id)
    return Response(content=svg, media_type="image/svg+xml")