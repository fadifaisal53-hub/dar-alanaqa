"""PDF parsing worker. Runs in its own process with no database or network access.

The parent sends bytes and limits; this module returns a plain dict. It never
touches SQLite, provider settings or the filesystem.
"""

from __future__ import annotations

from io import BytesIO
from typing import Any

PDF_SIGNATURE_WINDOW = 1024


def has_pdf_signature(data: bytes) -> bool:
    window = data[:PDF_SIGNATURE_WINDOW]
    return b"%PDF-" in window


def parse_pdf(data: bytes, filename: str, limits: dict[str, Any]) -> dict[str, Any]:
    """Extract page text, enforcing page and character limits."""
    if not has_pdf_signature(data):
        return {
            "ok": False,
            "code": "parse_failed",
            "detail": f"{filename} is not a PDF (missing %PDF header in the first 1024 bytes)",
        }

    try:
        from pypdf import PdfReader
    except Exception:
        return {
            "ok": False,
            "code": "parse_failed",
            "detail": "the PDF parser is not available",
        }

    try:
        reader = PdfReader(BytesIO(data))
    except Exception:
        return {
            "ok": False,
            "code": "parse_failed",
            "detail": f"{filename} could not be opened as a PDF",
        }

    try:
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception:
                return {
                    "ok": False,
                    "code": "parse_failed",
                    "detail": f"{filename} is encrypted and cannot be read",
                }
            if reader.is_encrypted:
                return {
                    "ok": False,
                    "code": "parse_failed",
                    "detail": f"{filename} is encrypted and cannot be read",
                }
    except Exception:
        return {
            "ok": False,
            "code": "parse_failed",
            "detail": f"{filename} could not be opened as a PDF",
        }

    max_pages = int(limits.get("max_pages", 500))
    max_total = int(limits.get("max_total_chars", 5_000_000))
    max_page_chars = int(limits.get("max_chars_per_page", 100_000))

    try:
        page_count = len(reader.pages)
    except Exception:
        return {
            "ok": False,
            "code": "parse_failed",
            "detail": f"{filename} has no readable pages",
        }
    if page_count > max_pages:
        return {
            "ok": False,
            "code": "parse_failed",
            "detail": f"{filename} has {page_count} pages; the limit is {max_pages}",
        }
    if page_count == 0:
        return {
            "ok": False,
            "code": "parse_failed",
            "detail": f"{filename} has no pages",
        }

    pages: list[list[Any]] = []
    total_chars = 0
    for number, page in enumerate(reader.pages, start=1):
        try:
            text = page.extract_text() or ""
        except Exception:
            text = ""
        if len(text) > max_page_chars:
            return {
                "ok": False,
                "code": "parse_failed",
                "detail": (
                    f"{filename} page {number} has {len(text)} characters; "
                    f"the per-page limit is {max_page_chars}"
                ),
            }
        total_chars += len(text)
        if total_chars > max_total:
            return {
                "ok": False,
                "code": "parse_failed",
                "detail": (
                    f"{filename} exceeds the total extracted text limit of {max_total} characters"
                ),
            }
        pages.append([number, text])

    if not any(str(text).strip() for _, text in pages):
        return {
            "ok": False,
            "code": "parse_failed",
            "detail": f"{filename} has no text layer; scanned pages and OCR are not supported",
        }

    return {"ok": True, "pages": pages, "mime_type": "application/pdf"}


def _worker_entry(connection, data: bytes, filename: str, limits: dict[str, Any]) -> None:
    try:
        result = parse_pdf(data, filename, limits)
    except BaseException as exc:  # the worker must always answer or die
        result = {
            "ok": False,
            "code": "parse_failed",
            "detail": f"{filename} could not be parsed ({type(exc).__name__})",
        }
    try:
        connection.send(result)
    except Exception:
        pass
    finally:
        connection.close()
