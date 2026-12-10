"""Verification scaffolding.

Nothing in this milestone produces output, so every check is reported as
`skipped` with the reason. A skipped check is never rendered as a pass.
"""

from __future__ import annotations

from ..kernel.models import CheckResult, VerificationReport

CHECK_KINDS = ("schema", "citation", "numeric", "source_coverage")


def skipped_report() -> VerificationReport:
    return VerificationReport(
        status="skipped",
        checks=[
            CheckResult(
                id=f"{kind}_not_run",
                kind=kind,  # type: ignore[arg-type]
                label=kind,
                status="skipped",
                detail="no_output",
            )
            for kind in CHECK_KINDS
        ],
        not_verified=list(CHECK_KINDS),
    )
