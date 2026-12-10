"""Pipeline constants shared by run creation and the runner."""

from __future__ import annotations

from ..kernel.models import StageId, StageState

STAGES: tuple[StageId, ...] = (
    "interpret",
    "classify",
    "decompose",
    "select",
    "validate",
    "execute",
    "verify",
    "present",
)

TERMINAL_RUN_STATUSES = frozenset({"succeeded", "partial", "failed", "cancelled"})

RETRYABLE_CODES = frozenset(
    {"provider_unreachable", "provider_rate_limited", "storage_error", "internal_error"}
)


def initial_stages() -> list[StageState]:
    return [StageState(stage=stage, status="pending") for stage in STAGES]
