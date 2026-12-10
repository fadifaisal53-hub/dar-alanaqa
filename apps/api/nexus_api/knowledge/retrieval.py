"""Retrieval and extractive answers. No model, no generated prose."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from ..kernel.errors import NexusError
from ..kernel.models import (
    CheckResult,
    Citation,
    Document,
    ExtractiveAnswer,
    SynthesizedAnswer,
    VerificationReport,
)
from ..kernel.text import fts_match_query, tokens
from ..storage.repository import Repository, new_id, now_iso
from .chunking import CHUNK_CHARS, CHUNK_OVERLAP, chunk_pages
from .extract import extract
from .limits import PdfLimits
from .pdf_pool import PdfPool


class KnowledgeService:
    def __init__(
        self,
        repository: Repository,
        *,
        chunk_chars: int = CHUNK_CHARS,
        chunk_overlap: int = CHUNK_OVERLAP,
        provider: Any = None,
        limits: PdfLimits | None = None,
        pdf_pool: PdfPool | None = None,
    ) -> None:
        self._repo = repository
        self._chunk_chars = chunk_chars
        self._chunk_overlap = chunk_overlap
        self._provider = provider
        self._limits = limits or PdfLimits()
        self._pdf_pool = pdf_pool or PdfPool(self._limits)

    @property
    def limits(self) -> PdfLimits:
        return self._limits

    def reserve_pdf_slot(self):
        """Admission control before the upload body is read."""
        return self._pdf_pool.reserve()

    # ------------------------------------------------------------- ingestion --
    def ingest(
        self,
        *,
        filename: str,
        data: bytes,
        project_id: str | None = None,
        title: str | None = None,
        reserved: bool = False,
        owner_id: str | None = None,
    ) -> Document:
        safe_name = Path(filename).name or "document"
        extracted = extract(
            safe_name,
            data,
            pdf_pool=self._pdf_pool,
            reserved=reserved,
        )
        drafts = chunk_pages(
            extracted.pages,
            chunk_chars=self._chunk_chars,
            overlap=self._chunk_overlap,
        )
        if len(drafts) > self._limits.max_chunks:
            raise NexusError(
                "parse_failed",
                detail=(
                    f"{safe_name} produces {len(drafts)} passages; "
                    f"the limit is {self._limits.max_chunks}"
                ),
            )
        document = Document(
            id=new_id("doc"),
            project_id=project_id,
            title=(title or Path(safe_name).stem).strip() or safe_name,
            filename=safe_name,
            mime_type=extracted.mime_type,
            size_bytes=len(data),
            page_count=len(extracted.pages),
            status="ready",
            created_at=now_iso(),
            owner_id=owner_id,
        )
        self._repo.create_document(
            document,
            [(page.page, page.text) for page in extracted.pages],
            [
                (draft.page, draft.char_start, draft.char_end, draft.text)
                for draft in drafts
            ],
        )
        return document

    # ------------------------------------------------------------- retrieval --
    def search(
        self,
        query: str,
        *,
        limit: int = 5,
        document_ids: list[str] | None = None,
        owner_id: str | None = None,
    ) -> list[Citation]:
        match = fts_match_query(query)
        if match is None:
            return []

        rows = self._repo.search_chunks(
            match, limit=limit, document_ids=document_ids, owner_id=owner_id
        )
        wanted = set(tokens(query))
        citations: list[Citation] = []
        for row in rows:
            chunk_tokens = set(row["normalized"].split())
            coverage = len(wanted & chunk_tokens) / len(wanted) if wanted else 0.0
            citations.append(
                Citation(
                    chunk_id=row["chunk_id"],
                    document_id=row["document_id"],
                    document_title=row["document_title"],
                    page=row["page"],
                    char_start=row["char_start"],
                    char_end=row["char_end"],
                    quote=row["text"],
                    score=round(coverage, 3),
                )
            )
        return citations

    # ---------------------------------------------------------------- answer --
    def answer(
        self,
        query: str,
        *,
        limit: int = 3,
        document_ids: list[str] | None = None,
        owner_id: str | None = None,
    ) -> ExtractiveAnswer:
        citations = self.search(query, limit=limit, document_ids=document_ids, owner_id=owner_id)
        if not citations:
            # Ask the store only when refusing, to name the reason precisely.
            reason = "no_match" if self._repo.count_ready_documents() else "no_documents"
            return self._refuse(query, reason)

        return ExtractiveAnswer(
            query=query,
            refused=False,
            citations=citations,
            verification=self._verify(citations),
        )

    # ----------------------------------------------------- synthesized answer --
    def answer_synthesized(
        self,
        query: str,
        *,
        limit: int = 3,
        document_ids: list[str] | None = None,
        owner_id: str | None = None,
    ) -> SynthesizedAnswer:
        citations = self.search(query, limit=limit, document_ids=document_ids, owner_id=owner_id)
        if not citations:
            reason = "no_match" if self._repo.count_ready_documents() else "no_documents"
            return self._refuse_synthesized(query, reason)

        if self._provider is None or not getattr(self._provider, "configured", False):
            raise NexusError("provider_unconfigured", detail="no provider configured")

        passages = "\n\n".join(
            f"[{index + 1}] (page {citation.page}) {citation.quote}"
            for index, citation in enumerate(citations)
        )
        messages = [
            {
                "role": "system",
                "content": (
                    "You answer using only the provided passages. "
                    "Cite passage numbers in brackets like [1]. "
                    "If the passages do not contain the answer, say so. "
                    "Do not invent facts."
                ),
            },
            {
                "role": "user",
                "content": f"Question: {query}\n\nPassages:\n{passages}",
            },
        ]
        try:
            generated = self._provider.chat(messages)
        except NexusError:
            raise

        unsupported = _unsupported_sentences(generated, citations)
        verification = self._verify_synthesized(citations, unsupported)
        return SynthesizedAnswer(
            query=query,
            refused=False,
            answer=generated,
            citations=citations,
            verification=verification,
            unsupported=unsupported,
        )

    def _verify_synthesized(
        self, citations: list[Citation], unsupported: list[str]
    ) -> VerificationReport:
        mismatches: list[str] = []
        for citation in citations:
            page_text = self._repo.get_page_text(citation.document_id, citation.page)
            if page_text is None:
                mismatches.append(f"{citation.chunk_id}:missing_page")
            elif page_text[citation.char_start : citation.char_end] != citation.quote:
                mismatches.append(f"{citation.chunk_id}:range_mismatch")
        status = "failed" if (mismatches or unsupported) else "passed"
        detail = (
            "; ".join(mismatches)
            if mismatches
            else f"{len(citations)} citations resolve to their source ranges"
        )
        return VerificationReport(
            status=status,
            checks=[
                CheckResult(
                    id="citation_check",
                    kind="citation",
                    label="citation",
                    status=status,
                    detail=detail,
                ),
                CheckResult(
                    id="generated_content",
                    kind="human_review",
                    label="generated_content",
                    status="skipped",
                    detail="model output is not verified for factual accuracy",
                ),
                CheckResult(
                    id="faithfulness",
                    kind="human_review",
                    label="faithfulness",
                    status="failed" if unsupported else "passed",
                    detail=(
                        f"{len(unsupported)} unsupported sentence(s): " + "; ".join(unsupported)
                        if unsupported
                        else "all sentences tied to cited passages"
                    ),
                ),
            ],
            not_verified=["generated_content", "numeric", "unit", "schema"],
        )

    @staticmethod
    def _refuse_synthesized(query: str, reason: str) -> SynthesizedAnswer:
        return SynthesizedAnswer(
            query=query,
            refused=True,
            reason=reason,  # type: ignore[arg-type]
            answer="",
            citations=[],
            verification=VerificationReport(
                status="skipped",
                checks=[
                    CheckResult(
                        id="citation_not_run",
                        kind="citation",
                        label="citation",
                        status="skipped",
                        detail="no_evidence",
                    )
                ],
                not_verified=["citation", "numeric", "unit", "generated_content"],
            ),
        )

    def _verify(self, citations: list[Citation]) -> VerificationReport:
        mismatches: list[str] = []
        for citation in citations:
            page_text = self._repo.get_page_text(citation.document_id, citation.page)
            if page_text is None:
                mismatches.append(f"{citation.chunk_id}:missing_page")
            elif page_text[citation.char_start : citation.char_end] != citation.quote:
                mismatches.append(f"{citation.chunk_id}:range_mismatch")

        status = "failed" if mismatches else "passed"
        detail = (
            "; ".join(mismatches)
            if mismatches
            else f"{len(citations)} citations resolve to their source ranges"
        )
        return VerificationReport(
            status=status,
            checks=[
                CheckResult(
                    id="citation_check",
                    kind="citation",
                    label="citation",
                    status=status,
                    detail=detail,
                )
            ],
            not_verified=["numeric", "unit", "schema"],
        )

    @staticmethod
    def _refuse(query: str, reason: str) -> ExtractiveAnswer:
        return ExtractiveAnswer(
            query=query,
            refused=True,
            reason=reason,  # type: ignore[arg-type]
            citations=[],
            verification=VerificationReport(
                status="skipped",
                checks=[
                    CheckResult(
                        id="citation_not_run",
                        kind="citation",
                        label="citation",
                        status="skipped",
                        detail="no_evidence",
                    )
                ],
                not_verified=["citation", "numeric", "unit"],
            ),
        )

    # ------------------------------------------------------------ documents --
    def delete(self, document_id: str, owner_id: str | None = None) -> bool:
        return self._repo.delete_document(document_id, owner_id=owner_id)

    def require_document(self, document_id: str, locale: str = "en", owner_id: str | None = None) -> Document:
        document = self._repo.get_document(document_id, owner_id=owner_id)
        if document is None:
            raise NexusError(
                "not_found", detail=f"document={document_id}", locale=locale
            )
        return document


_CITATION_RE = re.compile(r"\[(\d+)\]")
_TOKEN_RE = re.compile(r"[\w\u0600-\u06FF]{3,}", re.UNICODE)
_OVERLAP_THRESHOLD = 0.25


# Words that end with a period but do not end a sentence. The splitter joins a
# fragment that ends with one of these to the fragment after it.
_ABBREVIATIONS = frozenset(
    {
        "dr", "mr", "mrs", "ms", "prof", "sr", "jr", "st", "mt", "vs",
        "etc", "fig", "figs", "no", "nos", "inc", "ltd", "co", "corp",
        "dept", "est", "approx", "cf", "al", "vol", "pp", "ed", "eds",
        "eq", "ref", "refs", "jan", "feb", "mar", "apr", "jun", "jul",
        "aug", "sep", "sept", "oct", "nov", "dec", "e.g", "i.e", "u.s",
        "u.k", "e.u", "ph.d", "b.a", "m.a", "m.d", "a.m", "p.m",
    }
)


def _ends_with_abbreviation(fragment: str) -> bool:
    match = re.search(r"([A-Za-z][A-Za-z.]*)\.$", fragment.strip())
    if match is None:
        return False
    word = match.group(1)
    if len(word) == 1 and word.isupper():
        return True  # a person's initial, for example "J."
    return word.lower() in _ABBREVIATIONS


def _split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?。！？])\s+", text.strip())
    sentences: list[str] = []
    buffer = ""
    for part in parts:
        fragment = part.strip()
        if not fragment:
            continue
        buffer = f"{buffer} {fragment}" if buffer else fragment
        if _ends_with_abbreviation(buffer):
            continue
        sentences.append(buffer)
        buffer = ""
    if buffer:
        sentences.append(buffer)
    return sentences


def _sentence_tokens(sentence: str) -> set[str]:
    return set(_TOKEN_RE.findall(sentence.lower()))


def _unsupported_sentences(answer: str, citations: list) -> list[str]:
    unsupported: list[str] = []
    for sentence in _split_sentences(answer):
        markers = [int(m) for m in _CITATION_RE.findall(sentence)]
        body = _CITATION_RE.sub("", sentence).strip()
        tokens = _sentence_tokens(body)
        if not tokens:
            continue
        if not markers:
            unsupported.append(sentence)
            continue
        supported = False
        for marker in markers:
            if marker < 1 or marker > len(citations):
                continue
            passage_tokens = _sentence_tokens(citations[marker - 1].quote)
            if not passage_tokens:
                continue
            overlap = len(tokens & passage_tokens) / len(tokens)
            if overlap >= _OVERLAP_THRESHOLD:
                supported = True
                break
        if not supported:
            unsupported.append(sentence)
    return unsupported
