"""Engine registry, served from the same declarations the frontend renders."""

from __future__ import annotations

from fastapi import APIRouter

from ...kernel.models import CamelModel, CapabilityStatus, EngineManifest
from ..deps import ContainerDep

router = APIRouter(prefix="/registry", tags=["registry"])


class CapabilityHealth(CamelModel):
    engine_id: str
    status: CapabilityStatus
    executable: bool


@router.get("/engines", response_model=list[EngineManifest])
def engines(container: ContainerDep) -> list[EngineManifest]:
    return container.registry.engines


@router.get("/health", response_model=list[CapabilityHealth])
def capability_health(container: ContainerDep) -> list[CapabilityHealth]:
    return [
        CapabilityHealth(
            engine_id=engine.id,
            status=engine.status,
            executable=engine.status in ("AVAILABLE", "REQUIRES_PROVIDER"),
        )
        for engine in container.registry
    ]
