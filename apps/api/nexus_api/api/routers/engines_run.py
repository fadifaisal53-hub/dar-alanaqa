from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from ...kernel.errors import NexusError
from ..deps import ContainerDep

router = APIRouter(prefix="/engines", tags=["engines"])


class EngineRunRequest(BaseModel):
    engine: str = Field(..., min_length=1)
    capability: str = Field(..., min_length=1)
    input: dict = Field(default_factory=dict)


@router.post("/run")
def run_engine(request: Request, body: EngineRunRequest, container: ContainerDep):
    result = container.engine_runner.run(body.engine, body.capability, body.input)
    if not result.ok:
        raise NexusError("invalid_input", detail=result.error or "engine failed")
    return {"engine": body.engine, "capability": body.capability, "result": result.data}