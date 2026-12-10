from __future__ import annotations

from typing import Any

from .base import EngineResult
from ..visualization.service import VisualizationService


class VisualEngine:
    id = "visual"

    def __init__(self, service: VisualizationService | None = None) -> None:
        self._service = service

    def run(self, capability: str, payload: dict[str, Any]) -> EngineResult:
        if self._service is None:
            return EngineResult(False, error="visualization service unavailable")
        try:
            locale = str(payload.get("locale", "en"))
            if capability == "concept_map_generation":
                doc_id = str(payload.get("document_id", ""))
                out = self._service.from_document(doc_id, "concept_map", locale)
                return EngineResult(True, out)
            if capability == "knowledge_graph_generation":
                doc_id = str(payload.get("document_id", ""))
                out = self._service.from_document(doc_id, "knowledge_graph", locale)
                return EngineResult(True, out)
            if capability == "flowchart_generation":
                doc_id = str(payload.get("document_id", ""))
                out = self._service.from_document(doc_id, "flowchart", locale)
                return EngineResult(True, out)
            if capability == "diagram_generation":
                doc_id = str(payload.get("document_id", ""))
                out = self._service.from_document(doc_id, "diagram", locale)
                return EngineResult(True, out)
            if capability == "mathematical_visualization":
                expr = str(payload.get("expression", "x"))
                out = self._service.math_plot(expr, float(payload.get("x_min", -5)), float(payload.get("x_max", 5)), int(payload.get("points", 100)))
                return EngineResult(True, out)
            if capability == "engineering_visualization":
                v = float(payload.get("voltage", 12))
                r = float(payload.get("resistance", 4))
                out = self._service.engineering_circuit(v, r)
                return EngineResult(True, out)
            if capability == "scientific_visualization":
                return EngineResult(True, {"type": "scientific", "note": "conceptual model"})
            if capability == "three_dimensional_scene_generation":
                out = self._service.scene3d(payload.get("params", {}))
                return EngineResult(True, out)
            if capability == "visualization_export":
                vid = str(payload.get("visualization_id", ""))
                fmt = str(payload.get("format", "json"))
                if fmt == "svg":
                    return EngineResult(True, {"svg": self._service.export_svg(vid)})
                return EngineResult(True, {"data": self._service.export_json(vid)})
            return EngineResult(False, error=f"unknown capability: {capability}")
        except Exception as exc:
            return EngineResult(False, error=str(exc))