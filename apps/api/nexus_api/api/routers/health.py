"""Liveness and registry summary."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter

from ... import MILESTONE, __version__
from ...kernel.models import CamelModel
from ...knowledge.pdf_pool import enforcement_status
from ...storage.repository import now_iso
from ..deps import ContainerDep

router = APIRouter(tags=["health"])


class HealthResponse(CamelModel):
    status: Literal["ok"] = "ok"
    version: str
    milestone: str
    time: str
    engines: dict[str, int]
    routable: bool
    executable: bool
    pdf: dict[str, str] = {}
    secrets: dict[str, str] = {}


@router.get("/health", response_model=HealthResponse)
def health(container: ContainerDep) -> HealthResponse:
    return HealthResponse(
        version=__version__,
        milestone=MILESTONE,
        time=now_iso(),
        engines=dict(container.registry.status_counts()),
        routable=container.registry.routable(),
        executable=container.registry.executable(),
        pdf=enforcement_status(),
        secrets={
            "backend": container.secret_backend.name,
            "detail": container.secret_backend.detail,
        },
    )
