from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class AgentDefinition:
    id: str
    name: str
    description: str
    role: str
    capabilities: list[str]
    allowed_tools: list[str]
    provider: str | None = None
    timeout_seconds: int = 120
    max_retries: int = 1
    execution_limit: int = 1
    input_schema: dict[str, Any] = field(default_factory=dict)
    output_schema: dict[str, Any] = field(default_factory=dict)
    status: str = "available"


@dataclass
class AgentTask:
    id: str
    run_id: str
    agent_id: str
    capability: str
    depends_on: list[str]
    input: dict[str, Any]
    status: str = "pending"
    output: Any = None
    error: str | None = None
    verification_status: str | None = None


@dataclass
class AgentRun:
    id: str
    goal: str
    status: str = "running"
    tasks: list[AgentTask] = field(default_factory=list)
    result: Any = None
    error: str | None = None