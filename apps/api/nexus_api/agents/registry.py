from __future__ import annotations

from .contracts import AgentDefinition


class AgentRegistry:
    def __init__(self) -> None:
        self._agents: dict[str, AgentDefinition] = {}
        self._register_defaults()

    def _register_defaults(self) -> None:
        defs = [
            AgentDefinition(
                id="research",
                name="Research Agent",
                description="Gathers and organizes information with source references.",
                role="researcher",
                capabilities=["research_question", "source_collection", "claim_check"],
                allowed_tools=["knowledge_retrieval"],
                timeout_seconds=180,
            ),
            AgentDefinition(
                id="academic",
                name="Academic Agent",
                description="Analyzes educational documents and generates study materials.",
                role="academic",
                capabilities=["document_analysis", "summarization", "concept_extraction", "flashcard_generation", "question_generation"],
                allowed_tools=["document_intelligence", "study_service", "knowledge_retrieval"],
                timeout_seconds=180,
            ),
            AgentDefinition(
                id="mathematics",
                name="Mathematics Agent",
                description="Solves mathematical problems using deterministic evaluation.",
                role="mathematician",
                capabilities=["math_solve", "math_visualization"],
                allowed_tools=["math_engine", "visualization_service"],
                timeout_seconds=120,
            ),
            AgentDefinition(
                id="engineering",
                name="Engineering Agent",
                description="Solves supported engineering problems with deterministic calculations.",
                role="engineer",
                capabilities=["engineering_solve", "circuit_analysis", "engineering_visualization"],
                allowed_tools=["engineering_engine", "visualization_service"],
                timeout_seconds=120,
            ),
            AgentDefinition(
                id="visualization",
                name="Visualization Agent",
                description="Generates validated visualization data and diagrams.",
                role="visualizer",
                capabilities=["concept_map", "knowledge_graph", "math_plot", "circuit_diagram"],
                allowed_tools=["visualization_service"],
                timeout_seconds=120,
            ),
            AgentDefinition(
                id="verification",
                name="Verification Agent",
                description="Verifies calculations, citations, and consistency.",
                role="verifier",
                capabilities=["verify_math", "verify_engineering", "verify_citations", "verify_visualization"],
                allowed_tools=["math_engine", "engineering_engine", "knowledge_retrieval"],
                timeout_seconds=120,
            ),
            AgentDefinition(
                id="orchestrator",
                name="Orchestrator Agent",
                description="Decomposes tasks and coordinates other agents.",
                role="orchestrator",
                capabilities=["plan", "coordinate", "aggregate"],
                allowed_tools=["agent_registry"],
                timeout_seconds=300,
            ),
        ]
        for d in defs:
            self._agents[d.id] = d

    def list(self) -> list[AgentDefinition]:
        return list(self._agents.values())

    def get(self, agent_id: str) -> AgentDefinition | None:
        return self._agents.get(agent_id)

    def health(self, agent_id: str, provider_ok: bool) -> dict[str, str]:
        a = self._agents.get(agent_id)
        if a is None:
            return {"status": "unknown"}
        return {"status": a.status, "provider": "ok" if provider_ok else "unavailable"}