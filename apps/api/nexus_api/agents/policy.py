from __future__ import annotations

from typing import Any


class AgentPolicyEngine:
    def __init__(self, registry) -> None:
        self._registry = registry

    def allowed(self, agent_id: str, tool: str) -> bool:
        a = self._registry.get(agent_id)
        if a is None:
            return False
        return tool in (a.allowed_tools or [])

    def check_input(self, payload: Any) -> bool:
        return isinstance(payload, dict)

    def check_output(self, payload: Any) -> bool:
        return payload is not None