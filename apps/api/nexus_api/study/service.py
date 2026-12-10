"""Study material generation, flashcards, questions, exams."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any

from ..kernel.errors import NexusError
from ..knowledge.retrieval import KnowledgeService
from ..document_intelligence.llm import provider_configured, chat, extract_json, bounded_passages


class StudyService:
    def __init__(self, knowledge: KnowledgeService, repository: Any, provider: Any) -> None:
        self._knowledge = knowledge
        self._repo = repository
        self._provider = provider

    def _chunks(self, document_id: str) -> list[dict[str, Any]]:
        with self._repo._lock:
            rows = self._repo._conn.execute(
                "SELECT id AS chunk_id, document_id, page, char_start, char_end, text FROM chunks WHERE document_id = ? ORDER BY page, char_start",
                (document_id,),
            ).fetchall()
        doc = self._repo.get_document(document_id)
        out = []
        for r in rows:
            out.append(
                {
                    "chunk_id": r["chunk_id"],
                    "document_id": document_id,
                    "document_title": doc.title if doc else document_id,
                    "page": r["page"],
                    "char_start": r["char_start"],
                    "char_end": r["char_end"],
                    "text": r["text"],
                }
            )
        return out

    def _require_doc(self, document_id: str, locale: str = "en", owner_id: str | None = None):
        return self._knowledge.require_document(document_id, locale, owner_id=owner_id)

    # ---------- flashcards ----------
    def generate_flashcards(self, document_id: str, count: int = 10, locale: str = "en", owner_id: str | None = None) -> list[dict[str, Any]]:
        self._require_doc(document_id, locale, owner_id=owner_id)
        chunks = self._chunks(document_id)
        passages = bounded_passages(chunks, max_chars=10000)
        doc = self._repo.get_document(document_id)
        created: list[dict[str, Any]] = []
        if not provider_configured(self._provider):
            # Deterministic fallback: one card per chunk excerpt
            for c in chunks[:count]:
                fid = self._repo.create_flashcard(
                    document_id=document_id,
                    front=f"What is discussed on page {c['page']}?",
                    back=c["text"][:300],
                    chunk_id=c["chunk_id"],
                    page=c["page"],
                    difficulty="medium",
                    topic=doc.title if doc else None,
                    owner_id=owner_id,
                )
                created.append(        self._repo.get_flashcard(fid, owner_id=owner_id))
            return created

        messages = [
            {
                "role": "system",
                "content": (
                    "Generate flashcards from the passages. Return JSON array of objects with keys: "
                    "front, back, difficulty (easy|medium|hard), topic, explanation, example, source_page (int). "
                    "Generate at most "
                    + str(count)
                    + " cards. Ground in passages. Valid JSON only."
                ),
            },
            {"role": "user", "content": f"Document: {doc.title if doc else document_id}\n\nPassages:\n{passages}"},
        ]
        try:
            raw = chat(self._provider, messages, temperature=0.3, max_tokens=1800)
            parsed = extract_json(raw)
            items = parsed if isinstance(parsed, list) else (parsed.get("cards") if isinstance(parsed, dict) else [])
            if not isinstance(items, list):
                items = []
            # map source_page to chunk_id
            for item in items[:count]:
                page = item.get("source_page")
                chunk_id = None
                for c in chunks:
                    if page is not None and c["page"] == page:
                        chunk_id = c["chunk_id"]
                        break
                if chunk_id is None and chunks:
                    chunk_id = chunks[0]["chunk_id"]
                    page = chunks[0]["page"]
                fid = self._repo.create_flashcard(
                    document_id=document_id,
                    front=str(item.get("front", "")),
                    back=str(item.get("back", "")),
                    chunk_id=chunk_id,
                    page=page,
                    difficulty=str(item.get("difficulty", "medium")),
                    topic=item.get("topic"),
                    explanation=item.get("explanation"),
                    example=item.get("example"),
                    owner_id=owner_id,
                )
                created.append(        self._repo.get_flashcard(fid, owner_id=owner_id))
        except NexusError:
            pass
        if not created:
            # fallback
            for c in chunks[:count]:
                fid = self._repo.create_flashcard(
                    document_id=document_id,
                    front=f"Key point page {c['page']}",
                    back=c["text"][:300],
                    chunk_id=c["chunk_id"],
                    page=c["page"],
                    owner_id=owner_id,
                )
                created.append(self._repo.get_flashcard(fid, owner_id=owner_id))
        return created

    def list_flashcards(self, document_id: str | None = None, owner_id: str | None = None) -> list[dict[str, Any]]:
        return self._repo.list_flashcards(document_id, owner_id=owner_id)

    def review_flashcard(self, flashcard_id: str, confidence: int, owner_id: str | None = None) -> dict[str, Any]:
        fc = self._repo.get_flashcard(flashcard_id, owner_id=owner_id)
        if fc is None:
            raise NexusError("not_found", detail=f"flashcard={flashcard_id}")
        confidence = max(0, min(5, int(confidence)))
        now = datetime.now(UTC)
        # Transparent scheduling: interval days = confidence+1 (simple)
        interval_days = confidence + 1
        next_review = (now + timedelta(days=interval_days)).isoformat(timespec="seconds").replace("+00:00", "Z")
        self._repo.update_flashcard_review(
            flashcard_id,
            confidence=confidence,
            next_review=next_review,
            reviewed_at=now.isoformat(timespec="seconds").replace("+00:00", "Z"),
        )
        return self._repo.get_flashcard(flashcard_id, owner_id=owner_id)

    def due_flashcards(self, document_id: str | None = None) -> list[dict[str, Any]]:
        return self._repo.flashcards_due(document_id)

    # ---------- questions ----------
    def generate_questions(
        self,
        document_id: str,
        question_type: str = "mcq",
        count: int = 5,
        locale: str = "en",
    ) -> list[dict[str, Any]]:
        self._require_doc(document_id, locale)
        chunks = self._chunks(document_id)
        passages = bounded_passages(chunks, max_chars=10000)
        doc = self._repo.get_document(document_id)
        created: list[dict[str, Any]] = []
        if not provider_configured(self._provider):
            for c in chunks[:count]:
                qid = self._repo.create_question(
                    document_id=document_id,
                    question_text=f"What is a key fact from page {c['page']}?",
                    question_type=question_type,
                    options=None,
                    correct_answer=c["text"][:200],
                    explanation="Derived from source passage.",
                    chunk_id=c["chunk_id"],
                    page=c["page"],
                )
                created.append(self._repo.list_questions(document_id)[0] if False else None)
            # reload
            created = [q for q in self._repo.list_questions(document_id)][:count]
            return created

        type_instr = {
            "mcq": "multiple choice with 4 options (A-D), one correct",
            "true_false": "true/false questions",
            "short_answer": "short answer questions",
            "conceptual": "conceptual questions",
            "application": "application questions",
        }.get(question_type, "questions")
        messages = [
            {
                "role": "system",
                "content": (
                    "Generate "
                    + str(count)
                    + " "
                    + type_instr
                    + " from the passages. Return JSON array of objects with keys: "
                    "question, type, options (list or null), correct_answer, explanation, difficulty, topic, source_page. "
                    "For mcq provide options list and correct_answer matching one option. "
                    "Ground in passages. Valid JSON only."
                ),
            },
            {"role": "user", "content": f"Document: {doc.title if doc else document_id}\n\nPassages:\n{passages}"},
        ]
        try:
            raw = chat(self._provider, messages, temperature=0.3, max_tokens=2000)
            parsed = extract_json(raw)
            items = parsed if isinstance(parsed, list) else (parsed.get("questions") if isinstance(parsed, dict) else [])
            if not isinstance(items, list):
                items = []
            for item in items[:count]:
                page = item.get("source_page")
                chunk_id = None
                for c in chunks:
                    if page is not None and c["page"] == page:
                        chunk_id = c["chunk_id"]
                        break
                if chunk_id is None and chunks:
                    chunk_id = chunks[0]["chunk_id"]
                    page = chunks[0]["page"]
                opts = item.get("options")
                if isinstance(opts, list):
                    opts = [str(o) for o in opts]
                else:
                    opts = None
                self._repo.create_question(
                    document_id=document_id,
                    question_text=str(item.get("question", "")),
                    question_type=str(item.get("type", question_type)),
                    options=opts,
                    correct_answer=str(item.get("correct_answer", "")),
                    explanation=item.get("explanation"),
                    difficulty=str(item.get("difficulty", "medium")),
                    topic=item.get("topic"),
                    chunk_id=chunk_id,
                    page=page,
                )
        except NexusError:
            pass
        # return latest
        allq = self._repo.list_questions(document_id)
        return allq[:count] if len(allq) >= count else allq

    def list_questions(self, document_id: str | None = None, owner_id: str | None = None) -> list[dict[str, Any]]:
        return self._repo.list_questions(document_id)

    # ---------- exams ----------
    def generate_exam(self, document_id: str, count: int = 10, locale: str = "en", owner_id: str | None = None) -> dict[str, Any]:
        self._require_doc(document_id, locale, owner_id=owner_id)
        # ensure questions exist
        existing = self._repo.list_questions(document_id)
        if len(existing) < count:
            self.generate_questions(document_id, "mcq", count, locale)
            existing = self._repo.list_questions(document_id)
        qids = [q["id"] for q in existing[:count]]
        doc = self._repo.get_document(document_id)
        title = f"Exam - {doc.title if doc else document_id}"
        eid = self._repo.create_exam(title=title, document_ids=[document_id], question_ids=qids, owner_id=owner_id)
        exam = self._repo.get_exam(eid)
        return exam

    def get_exam(self, exam_id: str, owner_id: str | None = None) -> dict[str, Any] | None:
        exam = self._repo.get_exam(exam_id, owner_id=owner_id)
        if exam is None:
            return None
        import json as _json
        qids = _json.loads(exam["question_ids"])
        questions = []
        for qid in qids:
            # find question by id across repo
            rows = self._repo.list_questions()
            for q in rows:
                if q["id"] == qid:
                    questions.append(q)
        exam["questions"] = questions
        return exam

    def submit_exam(self, exam_id: str, answers: list[dict[str, Any]], owner_id: str | None = None) -> dict[str, Any]:
        exam = self.get_exam(exam_id, owner_id=owner_id)
        if exam is None:
            raise NexusError("not_found", detail=f"exam={exam_id}")
        questions = exam["questions"]
        # build map
        qmap = {q["id"]: q for q in questions}
        score = 0
        total = len(questions)
        details = []
        for ans in answers:
            qid = ans.get("question_id")
            q = qmap.get(qid)
            if q is None:
                continue
            user = str(ans.get("answer", "")).strip().lower()
            correct = str(q["correct_answer"]).strip().lower()
            is_correct = user == correct
            if is_correct:
                score += 1
            details.append({"question_id": qid, "correct": is_correct, "correct_answer": q["correct_answer"]})
        rid = self._repo.create_exam_result(exam_id=exam_id, score=score, total=total, answers=details)
        return {"result_id": rid, "score": score, "total": total, "details": details}

    # ---------- glossary ----------
    def generate_glossary(self, document_id: str, locale: str = "en") -> list[dict[str, Any]]:
        self._require_doc(document_id, locale)
        chunks = self._chunks(document_id)
        passages = bounded_passages(chunks, max_chars=10000)
        doc = self._repo.get_document(document_id)
        if not provider_configured(self._provider):
            return []
        messages = [
            {
                "role": "system",
                "content": (
                    "Extract a glossary from the passages. Return JSON array of objects with keys: "
                    "term, definition, source_page. Valid JSON only."
                ),
            },
            {"role": "user", "content": f"Document: {doc.title if doc else document_id}\n\nPassages:\n{passages}"},
        ]
        try:
            raw = chat(self._provider, messages, temperature=0.2, max_tokens=1500)
            parsed = extract_json(raw)
            items = parsed if isinstance(parsed, list) else (parsed.get("glossary") if isinstance(parsed, dict) else [])
            if not isinstance(items, list):
                items = []
            artifact_id = self._repo.create_study_artifact(
                document_id=document_id,
                kind="glossary",
                title=f"Glossary - {doc.title if doc else document_id}",
                content=json.dumps(items, ensure_ascii=False),
            )
            return items
        except NexusError:
            return []

    # ---------- study plan ----------
    def generate_study_plan(self, document_id: str, locale: str = "en") -> dict[str, Any]:
        self._require_doc(document_id, locale)
        chunks = self._chunks(document_id)
        passages = bounded_passages(chunks, max_chars=10000)
        doc = self._repo.get_document(document_id)
        if not provider_configured(self._provider):
            plan = {"days": [], "limitation": "provider_unconfigured"}
            self._repo.create_study_artifact(document_id=document_id, kind="study_plan", title=f"Study Plan - {doc.title}", content=json.dumps(plan, ensure_ascii=False))
            return plan
        messages = [
            {
                "role": "system",
                "content": (
                    "Create a study plan from the document. Return JSON with keys: "
                    "title, days (list of {day, focus, activities (list), estimated_minutes}), "
                    "objectives (list). Valid JSON only."
                ),
            },
            {"role": "user", "content": f"Document: {doc.title if doc else document_id}\n\nPassages:\n{passages}"},
        ]
        try:
            raw = chat(self._provider, messages, temperature=0.3, max_tokens=1500)
            parsed = extract_json(raw)
            if not isinstance(parsed, dict):
                parsed = {"raw": raw}
            self._repo.create_study_artifact(document_id=document_id, kind="study_plan", title=f"Study Plan - {doc.title}", content=json.dumps(parsed, ensure_ascii=False))
            return parsed
        except NexusError as exc:
            return {"error": exc.code}

    # ---------- mindmap ----------
    def generate_mindmap(self, document_id: str, locale: str = "en") -> dict[str, Any]:
        self._require_doc(document_id, locale)
        chunks = self._chunks(document_id)
        passages = bounded_passages(chunks, max_chars=10000)
        doc = self._repo.get_document(document_id)
        if not provider_configured(self._provider):
            return {"root": doc.title if doc else document_id, "children": [], "limitation": "provider_unconfigured"}
        messages = [
            {
                "role": "system",
                "content": (
                    "Build a mind-map tree from the document. Return JSON with keys: "
                    "root (string), children (list of {label, children (list)}). Valid JSON only."
                ),
            },
            {"role": "user", "content": f"Document: {doc.title if doc else document_id}\n\nPassages:\n{passages}"},
        ]
        try:
            raw = chat(self._provider, messages, temperature=0.3, max_tokens=1500)
            parsed = extract_json(raw)
            if not isinstance(parsed, dict):
                parsed = {"root": doc.title if doc else document_id, "children": [], "raw": raw}
            self._repo.create_study_artifact(document_id=document_id, kind="mindmap", title=f"Mindmap - {doc.title}", content=json.dumps(parsed, ensure_ascii=False))
            return parsed
        except NexusError as exc:
            return {"error": exc.code}

    # ---------- summary artifact ----------
    def generate_summary_artifact(self, document_id: str, style: str = "short", locale: str = "en") -> dict[str, Any]:
        from ..document_intelligence.service import DocumentIntelligenceService
        # reuse via knowledge? We'll call provider directly
        chunks = self._chunks(document_id)
        passages = bounded_passages(chunks, max_chars=10000)
        doc = self._repo.get_document(document_id)
        if not provider_configured(self._provider):
            content = chunks[0]["text"][:800] if chunks else ""
            self._repo.create_study_artifact(document_id=document_id, kind="summary", title=f"Summary - {doc.title}", content=content)
            return {"summary": content, "limitation": "provider_unconfigured"}
        messages = [
            {"role": "system", "content": "Summarize the document. Ground in passages."},
            {"role": "user", "content": f"Document: {doc.title if doc else document_id}\nStyle: {style}\n\nPassages:\n{passages}"},
        ]
        try:
            summary = chat(self._provider, messages, temperature=0.2, max_tokens=1200)
            self._repo.create_study_artifact(document_id=document_id, kind="summary", title=f"Summary ({style}) - {doc.title}", content=summary)
            return {"summary": summary}
        except NexusError as exc:
            return {"error": exc.code}

    # ---------- stats ----------
    def stats(self) -> dict[str, Any]:
        return {
            "documents": self._repo.count_ready_documents() if hasattr(self._repo, "count_ready_documents") else 0,
            "flashcards": self._repo.count_flashcards(),
            "flashcards_due": len(self._repo.flashcards_due()),
            "questions": self._repo.count_questions(),
            "exams": self._repo.count_exams(),
            "exam_results": self._repo.count_exam_results(),
            "artifacts": self._repo.count_study_artifacts(),
        }