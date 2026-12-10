"""Document ingestion, passage retrieval, citations and refusals."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from nexus_api.kernel.config import Settings
from nexus_api.main import create_app

ARABIC_DOC = (
    "# الجزر الحرارية الحضرية\n\n"
    "بيانات عيّنة للاختبار فقط.\n\n"
    "تمتص الأسطح الصلبة مثل الأسفلت والخرسانة طاقة الشمس نهارًا ثم تعيد إطلاقها ليلًا. "
    "تخزين الأسفلت للحرارة يرفع درجة حرارة الهواء بعد غروب الشمس.\n\n"
    "تخفض الأشجار حرارة المدينة عبر التبخر والظل، وتقلل استهلاك الطاقة في المباني."
)


def build_pdf(pages: list[str]) -> bytes:
    """Build a minimal text PDF so the parser is tested without binary fixtures."""
    count = len(pages)
    font_id = 3 + 2 * count
    kids = " ".join(f"{3 + 2 * index} 0 R" for index in range(count))
    objects: list[bytes] = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {count} >>".encode(),
    ]
    for index, text in enumerate(pages):
        page_id = 3 + 2 * index
        content_id = page_id + 1
        escaped = text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
        objects.append(
            (
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 {font_id} 0 R >> >> "
                f"/Contents {content_id} 0 R >>"
            ).encode()
        )
        stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode()
        objects.append(
            b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream"
        )
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    out = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"

    xref_offset = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n"
    ).encode()
    return bytes(out)


def upload(client: TestClient, filename: str, data: bytes, mime: str = "text/markdown", **form):
    return client.post(
        "/v1/documents",
        files={"file": (filename, data, mime)},
        data=form or None,
    )


def test_text_document_is_searchable_and_cited(client) -> None:
    created = upload(client, "urban-heat-ar.md", ARABIC_DOC.encode("utf-8"))
    assert created.status_code == 201
    document = created.json()
    assert document["status"] == "ready"
    assert document["pageCount"] == 1
    assert document["mimeType"] == "text/markdown"

    listed = client.get("/v1/documents").json()
    assert [item["id"] for item in listed] == [document["id"]]

    results = client.get(
        "/v1/documents/search", params={"q": "تخزين الأسفلت للحرارة"}
    ).json()
    assert results
    citation = results[0]
    assert citation["documentId"] == document["id"]
    assert citation["page"] == 1
    assert ARABIC_DOC[citation["charStart"] : citation["charEnd"]] == citation["quote"]
    assert citation["score"] > 0

    answer = client.post(
        "/v1/documents/answer",
        json={"query": "لماذا ترتفع حرارة المدن ليلا"},
    ).json()
    assert answer["refused"] is False
    assert answer["kind"] == "extractive"
    assert answer["verification"]["status"] == "passed"
    assert 1 <= len(answer["citations"]) <= 3
    for item in answer["citations"]:
        assert ARABIC_DOC[item["charStart"] : item["charEnd"]] == item["quote"]


def test_query_without_diacritics_matches_normalized_text(client) -> None:
    upload(client, "urban-heat-ar.md", ARABIC_DOC.encode("utf-8"))
    # Taa-marbuta written as haa and no hamza: the index normalizes both sides.
    results = client.get(
        "/v1/documents/search", params={"q": "حراره المدينه ليلا"}
    ).json()
    assert results


def test_pdf_pages_and_ranges(client) -> None:
    pdf = build_pdf(
        [
            "Urban heat islands store solar energy in asphalt.",
            "Annual rainfall in the study area is 240 millimetres.",
        ]
    )
    created = upload(client, "rainfall.pdf", pdf, "application/pdf")
    assert created.status_code == 201, created.text
    document = created.json()
    assert document["pageCount"] == 2
    assert document["mimeType"] == "application/pdf"

    results = client.get("/v1/documents/search", params={"q": "rainfall 240"}).json()
    assert results
    citation = results[0]
    assert citation["page"] == 2
    assert "240" in citation["quote"]
    assert citation["charStart"] >= 0 and citation["charEnd"] > citation["charStart"]


def test_upload_validation(client, tmp_path: Path) -> None:
    assert upload(client, "notes.docx", b"PK\x03\x04").status_code == 400
    assert upload(client, "broken.pdf", b"not a pdf", "application/pdf").status_code == 422
    assert upload(client, "scan.pdf", build_pdf([""]), "application/pdf").status_code == 422
    assert upload(client, "empty.txt", b"   ").status_code == 422

    settings = Settings(db_path=tmp_path / "small.db", max_upload_bytes=16)
    with TestClient(
        create_app(settings),
        client=("127.0.0.1", 50000),
        headers={"Origin": "http://127.0.0.1:5173"},
    ) as small:
        response = small.post(
            "/v1/documents",
            files={"file": ("long.txt", b"x" * 32, "text/plain")},
        )
        assert response.status_code == 413


def test_refusals_are_explicit(client) -> None:
    empty = client.post("/v1/documents/answer", json={"query": "anything"}).json()
    assert empty["refused"] is True
    assert empty["reason"] == "no_documents"
    assert empty["citations"] == []
    assert empty["verification"]["status"] == "skipped"

    upload(client, "urban-heat-ar.md", ARABIC_DOC.encode("utf-8"))
    missing = client.post(
        "/v1/documents/answer", json={"query": "quantum entanglement"}
    ).json()
    assert missing["refused"] is True
    assert missing["reason"] == "no_match"


def test_document_scope_and_deletion(client) -> None:
    first = upload(client, "a.md", "First document about solar panels.".encode()).json()
    upload(client, "b.md", "Second document about desalination.".encode())

    scoped = client.get(
        f"/v1/documents/{first['id']}/passages", params={"q": "solar"}
    ).json()
    assert scoped
    assert all(item["documentId"] == first["id"] for item in scoped)

    assert client.delete(f"/v1/documents/{first['id']}").status_code == 204
    assert client.delete(f"/v1/documents/{first['id']}").status_code == 404
    assert client.get("/v1/documents/search", params={"q": "solar"}).json() == []


def test_project_scope_and_reset(client) -> None:
    project = client.post("/v1/projects", json={"name": "Sources"}).json()
    upload(client, "scoped.md", b"Scoped passage about rainfall.", project_id=project["id"])

    scoped = client.get("/v1/documents", params={"projectId": project["id"]}).json()
    assert len(scoped) == 1
    assert scoped[0]["projectId"] == project["id"]

    assert client.request("DELETE", "/v1/data", json={"confirm": True}).status_code == 204
    assert client.get("/v1/documents").json() == []
    answer = client.post("/v1/documents/answer", json={"query": "rainfall"}).json()
    assert answer["reason"] == "no_documents"
