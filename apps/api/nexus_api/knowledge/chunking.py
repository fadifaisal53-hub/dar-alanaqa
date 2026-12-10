"""Character-exact chunking that keeps page and source ranges."""

from __future__ import annotations

from dataclasses import dataclass

from .extract import PageText

CHUNK_CHARS = 900
CHUNK_OVERLAP = 150
_BREAKS = ("\n", " ", "،", ".", "؛", ",")


@dataclass(frozen=True)
class ChunkDraft:
    page: int
    char_start: int
    char_end: int
    text: str


def chunk_pages(
    pages: list[PageText],
    *,
    chunk_chars: int = CHUNK_CHARS,
    overlap: int = CHUNK_OVERLAP,
) -> list[ChunkDraft]:
    """Split each page into overlapping windows whose offsets address the page text."""
    drafts: list[ChunkDraft] = []
    for page in pages:
        text = page.text
        length = len(text)
        start = 0
        while start < length:
            end = min(length, start + chunk_chars)
            if end < length:
                window = text[start:end]
                cut = max(window.rfind(mark) for mark in _BREAKS)
                if cut >= chunk_chars // 2:
                    end = start + cut

            piece = text[start:end]
            leading = len(piece) - len(piece.lstrip())
            trailing = len(piece) - len(piece.rstrip())
            char_start = start + leading
            char_end = end - trailing
            if char_end > char_start:
                drafts.append(
                    ChunkDraft(
                        page=page.page,
                        char_start=char_start,
                        char_end=char_end,
                        text=text[char_start:char_end],
                    )
                )

            if end >= length:
                break
            start = max(end - overlap, start + 1)
    return drafts
