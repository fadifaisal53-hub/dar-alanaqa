"""Provider adapter, destination policy and synthesized answers."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from nexus_api.kernel.errors import NexusError
from nexus_api.knowledge.retrieval import _split_sentences
from nexus_api.providers.client import ProviderClient
from nexus_api.providers.config import ProviderConfig, ProviderTrust


def _client(base: str, port: int, key: str | None = None) -> ProviderClient:
    return ProviderClient(
        ProviderConfig(
            url=base,
            model="m",
            api_key=key,
            timeout_seconds=5,
            trust=ProviderTrust(local_ports=(port,)),
        )
    )


def test_provider_health_ok_lists_models(provider_server) -> None:
    base, state, port = provider_server
    client = _client(base, port, key="test-key")
    desc = client.descriptor()
    assert desc.configured is True
    assert desc.health == "ok"
    assert [m["id"] for m in desc.models] == ["m1", "m2"]
    assert state["requests"][0]["authorization"] == "Bearer test-key"


def test_provider_chat_returns_content(provider_server) -> None:
    base, state, port = provider_server
    client = _client(base, port)
    assert client.chat([{"role": "user", "content": "hi"}]) == "Hello from model [1]."
    assert state["requests"][0]["path"] == "/v1/chat/completions"


def test_provider_redirect_is_refused_and_leaks_no_key(provider_server) -> None:
    base, state, port = provider_server
    state["redirect"] = f"{base}/steal"
    client = _client(base, port, key="test-key")
    with pytest.raises(NexusError) as exc:
        client.chat([{"role": "user", "content": "hi"}])
    assert exc.value.code == "provider_unreachable"
    assert "redirect" in exc.value.detail
    # No request reached the redirect target, so the key never followed it.
    assert all(item["path"] != "/steal" for item in state["requests"])


def test_provider_unconfigured_raises() -> None:
    client = ProviderClient(ProviderConfig(url=None, model="m", api_key=None, timeout_seconds=5))
    with pytest.raises(NexusError) as exc:
        client.chat([{"role": "user", "content": "hi"}])
    assert exc.value.code == "provider_unconfigured"


def test_synthesized_answer_requires_provider(client: TestClient) -> None:
    upload = client.post(
        "/v1/documents",
        files={"file": ("a.md", b"Alpha passage about solar panels.", "text/markdown")},
    )
    assert upload.status_code == 201
    response = client.post(
        "/v1/documents/answer/synthesized", json={"query": "solar panels"}
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_unconfigured"


class _FakeProvider:
    configured = True

    def chat(self, messages, *, temperature=0.2, max_tokens=512):
        return "Solar panels convert sunlight [1]."

    def descriptor(self):
        from nexus_api.kernel.models import ProviderDescriptor

        return ProviderDescriptor(
            id="fake",
            label="fake",
            kind="mock",
            health="ok",
            configured=True,
            models=[],
        )


def test_synthesized_answer_with_provider(client: TestClient) -> None:
    upload = client.post(
        "/v1/documents",
        files={"file": ("a.md", b"Alpha passage about solar panels.", "text/markdown")},
    )
    assert upload.status_code == 201

    container = client.app.state.container
    container.knowledge._provider = _FakeProvider()

    response = client.post(
        "/v1/documents/answer/synthesized", json={"query": "solar panels"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["kind"] == "synthesized"
    assert body["refused"] is False
    assert body["answer"] == "Solar panels convert sunlight [1]."
    assert len(body["citations"]) >= 1
    assert body["verification"]["status"] == "passed"
    assert "generated_content" in body["verification"]["notVerified"]


def test_synthesized_answer_flags_unsupported(client: TestClient) -> None:
    upload = client.post(
        "/v1/documents",
        files={"file": ("a.md", b"Alpha passage about solar panels.", "text/markdown")},
    )
    assert upload.status_code == 201

    class _FakeProvider2:
        configured = True

        def chat(self, messages, *, temperature=0.2, max_tokens=512):
            return "Solar panels convert sunlight [1]. Bananas grow on trees."

        def descriptor(self):
            from nexus_api.kernel.models import ProviderDescriptor

            return ProviderDescriptor(
                id="fake2",
                label="fake2",
                kind="mock",
                health="ok",
                configured=True,
                models=[],
            )

    container = client.app.state.container
    container.knowledge._provider = _FakeProvider2()

    response = client.post(
        "/v1/documents/answer/synthesized", json={"query": "solar panels"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["verification"]["status"] == "failed"  # faithfulness failed
    assert any("Bananas" in u for u in body["unsupported"])
    checks = {c["id"]: c for c in body["verification"]["checks"]}
    assert checks["faithfulness"]["status"] == "failed"


def test_split_sentences_keeps_common_abbreviations() -> None:
    assert _split_sentences("The project lead for NX-9 is Dr. Salma Haddad [1].") == [
        "The project lead for NX-9 is Dr. Salma Haddad [1]."
    ]
    assert _split_sentences(
        "Use the main mirror, e.g. the primary mirror [1]. It is cooled by nitrogen [2]."
    ) == [
        "Use the main mirror, e.g. the primary mirror [1].",
        "It is cooled by nitrogen [2].",
    ]
    # A real sentence boundary still splits.
    assert _split_sentences("The mirror is 4.2 metres [1]. Bananas grow on trees.") == [
        "The mirror is 4.2 metres [1].",
        "Bananas grow on trees.",
    ]


def test_synthesized_answer_passes_with_title_abbreviation(client: TestClient) -> None:
    upload = client.post(
        "/v1/documents",
        files={
            "file": (
                "a.md",
                b"Alpha passage about the NX-9 project and its leader Dr. Salma Haddad.",
                "text/markdown",
            )
        },
    )
    assert upload.status_code == 201

    class _TitleProvider:
        configured = True

        def chat(self, messages, *, temperature=0.2, max_tokens=512):
            return "The project lead for NX-9 is Dr. Salma Haddad [1]."

        def descriptor(self):
            return _FakeProvider().descriptor()

    container = client.app.state.container
    container.knowledge._provider = _TitleProvider()

    response = client.post(
        "/v1/documents/answer/synthesized",
        json={"query": "leader of the NX-9 project"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["verification"]["status"] == "passed"
    assert body["unsupported"] == []


def test_unsupported_sentence_next_to_abbreviation_still_fails(
    client: TestClient,
) -> None:
    upload = client.post(
        "/v1/documents",
        files={
            "file": (
                "a.md",
                b"The NX-9 primary mirror is 4.2 metres wide and uses a liquid nitrogen loop.",
                "text/markdown",
            )
        },
    )
    assert upload.status_code == 201

    class _AbbreviationAndNoiseProvider:
        configured = True

        def chat(self, messages, *, temperature=0.2, max_tokens=512):
            return (
                "The mirror, e.g. the primary mirror, is 4.2 metres wide [1]. "
                "Bananas grow on trees."
            )

        def descriptor(self):
            return _FakeProvider().descriptor()

    container = client.app.state.container
    container.knowledge._provider = _AbbreviationAndNoiseProvider()

    response = client.post(
        "/v1/documents/answer/synthesized", json={"query": "primary mirror width"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["verification"]["status"] == "failed"
    assert body["unsupported"] == ["Bananas grow on trees."]
    checks = {c["id"]: c for c in body["verification"]["checks"]}
    assert checks["faithfulness"]["status"] == "failed"
