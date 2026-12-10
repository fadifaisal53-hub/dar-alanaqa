"""Shared helpers for provider-backed generation with bounded context."""

from __future__ import annotations

import json
import re
from typing import Any


def provider_configured(provider: Any) -> bool:
    return provider is not None and bool(getattr(provider, "configured", False))


def chat(provider: Any, messages: list[dict[str, str]], *, timeout: float | None = None) -> str:
    return provider.chat(messages, timeout=timeout) if timeout is not None else provider.chat(messages)


def extract_json(text: str) -> Any:
    """Best-effort JSON extraction from a model response."""
    text = text.strip()
    # Try direct parse first.
    try:
        return json.loads(text)
    except (json.JSONDecodeError, ValueError):
        pass
    # Fenced code block.
    match = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL | re.IGNORECASE)
    if match:
        try:
            return json.loads(match.group(1).strip())
        except (json.JSONDecodeError, ValueError):
            pass
    # First {...} or [...] block.
    for opener, closer in (("{", "}"), ("[", "]")):
        start = text.find(opener)
        end = text.rfind(closer)
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(text[start : end + 1])
            except (json.JSONDecodeError, ValueError):
                continue
    return None


def bounded_passages(chunks: list[dict[str, Any]], *, max_chars: int = 12000) -> str:
    parts: list[str] = []
    total = 0
    for chunk in chunks:
        piece = f"[page {chunk.get('page')}] {chunk.get('text', '')}"
        if total + len(piece) > max_chars:
            break
        parts.append(piece)
        total += len(piece)
    return "\n\n".join(parts)


def citations_from_chunks(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for c in chunks:
        out.append(
            {
                "chunk_id": c.get("chunk_id") or c.get("id"),
                "document_id": c.get("document_id"),
                "document_title": c.get("document_title"),
                "page": c.get("page"),
                "char_start": c.get("char_start"),
                "char_end": c.get("char_end"),
                "quote": c.get("text"),
                "score": c.get("score", 0.0),
            }
        )
    return out