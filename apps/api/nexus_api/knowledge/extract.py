"""Page-level text extraction. PDF bytes are parsed by the isolated worker pool."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ..kernel.errors import NexusError

SUPPORTED_SUFFIXES = frozenset({".pdf", ".txt", ".md", ".markdown"})
PDF_SIGNATURE_WINDOW = 1024


@dataclass(frozen=True)
class PageText:
    page: int
    text: str


@dataclass(frozen=True)
class Extracted:
    pages: list[PageText]
    mime_type: str


def check_suffix(filename: str, locale: str = "en") -> str:
    """Return the supported suffix or raise; the single place that decides this."""
    suffix = Path(filename).suffix.lower()
    if suffix not in SUPPORTED_SUFFIXES:
        raise NexusError(
            "invalid_input",
            detail=f"unsupported file type {suffix or 'unknown'}; use PDF, Markdown or plain text",
            locale=locale,
        )
    return suffix


def has_pdf_signature(data: bytes) -> bool:
    """A PDF header may appear anywhere in the first 1024 bytes."""
    return b"%PDF-" in data[:PDF_SIGNATURE_WINDOW]


def extract(
    filename: str,
    data: bytes,
    *,
    pdf_pool: Any | None = None,
    reserved: bool = False,
) -> Extracted:
    suffix = check_suffix(filename)
    if suffix == ".pdf":
        if not has_pdf_signature(data):
            raise NexusError(
                "parse_failed",
                detail=f"{filename} is not a PDF (missing %PDF header in the first 1024 bytes)",
            )
        if pdf_pool is None:
            raise NexusError(
                "internal_error",
                detail="PDF parsing needs the isolated worker pool",
            )
        return pdf_pool.extract(data, filename, reserved=reserved)
    return _extract_text(data, suffix)


def _extract_text(data: bytes, suffix: str) -> Extracted:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = data.decode("cp1256")
        except UnicodeDecodeError as exc:
            raise NexusError(
                "parse_failed",
                detail="the file is not valid UTF-8 or Windows-1256 text",
            ) from exc

    if not text.strip():
        raise NexusError("parse_failed", detail="the file contains no text")

    mime = "text/markdown" if suffix in {".md", ".markdown"} else "text/plain"
    return Extracted(pages=[PageText(page=1, text=text)], mime_type=mime)
