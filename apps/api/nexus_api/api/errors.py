"""Error envelope and exception handlers."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from ..kernel.errors import NexusError, message_for
from ..kernel.models import ErrorBody

logger = logging.getLogger("nexus.api")


def locale_from_header(value: str | None) -> str:
    if not value:
        return "en"
    return "ar" if value.strip().lower().startswith("ar") else "en"


def _request_id() -> str:
    return f"req_{uuid.uuid4().hex[:12]}"


def error_envelope(exc: NexusError, locale: str, request_id: str | None = None) -> dict[str, Any]:
    body = ErrorBody(
        code=exc.code,
        message=message_for(exc.code, locale),
        detail=exc.detail or None,
        retryable=exc.retryable,
        action=exc.action,
        request_id=request_id or _request_id(),
    )
    return {"error": body.model_dump(by_alias=True, exclude_none=True)}


async def nexus_error_handler(request: Request, exc: NexusError) -> JSONResponse:
    locale = locale_from_header(request.headers.get("accept-language"))
    payload = error_envelope(exc, locale)
    return JSONResponse(status_code=exc.http_status, content=payload)


async def validation_error_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    locale = locale_from_header(request.headers.get("accept-language"))
    detail = "; ".join(
        f"{'.'.join(str(part) for part in error['loc'])}: {error['msg']}"
        for error in exc.errors()
    )
    payload = error_envelope(
        NexusError(code="invalid_input", detail=detail, locale=locale), locale
    )
    return JSONResponse(status_code=422, content=payload)


async def unexpected_error_handler(request: Request, exc: Exception) -> JSONResponse:
    locale = locale_from_header(request.headers.get("accept-language"))
    logger.exception("unhandled error on %s %s", request.method, request.url.path)
    payload = error_envelope(NexusError(code="internal_error", locale=locale), locale)
    return JSONResponse(status_code=500, content=payload)
