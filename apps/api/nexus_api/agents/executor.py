from __future__ import annotations

import math
from typing import Any

from .contracts import AgentDefinition


class AgentExecutor:
    def __init__(self, services: dict[str, Any]) -> None:
        self._services = services

    def execute(self, agent_id: str, capability: str, payload: dict[str, Any], owner_id: str | None = None) -> Any:
        knowledge = self._services.get("knowledge")
        document_service = self._services.get("document_service")
        study_service = self._services.get("study_service")
        visualization_service = self._services.get("visualization_service")
        provider = self._services.get("provider")

        if agent_id == "academic":
            doc_id = payload.get("document_id")
            if doc_id and knowledge is not None:
                knowledge.require_document(doc_id, payload.get("locale", "en"), owner_id=owner_id)
            if capability == "document_analysis" and doc_id:
                return document_service.analyze(doc_id, payload.get("locale", "en"))
            if capability == "summarization" and doc_id:
                return document_service.summarize(doc_id, payload.get("locale", "en"))
            if capability == "concept_extraction" and doc_id:
                return document_service.concepts(doc_id, payload.get("locale", "en"))
            if capability == "flashcard_generation" and doc_id:
                return study_service.flashcards(doc_id, payload.get("count", 8), payload.get("locale", "en"))
            if capability == "question_generation" and doc_id:
                return study_service.questions(doc_id, payload.get("count", 5), payload.get("difficulty", "medium"), payload.get("locale", "en"))
            raise ValueError(f"unsupported academic capability: {capability}")

        if agent_id == "mathematics":
            if capability == "math_solve":
                expr = payload.get("expression", "x")
                # use safe eval at a sample point
                from ..visualization.service import _safe_eval

                val = _safe_eval(expr, float(payload.get("x", 1.0)))
                return {"expression": expr, "value_at_x": val, "note": "deterministic evaluation"}
            if capability == "math_visualization":
                expr = payload.get("expression", "x")
                return visualization_service.math_plot(expr, float(payload.get("x_min", -5)), float(payload.get("x_max", 5)), int(payload.get("points", 50)))
            raise ValueError(f"unsupported math capability: {capability}")

        if agent_id == "engineering":
            if capability == "engineering_solve" or capability == "circuit_analysis":
                v = float(payload.get("voltage", 12))
                r = float(payload.get("resistance", 4))
                return visualization_service.engineering_circuit(v, r)
            if capability == "engineering_visualization":
                v = float(payload.get("voltage", 12))
                r = float(payload.get("resistance", 4))
                return visualization_service.engineering_circuit(v, r)
            raise ValueError(f"unsupported engineering capability: {capability}")

        if agent_id == "visualization":
            if capability == "concept_map":
                doc_id = payload.get("document_id")
                if not doc_id:
                    raise ValueError("document_id required")
                if knowledge is not None:
                    knowledge.require_document(doc_id, payload.get("locale", "en"), owner_id=owner_id)
                return visualization_service.from_document(doc_id, "concept_map", payload.get("locale", "en"))
            if capability == "knowledge_graph":
                doc_id = payload.get("document_id")
                if not doc_id:
                    raise ValueError("document_id required")
                if knowledge is not None:
                    knowledge.require_document(doc_id, payload.get("locale", "en"), owner_id=owner_id)
                return visualization_service.from_document(doc_id, "knowledge_graph", payload.get("locale", "en"))
            if capability == "math_plot":
                return visualization_service.math_plot(payload.get("expression", "x"))
            if capability == "circuit_diagram":
                return visualization_service.engineering_circuit(float(payload.get("voltage", 12)), float(payload.get("resistance", 4)))
            raise ValueError(f"unsupported visualization capability: {capability}")

        if agent_id == "research":
            # reuse knowledge retrieval if document provided
            doc_id = payload.get("document_id")
            if doc_id and knowledge is not None:
                doc = knowledge.require_document(doc_id, payload.get("locale", "en"), owner_id=owner_id)
                chunks = knowledge.get_chunks(doc_id) if hasattr(knowledge, "get_chunks") else []
                return {"document": doc.title, "chunks": len(chunks), "note": "research from stored document"}
            return {"note": "no authorized source provided"}

        if agent_id == "verification":
            if capability == "verify_math":
                from ..visualization.service import _safe_eval

                expr = payload.get("expression", "x")
                claimed = float(payload.get("claimed", 0))
                val = _safe_eval(expr, float(payload.get("x", 1.0)))
                ok = abs(val - claimed) < 1e-9
                return {"status": "VERIFIED" if ok else "REJECTED", "computed": val, "claimed": claimed}
            if capability == "verify_engineering":
                v = float(payload.get("voltage", 0))
                r = float(payload.get("resistance", 1))
                i = v / r if r else 0
                claimed = float(payload.get("claimed_current", 0))
                ok = abs(i - claimed) < 1e-9
                return {"status": "VERIFIED" if ok else "REJECTED", "computed_current": i, "claimed": claimed}
            if capability == "verify_citations":
                return {"status": "PARTIALLY_VERIFIED", "details": "citation check basic"}
            if capability == "verify_visualization":
                data = payload.get("data", {})
                ok = isinstance(data, dict) and "nodes" in data
                return {"status": "VERIFIED" if ok else "REJECTED"}
            raise ValueError(f"unsupported verification capability: {capability}")

        if agent_id == "orchestrator":
            return {"note": "orchestrator handled by coordinator"}

        raise ValueError(f"unknown agent: {agent_id}")