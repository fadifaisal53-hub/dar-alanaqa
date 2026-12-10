"""PDF ingestion: limits, admission control, worker isolation, atomicity."""

from __future__ import annotations

import pytest

from nexus_api.kernel.errors import NexusError
from nexus_api.knowledge.extract import has_pdf_signature
from nexus_api.knowledge.limits import PdfLimits
from nexus_api.knowledge.pdf_pool import PdfPool, enforcement_status
from nexus_api.knowledge.pdf_worker import parse_pdf

from test_documents import build_pdf


def _limits(**overrides) -> dict:
    values = PdfLimits().as_dict()
    values.update(overrides)
    return values


def test_pdf_signature_is_found_within_the_first_1024_bytes() -> None:
    assert has_pdf_signature(b"%PDF-1.7 rest")
    assert has_pdf_signature(b"junk" + b"%PDF-1.7")
    assert not has_pdf_signature(b"x" * 2000 + b"%PDF-1.7")


def test_missing_signature_is_rejected_before_parsing() -> None:
    result = parse_pdf(b"not a pdf", "x.pdf", _limits())
    assert result["ok"] is False
    assert result["code"] == "parse_failed"
    assert "1024" in result["detail"]


def test_page_limit_is_enforced() -> None:
    data = build_pdf(["one", "two", "three"])
    result = parse_pdf(data, "x.pdf", _limits(max_pages=2))
    assert result["ok"] is False
    assert "limit is 2" in result["detail"]


def test_per_page_character_limit_is_enforced() -> None:
    data = build_pdf(["x" * 200])
    result = parse_pdf(data, "x.pdf", _limits(max_chars_per_page=50))
    assert result["ok"] is False
    assert "per-page limit" in result["detail"]


def test_total_character_limit_is_enforced() -> None:
    data = build_pdf(["y" * 300, "z" * 300])
    result = parse_pdf(data, "x.pdf", _limits(max_total_chars=400))
    assert result["ok"] is False
    assert "total extracted text limit" in result["detail"]


def test_empty_page_pdf_is_rejected() -> None:
    data = build_pdf([""])
    result = parse_pdf(data, "x.pdf", _limits())
    assert result["ok"] is False
    assert "no text layer" in result["detail"]


def test_worker_returns_structured_pages() -> None:
    data = build_pdf(["Alpha", "Beta"])
    result = parse_pdf(data, "ok.pdf", _limits())
    assert result["ok"] is True
    assert [page for page, _ in result["pages"]] == [1, 2]
    assert "Alpha" in result["pages"][0][1]


def test_queue_saturation_reports_resource_busy() -> None:
    pool = PdfPool(PdfLimits(workers=1, queue_waiting=0))
    ticket = pool.reserve()
    try:
        with pytest.raises(NexusError) as exc:
            pool.reserve()
        assert exc.value.code == "resource_busy"
        assert exc.value.http_status == 429
    finally:
        ticket.release()
    pool.reserve().release()  # capacity is back


def test_timeout_stops_the_worker(monkeypatch: pytest.MonkeyPatch) -> None:
    pool = PdfPool(PdfLimits(workers=1, queue_waiting=1, timeout_seconds=0.01))
    monkeypatch.setattr("multiprocessing.connection.Connection.poll", lambda self, timeout=0: False)
    with pytest.raises(NexusError) as exc:
        pool._run(build_pdf(["Alpha"]), "slow.pdf")
    assert "took longer" in exc.value.detail


def test_worker_crash_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    pool = PdfPool(PdfLimits(workers=1, queue_waiting=1))

    class FakeConnection:
        def poll(self, timeout=0):
            return True

        def recv(self):
            raise EOFError

        def close(self):
            pass

    class FakeProcess:
        pid = 0

        def start(self):
            pass

        def is_alive(self):
            return False

        def join(self, timeout=None):
            pass

    class FakeContext:
        def Pipe(self, duplex=False):
            return FakeConnection(), FakeConnection()

        def Process(self, **kwargs):
            return FakeProcess()

    pool._context = FakeContext()
    with pytest.raises(NexusError) as exc:
        pool._run(b"%PDF-1.7", "crash.pdf")
    assert "worker stopped unexpectedly" in exc.value.detail


def test_enforcement_mode_is_reported_honestly() -> None:
    status = enforcement_status()
    assert status["mode"] in {"job_object", "monitored", "unavailable", "uninitialized"}
    if status["mode"] != "job_object":
        assert "best-effort" in status["detail"] or "no memory limit" in status["detail"]


def test_upload_rejects_bad_signature_and_keeps_no_record(client) -> None:
    response = client.post(
        "/v1/documents",
        files={"file": ("fake.pdf", b"%PDF-nope broken", "application/pdf")},
    )
    assert response.status_code == 422
    assert client.get("/v1/documents").json() == []


def test_ingestion_is_atomic_when_chunk_persist_fails(client, monkeypatch) -> None:
    def blow_up(text: str) -> str:
        raise RuntimeError("simulated chunk failure")

    monkeypatch.setattr("nexus_api.storage.repository.normalize", blow_up)
    with pytest.raises(RuntimeError):
        client.post(
            "/v1/documents",
            files={"file": ("a.md", b"# Title\n\nAlpha passage.", "text/markdown")},
        )
    assert client.get("/v1/documents").json() == []
    container = client.app.state.container
    assert container.repository.search_chunks("alpha", limit=5) == []


def test_chunk_limit_is_enforced(client) -> None:
    container = client.app.state.container
    container.knowledge._limits = PdfLimits(max_chunks=1)
    response = client.post(
        "/v1/documents",
        files={"file": ("big.md", ("word " * 400).encode(), "text/markdown")},
    )
    assert response.status_code == 422
    assert "limit is 1" in response.json()["error"]["detail"]
    assert client.get("/v1/documents").json() == []


def test_pdf_citation_offsets_resolve(client) -> None:
    response = client.post(
        "/v1/documents",
        files={"file": ("paper.pdf", build_pdf(["Urban heat islands raise city temperatures."]), "application/pdf")},
    )
    assert response.status_code == 201
    body = client.post("/v1/documents/answer", json={"query": "urban heat"}).json()
    assert body["refused"] is False
    for citation in body["citations"]:
        document = client.get(f"/v1/documents/{citation['documentId']}").json()
        assert document["status"] == "ready"
        assert citation["quote"]
    assert body["verification"]["status"] == "passed"


def test_arabic_markdown_citation_offsets_resolve(client) -> None:
    response = client.post(
        "/v1/documents",
        files={
            "file": (
                "ar.md",
                "الحرارة في المدينة ترتفع صيفا. الجزر الحرارية تؤثر على الطاقة.".encode("utf-8"),
                "text/markdown",
            )
        },
    )
    assert response.status_code == 201
    body = client.post("/v1/documents/answer", json={"query": "الحرارة المدينة"}).json()
    assert body["refused"] is False
    assert body["verification"]["status"] == "passed"


def test_queue_full_upload_returns_429(client) -> None:
    pool = PdfPool(PdfLimits(workers=1, queue_waiting=0))
    client.app.state.container.knowledge._pdf_pool = pool
    ticket = pool.reserve()
    try:
        response = client.post(
            "/v1/documents",
            files={"file": ("a.pdf", build_pdf(["Alpha"]), "application/pdf")},
        )
    finally:
        ticket.release()
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "resource_busy"
    assert client.get("/v1/documents").json() == []


def test_limits_reject_unbounded_environment_values(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("NEXUS_PDF_WORKERS", "999")
    with pytest.raises(ValueError):
        PdfLimits.from_env()
    monkeypatch.setenv("NEXUS_PDF_WORKERS", "2")
    monkeypatch.setenv("NEXUS_PDF_TIMEOUT_SECONDS", "0")
    with pytest.raises(ValueError):
        PdfLimits.from_env()
