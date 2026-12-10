"""Loads the registry generated from packages/contracts (the single source of truth)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Iterator

from .models import CapabilityManifest, CapabilityStatus, EngineManifest

REGISTRY_PATH = Path(__file__).with_name("registry.json")


def load_registry(path: Path = REGISTRY_PATH) -> list[EngineManifest]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [EngineManifest.model_validate(item) for item in raw]


class Registry:
    def __init__(self, engines: list[EngineManifest]) -> None:
        self.engines = engines
        self._engines = {engine.id: engine for engine in engines}
        self._capabilities = {
            capability.id: (engine, capability)
            for engine in engines
            for capability in engine.capabilities
        }

    def engine(self, engine_id: str) -> EngineManifest | None:
        return self._engines.get(engine_id)

    def capability(self, capability_id: str) -> tuple[EngineManifest, CapabilityManifest] | None:
        return self._capabilities.get(capability_id)

    def status_counts(self) -> dict[CapabilityStatus, int]:
        counts: dict[CapabilityStatus, int] = {
            "AVAILABLE": 0,
            "PROTOTYPE": 0,
            "PLANNED": 0,
            "REQUIRES_PROVIDER": 0,
            "UNAVAILABLE": 0,
        }
        for engine in self.engines:
            counts[engine.status] += 1
        return counts

    def routable(self) -> bool:
        brain = self.engine("brain")
        return brain is not None and brain.status in ("AVAILABLE", "PROTOTYPE")

    def executable(self) -> bool:
        return any(engine.status in ("AVAILABLE", "REQUIRES_PROVIDER") for engine in self.engines)

    def __iter__(self) -> Iterator[EngineManifest]:
        return iter(self.engines)
