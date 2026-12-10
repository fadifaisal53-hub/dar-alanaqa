from __future__ import annotations

from typing import Any


class TaskPlanner:
    def plan(self, goal: str, payload: dict[str, Any]) -> list[dict[str, Any]]:
        # explicit tasks
        if isinstance(payload.get("tasks"), list):
            out = []
            for t in payload["tasks"]:
                out.append({
                    "agent_id": t["agent_id"],
                    "capability": t["capability"],
                    "depends_on": t.get("depends_on", []),
                    "input": t.get("input", {}),
                })
            return out

        tasks: list[dict[str, Any]] = []
        locale = payload.get("locale", "en")
        doc_id = payload.get("document_id")
        has_math = "expression" in payload
        has_eng = "voltage" in payload and "resistance" in payload

        if doc_id:
            tasks.append({"agent_id": "academic", "capability": "document_analysis", "depends_on": [], "input": {"document_id": doc_id, "locale": locale}})
            tasks.append({"agent_id": "academic", "capability": "concept_extraction", "depends_on": [0], "input": {"document_id": doc_id, "locale": locale}})
        if has_math:
            idx = len(tasks)
            tasks.append({"agent_id": "mathematics", "capability": "math_solve", "depends_on": [], "input": {"expression": payload["expression"], "x": payload.get("x", 1.0)}})
            tasks.append({"agent_id": "visualization", "capability": "math_plot", "depends_on": [idx], "input": {"expression": payload["expression"]}})
        if has_eng:
            idx = len(tasks)
            tasks.append({"agent_id": "engineering", "capability": "circuit_analysis", "depends_on": [], "input": {"voltage": payload["voltage"], "resistance": payload["resistance"]}})
            tasks.append({"agent_id": "visualization", "capability": "circuit_diagram", "depends_on": [idx], "input": {"voltage": payload["voltage"], "resistance": payload["resistance"]}})
        if doc_id:
            vidx = len(tasks)
            tasks.append({"agent_id": "visualization", "capability": "concept_map", "depends_on": [0], "input": {"document_id": doc_id, "locale": locale}})

        # verification task depends on all previous
        if tasks:
            tasks.append({"agent_id": "verification", "capability": "verify_visualization", "depends_on": list(range(len(tasks))), "input": {"data": {}}})

        if not tasks:
            tasks.append({"agent_id": "research", "capability": "research_question", "depends_on": [], "input": payload})

        return tasks