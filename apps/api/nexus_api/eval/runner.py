"""Deterministic retrieval evaluation over the sample corpus.

The corpus is sample data, not a knowledge base. The point is to measure the
keyword baseline before any embedding work, and to keep Arabic recall visible.
"""

from __future__ import annotations

import json
from pathlib import Path
from tempfile import TemporaryDirectory

from ..knowledge.retrieval import KnowledgeService
from ..storage.repository import Repository

EVAL_DIR = Path(__file__).resolve().parents[2] / "eval"
CORPUS_DIR = EVAL_DIR / "corpus"
QUERIES_PATH = EVAL_DIR / "queries.json"
BASELINE_PATH = EVAL_DIR / "baseline.json"


def evaluate(
    corpus_dir: Path = CORPUS_DIR,
    queries_path: Path = QUERIES_PATH,
    *,
    limit: int = 3,
) -> dict:
    queries = json.loads(queries_path.read_text(encoding="utf-8"))["queries"]

    with TemporaryDirectory() as tmp:
        repository = Repository(Path(tmp) / "eval.db")
        service = KnowledgeService(repository)

        document_ids: dict[str, str] = {}
        for path in sorted(corpus_dir.glob("*.md")):
            document = service.ingest(filename=path.name, data=path.read_bytes())
            document_ids[path.name] = document.id

        names = {doc_id: name for name, doc_id in document_ids.items()}
        rows: list[dict] = []
        hits = 0
        reciprocal_rank = 0.0
        citations_ok = 0
        citations_total = 0
        refusals = 0
        refusal_total = 0
        arabic_total = 0
        arabic_hits = 0

        for query in queries:
            expected = query["expected"]
            answer = service.answer(query["query"], limit=limit)
            results = service.search(query["query"], limit=max(limit, 10))

            ranked_documents: list[str] = []
            for citation in results:
                if citation.document_id not in ranked_documents:
                    ranked_documents.append(citation.document_id)
            top = ranked_documents[:limit]

            if expected is None:
                refusal_total += 1
                ok = answer.refused
                refusals += 1 if ok else 0
            else:
                expected_id = document_ids[expected]
                ok = expected_id in top
                hits += 1 if ok else 0
                if query.get("language") == "ar":
                    arabic_total += 1
                    arabic_hits += 1 if ok else 0
                rank = next(
                    (
                        index + 1
                        for index, document_id in enumerate(ranked_documents)
                        if document_id == expected_id
                    ),
                    None,
                )
                reciprocal_rank += 1 / rank if rank else 0.0
                for citation in answer.citations:
                    page_text = repository.get_page_text(
                        citation.document_id, citation.page
                    )
                    citations_total += 1
                    if (
                        page_text is not None
                        and page_text[citation.char_start : citation.char_end]
                        == citation.quote
                    ):
                        citations_ok += 1

            rows.append(
                {
                    "id": query["id"],
                    "query": query["query"],
                    "expected": expected,
                    "top": [names[document_id] for document_id in top],
                    "answered": not answer.refused,
                    "refusedReason": answer.reason,
                    "ok": ok,
                }
            )

        answerable = sum(1 for query in queries if query["expected"])
        metrics = {
            "queries": len(queries),
            "answerable": answerable,
            "recallAt3": round(hits / answerable, 3) if answerable else 0.0,
            "mrr": round(reciprocal_rank / answerable, 3) if answerable else 0.0,
            "citationSupport": (
                round(citations_ok / citations_total, 3) if citations_total else 0.0
            ),
            "refusalAccuracy": (
                round(refusals / refusal_total, 3) if refusal_total else 0.0
            ),
            "arabicQueries": arabic_total,
            "arabicRecallAt3": (
                round(arabic_hits / arabic_total, 3) if arabic_total else 0.0
            ),
        }
        repository.close()

    return {"metrics": metrics, "rows": rows}
