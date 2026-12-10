"""Local data reset. Requires explicit confirmation in the body."""

from __future__ import annotations

from fastapi import APIRouter, Request

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel
from ...providers.client import ProviderClient
from ...providers.config import config_from_env
from ..deps import ContainerDep
from ..errors import locale_from_header

router = APIRouter(tags=["data"])


class ResetRequest(CamelModel):
    confirm: bool = False


@router.delete("/data", status_code=204)
def reset_data(payload: ResetRequest, request: Request, container: ContainerDep) -> None:
    if not payload.confirm:
        raise NexusError(
            "invalid_input",
            detail="confirm must be true",
            locale=locale_from_header(request.headers.get("accept-language")),
        )
    # Remove key material from the secure store first; then clear the tables.
    container.credentials.clear_all()
    container.repository.reset()
    container.repository.cleanup_secret_remnants()
    container.provider = ProviderClient(config_from_env())
    container.knowledge._provider = container.provider
