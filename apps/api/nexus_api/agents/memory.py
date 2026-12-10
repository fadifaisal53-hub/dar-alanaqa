from __future__ import annotations

from typing import Any


class AgentMemory:
    def __init__(self, max_items: int = 50) -> None:
        self.max_items = max_items
        self._store: dict[str, list[dict[str, Any]]] = {}

    def add(self, scope: str, item: dict[str, Any]) -> None:
        self._store.setdefault(scope, [])
        if len(self._store[scope]) >= self.max_items:
            self._store[scope].pop(0)
        self._store[scope].append(item)

    def get(self, scope: str) -> list[dict[str, Any]]:
        return list(self._store.get(scope, []))

    def clear(self, scope: str) -> None:
        self._store.pop(scope, None)