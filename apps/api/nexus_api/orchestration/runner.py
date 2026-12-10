"""Runs the pipeline stages, writes the event log and stops at the first blocker.

The runner never invents output: with no implemented capability, the terminal
state is `failed` with the blocker's error code and a skipped verification report.
"""

from __future__ import annotations

import asyncio
import logging
import time

from ..kernel.errors import message_for
from ..kernel.models import ErrorBody, Run, StageId, StageStatus
from ..storage.repository import Repository, now_iso
from .pipeline import RETRYABLE_CODES, TERMINAL_RUN_STATUSES
from .planner import Planner
from .verifier import skipped_report

logger = logging.getLogger("nexus.runner")


class Runner:
    def __init__(
        self,
        repository: Repository,
        planner: Planner,
        *,
        max_steps: int = 8,
        budget_seconds: float = 120.0,
    ) -> None:
        self._repo = repository
        self._planner = planner
        self._max_steps = max_steps
        self._budget_seconds = budget_seconds

    async def execute(self, run_id: str) -> None:
        """Run the pipeline. A fatal error always leaves a terminal run."""
        try:
            await self._execute(run_id)
        except asyncio.CancelledError:
            self._fail_unfinished(run_id, "the run was interrupted by shutdown")
            raise
        except Exception:
            logger.exception("run %s failed unexpectedly", run_id)
            self._fail_unfinished(run_id, "the run failed unexpectedly")

    def _fail_unfinished(self, run_id: str, detail: str) -> None:
        try:
            run = self._repo.get_run(run_id)
            if run is None or run.status in TERMINAL_RUN_STATUSES:
                return
            self._finish_failed(run, "internal_error", detail)
        except Exception:  # pragma: no cover - last-resort safety
            logger.exception("run %s could not be marked failed", run_id)

    async def _execute(self, run_id: str) -> None:
        run = self._repo.get_run(run_id)
        if run is None or run.status in TERMINAL_RUN_STATUSES:
            return

        started = time.monotonic()
        run.status = "planning"
        self._save(run)

        self._mark(run, "interpret", "running")
        await asyncio.sleep(0)
        self._mark(run, "interpret", "succeeded")

        self._mark(run, "classify", "running")
        classification = self._planner.classify(run.input.text)
        run.intent = classification.intent
        self._mark(run, "classify", "succeeded")

        self._mark(run, "decompose", "running")
        plan = self._planner.build_plan(classification)
        run.plan = plan
        self._mark(run, "decompose", "succeeded")

        self._mark(run, "select", "succeeded")
        self._mark(run, "validate", "succeeded")
        self._save(run)
        self._repo.append_event(run, "run.plan")
        await asyncio.sleep(0)

        if self._is_cancelled(run):
            self._finish_cancelled(run)
            return

        self._mark(run, "execute", "running")
        run.status = "running"
        self._save(run)
        await asyncio.sleep(0)

        elapsed = time.monotonic() - started
        if len(plan.steps) > self._max_steps:
            self._finish_failed(
                run,
                "budget_exceeded",
                detail=f"plan has {len(plan.steps)} steps; budget is {self._max_steps}",
            )
            return
        if elapsed > self._budget_seconds:
            self._finish_failed(
                run,
                "budget_exceeded",
                detail=f"elapsed {elapsed:.2f}s exceeds budget {self._budget_seconds}s",
            )
            return

        if plan.blockers:
            first = plan.blockers[0]
            step = next((item for item in plan.steps if item.capability_id == first.capability_id), None)
            needs = ", ".join(step.requires) if step and step.requires else "no declared port"
            self._finish_failed(
                run,
                first.reason,
                detail=(
                    f"capability={first.capability_id} is not executable in this milestone; "
                    f"it requires {needs}"
                ),
            )
            return

        # Every plan template in M2 is blocked above. If one ever becomes
        # executable, there is still no engine handler to call.
        self._finish_failed(
            run,
            "capability_unavailable",
            detail="no engine handler is registered for this capability",
        )

    # ------------------------------------------------------------- helpers --
    def _is_cancelled(self, run: Run) -> bool:
        fresh = self._repo.get_run(run.id)
        return fresh is not None and fresh.status == "cancelled"

    def _save(self, run: Run) -> None:
        run.updated_at = now_iso()
        self._repo.save_run(run)

    def _mark(self, run: Run, stage: StageId, status: StageStatus) -> None:
        for state in run.stages:
            if state.stage == stage:
                state.status = status
                if status in ("succeeded", "failed", "skipped"):
                    state.at = now_iso()
                break
        self._save(run)
        self._repo.append_event(run, "run.stage", stage, status)

    def _mark_remaining_skipped(self, run: Run) -> None:
        for state in run.stages:
            if state.status in ("pending", "running"):
                self._mark(run, state.stage, "skipped")

    def _finish_failed(self, run: Run, code: str, detail: str) -> None:
        run.error = ErrorBody(
            code=code,
            message=message_for(code, run.input.locale),
            detail=detail,
            retryable=code in RETRYABLE_CODES,
        )
        self._mark(run, "execute", "failed")
        run.verification = skipped_report()
        self._mark(run, "verify", "skipped")
        self._mark(run, "present", "skipped")
        run.status = "failed"
        self._save(run)
        self._repo.append_event(run, "run.error")

    def _finish_cancelled(self, run: Run) -> None:
        self._mark_remaining_skipped(run)
        run.status = "cancelled"
        self._save(run)
        self._repo.append_event(run, "run.completed")
