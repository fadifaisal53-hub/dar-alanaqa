from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol


@dataclass
class EngineResult:
    ok: bool
    data: dict[str, Any] | None = None
    error: str | None = None


class Engine(Protocol):
    id: str

    def run(self, capability: str, payload: dict[str, Any]) -> EngineResult:
        ...
