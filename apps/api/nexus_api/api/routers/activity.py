"""Activity feed recorded from real mutations only."""

from __future__ import annotations

from fastapi import APIRouter, Query

from ...kernel.models import ActivityEvent
from ..deps import ContainerDep

router = APIRouter(tags=["activity"])


@router.get("/activity", response_model=list[ActivityEvent])
def activity(
    container: ContainerDep, limit: int = Query(default=50, ge=1, le=200)
) -> list[ActivityEvent]:
    return container.repository.list_activity(limit)
