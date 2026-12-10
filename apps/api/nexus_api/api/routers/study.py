from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from typing import Any

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel
from ..deps import ContainerDep
from ..errors import locale_from_header
from ..auth_deps import get_current_user
from fastapi import Depends

router = APIRouter(prefix="/study", tags=["study"])


def _locale(request: Request) -> str:
    return locale_from_header(request.headers.get("accept-language"))


class GenerateRequest(CamelModel):
    document_id: str
    count: int = 10
    question_type: str = "mcq"
    style: str = "short"


class ReviewRequest(CamelModel):
    confidence: int = 3


class SubmitExamRequest(CamelModel):
    answers: list[dict[str, Any]] = Field(default_factory=list)


@router.get("/stats")
def study_stats(container: ContainerDep):
    return container.study_service.stats()


@router.get("/documents/{document_id}/flashcards")
def list_flashcards(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    return {"flashcards": container.study_service.list_flashcards(document_id, owner_id=oid)}


@router.post("/documents/{document_id}/flashcards/generate")
def generate_flashcards(document_id: str, request: Request, container: ContainerDep, count: int = 10, user=Depends(get_current_user)):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    cards = container.study_service.generate_flashcards(document_id, count, locale, owner_id=oid)
    return {"flashcards": cards}


@router.get("/flashcards/due")
def due_flashcards(container: ContainerDep, document_id: str | None = None):
    return {"flashcards": container.study_service.due_flashcards(document_id)}


@router.post("/flashcards/{flashcard_id}/review")
def review_flashcard(flashcard_id: str, payload: ReviewRequest, container: ContainerDep, user=Depends(get_current_user)):
    oid = user["id"] if user else None
    fc = container.repository.get_flashcard(flashcard_id, owner_id=oid)
    if fc is None:
        raise NexusError("not_found", detail=f"flashcard={flashcard_id}")
    out = container.study_service.review_flashcard(flashcard_id, payload.confidence, owner_id=oid)
    return {"flashcard": out}


@router.get("/documents/{document_id}/questions")
def list_questions(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    return {"questions": container.study_service.list_questions(document_id)}


@router.post("/documents/{document_id}/questions/generate")
def generate_questions(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user), question_type: str = "mcq", count: int = 5):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    qs = container.study_service.generate_questions(document_id, question_type, count, locale)
    return {"questions": qs}


@router.post("/documents/{document_id}/exam/generate")
def generate_exam(document_id: str, request: Request, container: ContainerDep, count: int = 10, user=Depends(get_current_user)):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    exam = container.study_service.generate_exam(document_id, count, locale, owner_id=oid)
    return {"exam": exam}


@router.get("/exams/{exam_id}")
def get_exam(exam_id: str, container: ContainerDep, user=Depends(get_current_user)):
    oid = user["id"] if user else None
    exam = container.study_service.get_exam(exam_id, owner_id=oid)
    if exam is None:
        raise NexusError("not_found", detail=f"exam={exam_id}")
    return {"exam": exam}


@router.post("/exams/{exam_id}/submit")
def submit_exam(exam_id: str, payload: SubmitExamRequest, container: ContainerDep, user=Depends(get_current_user)):
    oid = user["id"] if user else None
    exam = container.repository.get_exam(exam_id, owner_id=oid)
    if exam is None:
        raise NexusError("not_found", detail=f"exam={exam_id}")
    return container.study_service.submit_exam(exam_id, payload.answers, owner_id=oid)


@router.post("/documents/{document_id}/glossary")
def glossary(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    items = container.study_service.generate_glossary(document_id, locale)
    return {"glossary": items}


@router.post("/documents/{document_id}/plan")
def plan(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    return container.study_service.generate_study_plan(document_id, locale)


@router.post("/documents/{document_id}/mindmap")
def mindmap(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    return container.study_service.generate_mindmap(document_id, locale)


@router.post("/documents/{document_id}/summary")
def summary(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user), style: str = "short"):
    locale = _locale(request)
    oid = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=oid)
    return container.study_service.generate_summary_artifact(document_id, style, locale)