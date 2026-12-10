"""Run lifecycle: create, poll, stream, cancel."""

from __future__ import annotations

import asyncio
import time
from typing import AsyncIterator

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import StreamingResponse

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel, Locale, Run, RunStatus, StageState
from ...orchestration.pipeline import STAGES, TERMINAL_RUN_STATUSES
from ...storage.repository import new_id, now_iso
from ..deps import ContainerDep
from ..errors import locale_from_header

router = APIRouter(prefix="/runs", tags=["runs"])


class CreateRunRequest(CamelModel):
    text: str
    locale: Locale = "en"
    include_memory: bool = False
    project_id: str | None = None


class RunAccepted(CamelModel):
    run_id: str
    status: RunStatus


def _locale(request: Request) -> str:
    return locale_from_header(request.headers.get("accept-language"))


def _load_run(container: ContainerDep, run_id: str, locale: str) -> Run:
    run = container.repository.get_run(run_id)
    if run is None:
        raise NexusError("not_found", detail=f"run={run_id}", locale=locale)
    return run


@router.post("", response_model=RunAccepted, status_code=202)
def create_run(
    payload: CreateRunRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    container: ContainerDep,
) -> RunAccepted:
    locale = _locale(request)
    text = payload.text.strip()
    if not text:
        raise NexusError("invalid_input", detail="text is empty", locale=locale)
    if len(text) > container.settings.max_input_chars:
        raise NexusError(
            "invalid_input",
            detail=f"text exceeds {container.settings.max_input_chars} characters",
            locale=locale,
        )
    if payload.project_id and container.repository.get_project(payload.project_id) is None:
        raise NexusError(
            "not_found", detail=f"project={payload.project_id}", locale=locale
        )

    at = now_iso()
    run = Run(
        id=new_id("run"),
        project_id=payload.project_id,
        input={
            "text": text,
            "locale": payload.locale,
            "include_memory": payload.include_memory,
        },
        status="queued",
        stages=[StageState(stage=stage, status="pending") for stage in STAGES],
        artifact_ids=[],
        created_at=at,
        updated_at=at,
    )
    container.repository.create_run(run)
    container.repository.append_event(run, "run.created")
    background_tasks.add_task(container.runner.execute, run.id)
    return RunAccepted(run_id=run.id, status=run.status)


@router.get("/{run_id}", response_model=Run, response_model_exclude_none=True)
def get_run(run_id: str, request: Request, container: ContainerDep) -> Run:
    return _load_run(container, run_id, _locale(request))


@router.post("/{run_id}/cancel", response_model=Run, response_model_exclude_none=True)
def cancel_run(run_id: str, request: Request, container: ContainerDep) -> Run:
    locale = _locale(request)
    run = _load_run(container, run_id, locale)
    if run.status in TERMINAL_RUN_STATUSES:
        raise NexusError(
            "invalid_input",
            detail=f"run={run_id} already reached {run.status}",
            locale=locale,
            status_code=409,
        )
    run.status = "cancelled"
    run.updated_at = now_iso()
    container.repository.save_run(run)
    container.repository.append_event(run, "run.completed")
    return run


@router.get("/{run_id}/events")
async def run_events(
    run_id: str, request: Request, container: ContainerDep
) -> StreamingResponse:
    _load_run(container, run_id, _locale(request))

    raw_cursor = request.headers.get("last-event-id", "0")
    try:
        cursor = max(0, int(raw_cursor))
    except ValueError:
        cursor = 0

    repository = container.repository

    async def event_stream() -> AsyncIterator[str]:
        nonlocal cursor
        sent_terminal = False
        started = time.monotonic()
        ticks = 0
        while True:
            events = repository.list_events(run_id, cursor)
            for event in events:
                cursor = event.seq
                if event.type in ("run.error", "run.completed"):
                    sent_terminal = True
                yield (
                    f"id: {event.seq}\nevent: {event.type}\n"
                    f"data: {event.model_dump_json(by_alias=True, exclude_none=True)}\n\n"
                )

            current = repository.get_run(run_id)
            if current is None:
                break
            if current.status in TERMINAL_RUN_STATUSES and (
                sent_terminal or time.monotonic() - started > 30
            ):
                break
            if await request.is_disconnected():
                break

            ticks += 1
            if ticks % 150 == 0:
                yield ": ping\n\n"
            await asyncio.sleep(0.1)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )
