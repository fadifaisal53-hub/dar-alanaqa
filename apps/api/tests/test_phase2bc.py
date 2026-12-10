from __future__ import annotations

from apps.api.tests.test_documents import upload, ARABIC_DOC

ARABIC = ARABIC_DOC


def test_document_analyze_and_summary(client) -> None:
    created = upload(client, "urban-heat-ar.md", ARABIC.encode("utf-8"))
    assert created.status_code == 201
    doc_id = created.json()["id"]

    analyzed = client.post(f"/v1/documents/{doc_id}/analyze")
    assert analyzed.status_code == 200
    body = analyzed.json()
    assert body["document_id"] == doc_id
    assert "limitation" in body or "overview" in body

    summary = client.post(f"/v1/documents/{doc_id}/summary", json={"style": "short"})
    assert summary.status_code == 200
    assert summary.json()["document_id"] == doc_id

    concepts = client.post(f"/v1/documents/{doc_id}/concepts")
    assert concepts.status_code == 200

    qa = client.post("/v1/documents/qa", json={"query": "حرارة", "document_ids": [doc_id], "limit": 3})
    assert qa.status_code == 200


def test_study_flashcards_questions_exam(client) -> None:
    created = upload(client, "urban-heat-ar.md", ARABIC.encode("utf-8"))
    doc_id = created.json()["id"]

    gen = client.post(f"/v1/study/documents/{doc_id}/flashcards/generate?count=3", headers={"Origin": "http://127.0.0.1:5173"})
    # state-changing needs origin; client fixture already sends origin
    assert gen.status_code == 200
    cards = gen.json()["flashcards"]
    assert isinstance(cards, list)

    listed = client.get(f"/v1/study/documents/{doc_id}/flashcards").json()
    assert len(listed["flashcards"]) >= len(cards)

    if cards:
        fc_id = cards[0]["id"]
        rev = client.post(f"/v1/study/flashcards/{fc_id}/review", json={"confidence": 4})
        assert rev.status_code == 200

    qgen = client.post(f"/v1/study/documents/{doc_id}/questions/generate?question_type=mcq&count=2")
    assert qgen.status_code == 200

    exam = client.post(f"/v1/study/documents/{doc_id}/exam/generate?count=2")
    assert exam.status_code == 200
    exam_id = exam.json()["exam"]["id"]
    got = client.get(f"/v1/study/exams/{exam_id}")
    assert got.status_code == 200
    questions = got.json()["exam"]["questions"]
    answers = [{"question_id": q["id"], "answer": q["correct_answer"]} for q in questions]
    sub = client.post(f"/v1/study/exams/{exam_id}/submit", json={"answers": answers})
    assert sub.status_code == 200
    assert sub.json()["score"] == len(questions)

    gloss = client.post(f"/v1/study/documents/{doc_id}/glossary")
    assert gloss.status_code == 200
    plan = client.post(f"/v1/study/documents/{doc_id}/plan")
    assert plan.status_code == 200
    mm = client.post(f"/v1/study/documents/{doc_id}/mindmap")
    assert mm.status_code == 200

    stats = client.get("/v1/study/stats")
    assert stats.status_code == 200


def test_document_compare(client) -> None:
    a = upload(client, "a.md", "Solar panels generate electricity.".encode()).json()
    b = upload(client, "b.md", "Desalination uses electricity.".encode()).json()
    resp = client.post("/v1/documents/compare", json={"document_ids": [a["id"], b["id"]]})
    assert resp.status_code == 200


def test_engine_runner_document_and_study(client) -> None:
    created = upload(client, "x.md", "Hello world content.".encode())
    doc_id = created.json()["id"]
    r = client.post("/v1/engines/run", json={"engine": "document", "capability": "document_analysis", "input": {"document_id": doc_id}})
    assert r.status_code == 200
    r2 = client.post("/v1/engines/run", json={"engine": "study", "capability": "flashcard_generation", "input": {"document_id": doc_id, "count": 2}})
    assert r2.status_code == 200
    r3 = client.post("/v1/engines/run", json={"engine": "study", "capability": "study.stats", "input": {}})
    assert r3.status_code == 200