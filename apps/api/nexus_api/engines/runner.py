from __future__ import annotations

from typing import Any

from .base import EngineResult
from .math_engine import MathEngine
from .engineering_engine import EngineeringEngine
from .document_engine import DocumentEngine
from .study_engine import StudyEngine
from .visual_engine import VisualEngine


class EngineRunner:
    def __init__(
        self,
        *,
        knowledge: Any = None,
        repository: Any = None,
        provider: Any = None,
        document_service: Any = None,
        study_service: Any = None,
        visualization_service: Any = None,
    ) -> None:
        self._knowledge = knowledge
        self._repository = repository
        self._provider = provider
        # Build services lazily if knowledge available
        doc_service = None
        study_service = None
        if knowledge is not None:
            from ..document_intelligence.service import DocumentIntelligenceService
            from ..study.service import StudyService

            doc_service = DocumentIntelligenceService(knowledge, provider)
            study_service = StudyService(knowledge, repository, provider)
        if visualization_service is None and knowledge is not None:
            from ..visualization.service import VisualizationService

            visualization_service = VisualizationService(knowledge, repository, provider, doc_service if 'doc_service' in locals() else None)
        self._engines = {
            "math": MathEngine(),
            "engineering": EngineeringEngine(),
            "document": DocumentEngine(doc_service if 'doc_service' in locals() else None),
            "study": StudyEngine(study_service if 'study_service' in locals() else None),
            "visual": VisualEngine(visualization_service),
        }

    def run(self, engine_id: str, capability: str, payload: dict[str, Any]) -> EngineResult:
        engine = self._engines.get(engine_id)
        if engine is None:
            return EngineResult(False, error=f"unknown engine: {engine_id}")
        return engine.run(capability, payload)