"""Ingestion, passage search and extractive cited answers."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel, Citation, Document, ExtractiveAnswer, SynthesizedAnswer
from ...knowledge.extract import check_suffix
from ..deps import ContainerDep
from ..errors import locale_from_header
from ..auth_deps import get_current_user

router = APIRouter(prefix="/documents", tags=["knowledge"])


class AnswerRequest(CamelModel):
    query: str
    limit: int = 3
    document_ids: list[str] | None = None


def _locale(request: Request) -> str:
    return locale_from_header(request.headers.get("accept-language"))


def _clean_query(raw: str) -> str:
    query = raw.strip()
    if not query:
        raise NexusError("invalid_input", detail="query is empty")
    if len(query) > 500:
        raise NexusError("invalid_input", detail="query exceeds 500 characters")
    return query


@router.get("", response_model=list[Document], response_model_exclude_none=True)
def list_documents(
    request: Request,
    container: ContainerDep,
    project_id: str | None = Query(default=None),
    user=Depends(get_current_user),
) -> list[Document]:
    owner_id = user["id"] if user else None
    return container.repository.list_documents(project_id, owner_id=owner_id)


@router.post("", response_model=Document, status_code=201, response_model_exclude_none=True)
async def upload_document(
    request: Request,
    container: ContainerDep,
    file: UploadFile = File(...),
    project_id: str | None = Form(default=None),
    title: str | None = Form(default=None),
    user=Depends(get_current_user),
) -> Document:
    locale = _locale(request)
    filename = file.filename or ""
    if not filename:
        raise NexusError("invalid_input", detail="a filename is required", locale=locale)

    suffix = check_suffix(filename, locale)  # fail before reading the body
    if project_id and container.repository.get_project(project_id) is None:
        raise NexusError(
            "not_found", detail=f"project={project_id}", locale=locale
        )

    # Reserve PDF capacity before the body is buffered. Excess work is refused
    # with 429 instead of filling memory with queued uploads.
    ticket = container.knowledge.reserve_pdf_slot() if suffix == ".pdf" else None
    try:
        limit_bytes = container.settings.max_upload_bytes
        data = await file.read(limit_bytes + 1)
        if not data:
            raise NexusError("invalid_input", detail="the uploaded file is empty", locale=locale)
        if len(data) > limit_bytes:
            raise NexusError(
                "invalid_input",
                detail=f"file exceeds {limit_bytes} bytes",
                locale=locale,
                status_code=413,
            )

        return container.knowledge.ingest(
            filename=filename,
            data=data,
            project_id=project_id,
            title=title,
            reserved=ticket is not None,
            owner_id=user["id"] if user else None,
        )
    finally:
        if ticket is not None:
            ticket.release()


@router.get("/search", response_model=list[Citation])
def search_documents(
    request: Request,
    container: ContainerDep,
    user=Depends(get_current_user),
    q: str = Query(..., min_length=1, max_length=500),
    limit: int = Query(default=5, ge=1, le=20),
) -> list[Citation]:
    owner_id = user["id"] if user else None
    return container.knowledge.search(_clean_query(q), limit=limit, owner_id=owner_id)


@router.post("/answer", response_model=ExtractiveAnswer)
def answer_documents(
    payload: AnswerRequest,
    request: Request,
    container: ContainerDep,
    user=Depends(get_current_user),
) -> ExtractiveAnswer:
    locale = _locale(request)
    owner_id = user["id"] if user else None
    query = _clean_query(payload.query)
    for document_id in payload.document_ids or []:
        container.knowledge.require_document(document_id, locale, owner_id=owner_id)
    return container.knowledge.answer(
        query,
        limit=payload.limit,
        document_ids=payload.document_ids,
        owner_id=owner_id,
    )


@router.post("/answer/synthesized", response_model=SynthesizedAnswer)
def synthesized_answer_documents(
    payload: AnswerRequest,
    request: Request,
    container: ContainerDep,
    user=Depends(get_current_user),
) -> SynthesizedAnswer:
    locale = _locale(request)
    owner_id = user["id"] if user else None
    query = _clean_query(payload.query)
    for document_id in payload.document_ids or []:
        container.knowledge.require_document(document_id, locale, owner_id=owner_id)
    return container.knowledge.answer_synthesized(
        query,
        limit=payload.limit,
        document_ids=payload.document_ids,
        owner_id=owner_id,
    )


@router.get("/{document_id}", response_model=Document, response_model_exclude_none=True)
def get_document(
    document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)
) -> Document:
    owner_id = user["id"] if user else None
    return container.knowledge.require_document(document_id, _locale(request), owner_id=owner_id)


@router.delete("/{document_id}", status_code=204)
def delete_document(
    document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)
) -> None:
    owner_id = user["id"] if user else None
    if not container.knowledge.delete(document_id, owner_id=owner_id):
        raise NexusError(
            "not_found", detail=f"document={document_id}", locale=_locale(request)
        )


@router.get("/{document_id}/passages", response_model=list[Citation])
def document_passages(
    document_id: str,
    request: Request,
    container: ContainerDep,
    user=Depends(get_current_user),
    q: str = Query(..., min_length=1, max_length=500),
    limit: int = Query(default=5, ge=1, le=20),
) -> list[Citation]:
    owner_id = user["id"] if user else None
    container.knowledge.require_document(document_id, _locale(request), owner_id=owner_id)
    return container.knowledge.search(
        _clean_query(q), limit=limit, document_ids=[document_id], owner_id=owner_id
    )


# ---------------- document intelligence ----------------
class AnalyzeRequest(CamelModel):
    pass


class SummaryRequest(CamelModel):
    style: str = "short"


class ConceptsRequest(CamelModel):
    pass


class CompareRequest(CamelModel):
    document_ids: list[str]


class DocQARequest(CamelModel):
    query: str
    document_ids: list[str] | None = None
    limit: int = 5


@router.post("/{document_id}/analyze")
def analyze_document(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    owner_id = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=owner_id)
    return container.document_service.analyze(document_id, locale)


@router.post("/{document_id}/summary")
def summarize_document(document_id: str, payload: SummaryRequest, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    owner_id = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=owner_id)
    return container.document_service.summarize(document_id, payload.style, locale)


@router.post("/{document_id}/concepts")
def concepts_document(document_id: str, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    owner_id = user["id"] if user else None
    container.knowledge.require_document(document_id, locale, owner_id=owner_id)
    return container.document_service.concepts(document_id, locale)


@router.post("/compare")
def compare_documents(payload: CompareRequest, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    owner_id = user["id"] if user else None
    for did in payload.document_ids or []:
        container.knowledge.require_document(did, locale, owner_id=owner_id)
    return container.document_service.compare(payload.document_ids, locale)


@router.post("/qa")
def qa_documents(payload: DocQARequest, request: Request, container: ContainerDep, user=Depends(get_current_user)):
    locale = _locale(request)
    owner_id = user["id"] if user else None
    for did in payload.document_ids or []:
        container.knowledge.require_document(did, locale, owner_id=owner_id)
    return container.document_service.qa(payload.query, payload.document_ids, payload.limit, locale)
