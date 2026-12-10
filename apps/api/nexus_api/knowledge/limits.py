"""Validated PDF resource limits. Every value has a hard ceiling."""

from __future__ import annotations

import os
from dataclasses import dataclass, asdict


def _bounded_int(name: str, default: int, *, minimum: int, maximum: int) -> int:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer") from exc
    if not minimum <= value <= maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}")
    return value


def _bounded_float(name: str, default: float, *, minimum: float, maximum: float) -> float:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = float(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be a number") from exc
    if not minimum <= value <= maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}")
    return value


@dataclass(frozen=True)
class PdfLimits:
    workers: int = 2
    queue_waiting: int = 8
    memory_mb: int = 512
    timeout_seconds: float = 20.0
    max_pages: int = 500
    max_total_chars: int = 5_000_000
    max_chars_per_page: int = 100_000
    max_chunks: int = 10_000

    @classmethod
    def from_env(cls) -> "PdfLimits":
        return cls(
            workers=_bounded_int("NEXUS_PDF_WORKERS", 2, minimum=1, maximum=8),
            queue_waiting=_bounded_int("NEXUS_PDF_QUEUE", 8, minimum=0, maximum=64),
            memory_mb=_bounded_int("NEXUS_PDF_MEMORY_MB", 512, minimum=64, maximum=8192),
            timeout_seconds=_bounded_float(
                "NEXUS_PDF_TIMEOUT_SECONDS", 20.0, minimum=1.0, maximum=300.0
            ),
            max_pages=_bounded_int("NEXUS_PDF_MAX_PAGES", 500, minimum=1, maximum=10_000),
            max_total_chars=_bounded_int(
                "NEXUS_PDF_MAX_TOTAL_CHARS", 5_000_000, minimum=1_000, maximum=50_000_000
            ),
            max_chars_per_page=_bounded_int(
                "NEXUS_PDF_MAX_CHARS_PER_PAGE", 100_000, minimum=1_000, maximum=5_000_000
            ),
            max_chunks=_bounded_int("NEXUS_PDF_MAX_CHUNKS", 10_000, minimum=1, maximum=200_000),
        )

    def as_dict(self) -> dict[str, int | float]:
        return asdict(self)
