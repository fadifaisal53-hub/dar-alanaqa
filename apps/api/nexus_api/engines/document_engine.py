from __future__ import annotations

from typing import Any

from .base import Engine, EngineResult
from ..document_intelligence.service import DocumentIntelligenceService


class DocumentEngine:
    id = "document"

    def __init__(self, service: DocumentIntelligenceService | None = None) -> None:
        self._service = service

    def run(self, capability: str, payload: dict[str, Any]) -> EngineResult:
        if self._service is None:
            return EngineResult(False, error="document service unavailable")
        try:
            locale = str(payload.get("locale", "en"))
            if capability in ("document_analysis", "document.analyze"):
                doc_id = str(payload.get("document_id", ""))
                return EngineResult(True, self._service.analyze(doc_id, locale))
            if capability in ("document_summary", "document.summary"):
                doc_id = str(payload.get("document_id", ""))
                style = str(payload.get("style", "short"))
                return EngineResult(True, self._service.summarize(doc_id, style, locale))
            if capability in ("concept_extraction", "document.concepts"):
                doc_id = str(payload.get("document_id", ""))
                return EngineResult(True, self._service.concepts(doc_id, locale))
            if capability in ("document_comparison", "document.compare"):
                ids = payload.get("document_ids", [])
                return EngineResult(True, self._service.compare(list(ids), locale))
            if capability in ("document_question_answering", "document.qa"):
                query = str(payload.get("query", ""))
                ids = payload.get("document_ids")
                limit = int(payload.get("limit", 5))
                return EngineResult(True, self._service.qa(query, ids, limit, locale))
            return EngineResult(False, error=f"unknown capability: {capability}")
        except Exception as exc:
            return EngineResult(False, error=str(exc))