"""Document intelligence: analysis, summaries, concepts, comparison, QA."""

from __future__ import annotations

import json
from typing import Any

from ..kernel.errors import NexusError
from ..knowledge.retrieval import KnowledgeService
from .llm import provider_configured, chat, extract_json, bounded_passages


class DocumentIntelligenceService:
    def __init__(self, knowledge: KnowledgeService, provider: Any) -> None:
        self._knowledge = knowledge
        self._provider = provider

    def _chunks(self, document_id: str) -> list[dict[str, Any]]:
        # Use repository search by empty? Instead fetch chunks via repo.
        repo = self._knowledge._repo
        # get all chunks for doc
        with repo._lock:
            rows = repo._conn.execute(
                "SELECT id AS chunk_id, document_id, page, char_start, char_end, text, normalized FROM chunks WHERE document_id = ? ORDER BY page, char_start",
                (document_id,),
            ).fetchall()
        chunks = []
        for r in rows:
            doc = repo.get_document(document_id)
            chunks.append(
                {
                    "chunk_id": r["chunk_id"],
                    "document_id": document_id,
                    "document_title": doc.title if doc else document_id,
                    "page": r["page"],
                    "char_start": r["char_start"],
                    "char_end": r["char_end"],
                    "text": r["text"],
                    "normalized": r["normalized"],
                }
            )
        return chunks

    def _document(self, document_id: str, locale: str = "en"):
        return self._knowledge.require_document(document_id, locale)

    def analyze(self, document_id: str, locale: str = "en") -> dict[str, Any]:
        doc = self._document(document_id, locale)
        chunks = self._chunks(document_id)
        pages = self._knowledge._repo and None
        page_count = doc.page_count
        passages = bounded_passages(chunks)
        result: dict[str, Any] = {
            "document_id": document_id,
            "title": doc.title,
            "page_count": page_count,
            "chunk_count": len(chunks),
            "provider_used": False,
        }
        if not provider_configured(self._provider):
            # Deterministic fallback: basic outline from chunks
            result["overview"] = (chunks[0]["text"][:500] if chunks else "")
            result["topics"] = []
            result["concepts"] = []
            result["definitions"] = []
            result["facts"] = []
            result["equations"] = []
            result["tables"] = []
            result["outline"] = [{"page": c["page"], "excerpt": c["text"][:120]} for c in chunks[:20]]
            result["terminology"] = []
            result["limitation"] = "provider_unconfigured"
            return result

        messages = [
            {
                "role": "system",
                "content": (
                    "You are a document analyst. Analyze the provided passages and return JSON with keys: "
                    "overview (string), topics (list of strings), concepts (list of strings), "
                    "definitions (list of {term, definition}), facts (list of strings), "
                    "equations (list of strings), tables (list of strings), "
                    "outline (list of {section, page}), terminology (list of strings). "
                    "Ground everything in the passages. Do not invent. Return valid JSON only."
                ),
            },
            {"role": "user", "content": f"Document: {doc.title}\n\nPassages:\n{passages}"},
        ]
        try:
            raw = chat(self._provider, messages, temperature=0.2, max_tokens=1500)
            parsed = extract_json(raw)
            if isinstance(parsed, dict):
                result.update(parsed)
                result["provider_used"] = True
            else:
                result["overview"] = raw
                result["provider_used"] = True
        except NexusError as exc:
            result["error"] = exc.code
            result["limitation"] = str(exc)
        return result

    def summarize(self, document_id: str, style: str = "short", locale: str = "en") -> dict[str, Any]:
        doc = self._document(document_id, locale)
        chunks = self._chunks(document_id)
        passages = bounded_passages(chunks)
        if not provider_configured(self._provider):
            return {
                "document_id": document_id,
                "style": style,
                "summary": (chunks[0]["text"][:800] if chunks else ""),
                "limitation": "provider_unconfigured",
            }
        style_instructions = {
            "short": "Write a concise 3-5 sentence summary.",
            "detailed": "Write a detailed multi-paragraph summary covering all major sections.",
            "chapter": "Summarize chapter by chapter if chapters exist, else by major topic.",
            "section": "Summarize section by section.",
            "technical": "Write a technical summary preserving formulas and precise terms.",
            "exam": "Write an exam-focused summary highlighting key facts and definitions.",
            "beginner": "Explain in simple beginner-friendly language.",
        }
        instruction = style_instructions.get(style, style_instructions["short"])
        messages = [
            {
                "role": "system",
                "content": (
                    "You summarize documents using only the provided passages. "
                    + instruction
                    + " Ground claims in the source. Do not invent facts."
                ),
            },
            {"role": "user", "content": f"Document: {doc.title}\n\nPassages:\n{passages}"},
        ]
        try:
            summary = chat(self._provider, messages, temperature=0.2, max_tokens=1200)
            return {"document_id": document_id, "style": style, "summary": summary, "provider_used": True}
        except NexusError as exc:
            return {"document_id": document_id, "style": style, "summary": "", "error": exc.code}

    def concepts(self, document_id: str, locale: str = "en") -> dict[str, Any]:
        doc = self._document(document_id, locale)
        chunks = self._chunks(document_id)
        passages = bounded_passages(chunks)
        if not provider_configured(self._provider):
            # Deterministic: top tokens
            from ..kernel.text import tokens
            terms = []
            seen = set()
            for c in chunks:
                for t in tokens(c["text"]):
                    if t not in seen:
                        seen.add(t)
                        terms.append(t)
            return {"document_id": document_id, "items": [{"term": t, "type": "term"} for t in terms[:40]], "limitation": "provider_unconfigured"}
        messages = [
            {
                "role": "system",
                "content": (
                    "Extract concepts from the passages. Return JSON: a list of objects with keys: "
                    "term, type (term|definition|concept|principle|formula|relationship|example|distinction), "
                    "definition (string), source_page (int or null). Ground in passages. Valid JSON only."
                ),
            },
            {"role": "user", "content": f"Document: {doc.title}\n\nPassages:\n{passages}"},
        ]
        try:
            raw = chat(self._provider, messages, temperature=0.2, max_tokens=1500)
            parsed = extract_json(raw)
            items = parsed if isinstance(parsed, list) else (parsed.get("items") if isinstance(parsed, dict) else None)
            if not isinstance(items, list):
                items = []
            return {"document_id": document_id, "items": items, "provider_used": True}
        except NexusError as exc:
            return {"document_id": document_id, "items": [], "error": exc.code}

    def compare(self, document_ids: list[str], locale: str = "en") -> dict[str, Any]:
        if len(document_ids) < 2:
            raise NexusError("invalid_input", detail="at least two documents required")
        for did in document_ids:
            self._document(did, locale)
        chunks_by_doc = {did: self._chunks(did) for did in document_ids}
        titles = {did: self._document(did, locale).title for did in document_ids}
        passages = ""
        for did in document_ids:
            passages += f"\n=== {titles[did]} ===\n" + bounded_passages(chunks_by_doc[did], max_chars=6000)
        if not provider_configured(self._provider):
            return {
                "document_ids": document_ids,
                "comparison": "provider_unconfigured",
                "limitation": "provider_unconfigured",
            }
        messages = [
            {
                "role": "system",
                "content": (
                    "Compare the documents. Return JSON with keys: "
                    "shared_topics (list), differences (list), shared_concepts (list), "
                    "conflicting_statements (list of {a, b, note}), "
                    "definition_comparisons (list of {term, docs: {title: definition}}), "
                    "table (list of {aspect, values: {title: value}}). "
                    "Do not claim contradiction unless meaning supports it. Valid JSON only."
                ),
            },
            {"role": "user", "content": passages},
        ]
        try:
            raw = chat(self._provider, messages, temperature=0.2, max_tokens=1800)
            parsed = extract_json(raw)
            if isinstance(parsed, dict):
                parsed["document_ids"] = document_ids
                parsed["titles"] = list(titles.values())
                return parsed
            return {"document_ids": document_ids, "raw": raw}
        except NexusError as exc:
            return {"document_ids": document_ids, "error": exc.code}

    def qa(self, query: str, document_ids: list[str] | None = None, limit: int = 5, locale: str = "en") -> dict[str, Any]:
        ids = document_ids or None
        for did in (ids or []):
            self._document(did, locale)
        # Use knowledge synthesized answer
        from ..knowledge.retrieval import KnowledgeService
        try:
            syn = self._knowledge.answer_synthesized(query, limit=limit, document_ids=ids)
            return {
                "query": query,
                "refused": syn.refused,
                "reason": syn.reason,
                "answer": syn.answer,
                "citations": [c.model_dump(by_alias=True) for c in syn.citations],
                "unsupported": syn.unsupported,
                "verification": syn.verification.model_dump(by_alias=True),
                "mode": "synthesized",
            }
        except NexusError as exc:
            if exc.code != "provider_unconfigured":
                raise
            ext = self._knowledge.answer(query, limit=limit, document_ids=ids)
            return {
                "query": query,
                "refused": ext.refused,
                "reason": ext.reason,
                "answer": "",
                "citations": [c.model_dump(by_alias=True) for c in ext.citations],
                "unsupported": [],
                "verification": ext.verification.model_dump(by_alias=True),
                "mode": "extractive",
            }