"""Ollama compatibility tests (skipped when the service is unavailable)."""

from __future__ import annotations

import socket

import pytest

from nexus_api.kernel.errors import NexusError
from nexus_api.providers.client import ProviderClient
from nexus_api.providers.config import ProviderConfig, ProviderTrust


def _ollama_available() -> bool:
    try:
        with socket.create_connection(("127.0.0.1", 11434), timeout=2):
            return True
    except OSError:
        return False


pytestmark = pytest.mark.skipif(not _ollama_available(), reason="Ollama not available")


def _client(model: str = "gemma4:12b", port: int = 11434, timeout: float = 120):
    return ProviderClient(
        ProviderConfig(
            url=f"http://127.0.0.1:{port}",
            model=model,
            api_key=None,
            timeout_seconds=timeout,
            trust=ProviderTrust(local_ports=(port,)),
        )
    )


def test_ollama_model_discovery() -> None:
    client = _client()
    desc = client.descriptor()
    assert desc.health == "ok"
    assert desc.configured is True
    ids = [m["id"] for m in desc.models]
    assert "gemma4:12b" in ids


def test_ollama_normal_chat() -> None:
    client = _client()
    content = client.chat([{"role": "user", "content": "Reply with the single word: hello"}])
    assert isinstance(content, str)
    assert content.strip()


def test_ollama_arabic_input_and_output() -> None:
    client = _client()
    content = client.chat([{"role": "user", "content": "أجب بكلمة واحدة: ما عاصمة فرنسا؟"}])
    assert isinstance(content, str)
    assert content.strip()
    assert any("\u0600" <= ch <= "\u06ff" for ch in content)


def test_ollama_invalid_model() -> None:
    client = _client(model="definitely-not-a-model:latest", timeout=30)
    with pytest.raises(NexusError) as exc:
        client.chat([{"role": "user", "content": "hi"}])
    assert exc.value.code in {"provider_unreachable", "provider_unauthorized"}


def test_ollama_unavailable_behavior() -> None:
    client = _client(port=11435, timeout=5)
    with pytest.raises(NexusError):
        client.chat([{"role": "user", "content": "hi"}])


def test_ollama_recovery_after_available() -> None:
    # First call to a bad port fails.
    bad = _client(port=11435, timeout=5)
    with pytest.raises(NexusError):
        bad.chat([{"role": "user", "content": "hi"}])
    # Then a good client succeeds.
    good = _client()
    content = good.chat([{"role": "user", "content": "Reply with the single word: ok"}])
    assert content.strip()