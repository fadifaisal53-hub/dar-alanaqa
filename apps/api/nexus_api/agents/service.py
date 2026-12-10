from __future__ import annotations

from typing import Any

from .registry import AgentRegistry
from .coordinator import AgentCoordinator


class AgentService:
    def __init__(self, repository: Any, services: dict[str, Any]) -> None:
        self.repository = repository
        self.registry = AgentRegistry()
        self.coordinator = AgentCoordinator(repository, services, self.registry)

    def list_agents(self) -> list[Any]:
        return self.registry.list()

    def agent_health(self, agent_id: str, provider_ok: bool) -> dict[str, str]:
        return self.registry.health(agent_id, provider_ok)

    def start_run(self, goal: str, payload: dict[str, Any], owner_id: str | None = None) -> str:
        return self.coordinator.run(goal, payload, owner_id=owner_id)

    def get_run(self, run_id: str, owner_id: str | None = None) -> Any:
        run = self.repository.get_agent_run(run_id, owner_id=owner_id)
        if run is None:
            return None
        run["tasks"] = self.repository.list_agent_tasks(run_id)
        run["messages"] = self.repository.list_agent_messages(run_id)
        run["verifications"] = self.repository.list_agent_verifications(run_id)
        return run