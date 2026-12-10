from __future__ import annotations

from typing import Any

from .base import Engine, EngineResult
from ..study.service import StudyService


class StudyEngine:
    id = "study"

    def __init__(self, service: StudyService | None = None) -> None:
        self._service = service

    def run(self, capability: str, payload: dict[str, Any]) -> EngineResult:
        if self._service is None:
            return EngineResult(False, error="study service unavailable")
        try:
            locale = str(payload.get("locale", "en"))
            if capability in ("flashcard_generation", "study.flashcards"):
                doc_id = str(payload.get("document_id", ""))
                count = int(payload.get("count", 10))
                cards = self._service.generate_flashcards(doc_id, count, locale)
                return EngineResult(True, {"document_id": doc_id, "flashcards": cards})
            if capability in ("question_generation", "study.questions"):
                doc_id = str(payload.get("document_id", ""))
                qtype = str(payload.get("question_type", "mcq"))
                count = int(payload.get("count", 5))
                qs = self._service.generate_questions(doc_id, qtype, count, locale)
                return EngineResult(True, {"document_id": doc_id, "questions": qs})
            if capability in ("exam_generation", "study.exam"):
                doc_id = str(payload.get("document_id", ""))
                count = int(payload.get("count", 10))
                exam = self._service.generate_exam(doc_id, count, locale)
                return EngineResult(True, {"exam": exam})
            if capability in ("glossary_generation", "study.glossary"):
                doc_id = str(payload.get("document_id", ""))
                items = self._service.generate_glossary(doc_id, locale)
                return EngineResult(True, {"document_id": doc_id, "glossary": items})
            if capability in ("study_plan_generation", "study.plan"):
                doc_id = str(payload.get("document_id", ""))
                plan = self._service.generate_study_plan(doc_id, locale)
                return EngineResult(True, {"document_id": doc_id, "plan": plan})
            if capability in ("mindmap_generation", "study.mindmap"):
                doc_id = str(payload.get("document_id", ""))
                mm = self._service.generate_mindmap(doc_id, locale)
                return EngineResult(True, {"document_id": doc_id, "mindmap": mm})
            if capability == "study.summary":
                doc_id = str(payload.get("document_id", ""))
                style = str(payload.get("style", "short"))
                out = self._service.generate_summary_artifact(doc_id, style, locale)
                return EngineResult(True, {"document_id": doc_id, "summary": out})
            if capability == "study.stats":
                return EngineResult(True, self._service.stats())
            if capability == "study.flashcards.list":
                doc_id = payload.get("document_id")
                return EngineResult(True, {"flashcards": self._service.list_flashcards(doc_id)})
            if capability == "study.flashcards.review":
                fid = str(payload.get("flashcard_id", ""))
                conf = int(payload.get("confidence", 3))
                fc = self._service.review_flashcard(fid, conf)
                return EngineResult(True, {"flashcard": fc})
            if capability == "study.flashcards.due":
                doc_id = payload.get("document_id")
                return EngineResult(True, {"flashcards": self._service.due_flashcards(doc_id)})
            if capability == "study.questions.list":
                doc_id = payload.get("document_id")
                return EngineResult(True, {"questions": self._service.list_questions(doc_id)})
            if capability == "study.exam.get":
                eid = str(payload.get("exam_id", ""))
                exam = self._service.get_exam(eid)
                return EngineResult(True, {"exam": exam})
            if capability == "study.exam.submit":
                eid = str(payload.get("exam_id", ""))
                answers = payload.get("answers", [])
                res = self._service.submit_exam(eid, answers)
                return EngineResult(True, res)
            return EngineResult(False, error=f"unknown capability: {capability}")
        except Exception as exc:
            return EngineResult(False, error=str(exc))