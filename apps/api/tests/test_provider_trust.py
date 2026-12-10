"""Provider destination policy: URL shape, trust categories, DNS answers, pinning."""

from __future__ import annotations

import pytest

import httpcore

from nexus_api.kernel.errors import NexusError
from nexus_api.providers import trust
from nexus_api.providers.transport import PinnedNetworkBackend, PinnedTransport
from nexus_api.providers.trust import (
    TrustPolicy,
    classify_address,
    normalize_host_list,
    parse_endpoint,
    resolve_and_validate,
)


def _reject(url: str, policy: TrustPolicy | None = None) -> str:
    with pytest.raises(NexusError) as exc:
        resolve_and_validate(parse_endpoint(url), policy or TrustPolicy())
    return exc.value.detail


def test_supported_schemes_only() -> None:
    for url in ("file:///etc/passwd", "ftp://example.test/x", "gopher://x", "ws://x"):
        parse = None
        with pytest.raises(NexusError):
            parse = parse_endpoint(url)
        assert parse is None


def test_userinfo_fragment_query_and_missing_scheme_are_rejected() -> None:
    for url in (
        "http://user:pass@127.0.0.1:11434",
        "http://127.0.0.1:11434/#frag",
        "http://127.0.0.1:11434/?x=1",
        "127.0.0.1:11434",
    ):
        with pytest.raises(NexusError):
            parse_endpoint(url)


def test_invalid_ports_and_overlong_urls_are_rejected() -> None:
    with pytest.raises(NexusError):
        parse_endpoint("http://127.0.0.1:99999")
    with pytest.raises(NexusError):
        parse_endpoint("http://127.0.0.1:0")
    with pytest.raises(NexusError):
        parse_endpoint("http://" + "a" * 3000)


def test_invalid_idna_host_is_rejected() -> None:
    with pytest.raises(NexusError):
        parse_endpoint("http://exa mple.test")
    with pytest.raises(NexusError):
        parse_endpoint("http://-bad.test")


def test_canonical_endpoint_and_fingerprint() -> None:
    endpoint = parse_endpoint("HTTP://LocalHost:11434/v1/")
    assert endpoint.scheme == "http"
    assert endpoint.host == "localhost"
    assert endpoint.port == 11434
    assert endpoint.path == "/v1"
    assert endpoint.fingerprint == parse_endpoint("http://localhost:11434/v1").fingerprint
    assert endpoint.fingerprint != parse_endpoint("http://localhost:11435/v1").fingerprint


def test_loopback_default_port_is_allowed() -> None:
    target = resolve_and_validate(parse_endpoint("http://127.0.0.1:11434"), TrustPolicy())
    assert target.category == "loopback"
    assert "127.0.0.1" in target.addresses


def test_unapproved_local_port_is_rejected() -> None:
    detail = _reject("http://127.0.0.1:11500")
    assert "not approved" in detail
    assert "11434" in detail


def test_approved_local_port_is_allowed() -> None:
    policy = TrustPolicy(approved_local_ports=frozenset({11500}))
    target = resolve_and_validate(parse_endpoint("http://127.0.0.1:11500"), policy)
    assert target.category == "loopback"


def test_ipv6_loopback_is_allowed() -> None:
    target = resolve_and_validate(parse_endpoint("http://[::1]:11434"), TrustPolicy())
    assert target.category == "loopback"


def test_ipv4_mapped_private_address_is_not_loopback() -> None:
    assert classify_address("::ffff:127.0.0.1") == "loopback"
    assert classify_address("::ffff:192.168.1.5") == "private"
    detail = _reject("http://[::ffff:192.168.1.5]:11434")
    assert "private" in detail


def test_private_network_requires_approval() -> None:
    for url in ("http://192.168.1.50:11434", "http://10.0.0.5:8000", "http://100.64.0.9:80"):
        detail = _reject(url)
        assert "private" in detail
    approved = TrustPolicy(allow_private=True)
    assert resolve_and_validate(parse_endpoint("http://192.168.1.50:11434"), approved).category == "private"


def test_public_http_is_rejected() -> None:
    detail = _reject("http://93.184.216.34:443")
    assert "https" in detail


def test_public_https_requires_allowlisting() -> None:
    detail = _reject("https://93.184.216.34")
    assert "allowlist" in detail
    policy = TrustPolicy(allowed_public_hosts=frozenset({"93.184.216.34"}))
    assert resolve_and_validate(parse_endpoint("https://93.184.216.34"), policy).category == "public"


def test_dns_mixed_answers_are_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        trust, "resolve_host", lambda host, port: ["127.0.0.1", "93.184.216.34"]
    )
    detail = _reject("http://provider.test:11434")
    assert "mix" in detail


def test_dns_answers_are_all_checked(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(trust, "resolve_host", lambda host, port: ["192.168.1.4", "127.0.0.1"])
    with pytest.raises(NexusError):
        resolve_and_validate(parse_endpoint("http://provider.test:11434"), TrustPolicy())


def test_hostname_resolving_to_public_is_blocked_for_local_port(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(trust, "resolve_host", lambda host, port: ["93.184.216.34"])
    with pytest.raises(NexusError):
        resolve_and_validate(parse_endpoint("http://localhost:11434"), TrustPolicy())


def test_empty_dns_answer_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(trust, "resolve_host", lambda host, port: [])
    with pytest.raises(NexusError):
        resolve_and_validate(parse_endpoint("http://provider.test:11434"), TrustPolicy())


def test_allowlist_normalization() -> None:
    assert normalize_host_list([" Example.COM ", "example.com", ""]) == ("example.com",)
    with pytest.raises(NexusError):
        normalize_host_list(["bad host"])


def test_pinned_backend_connects_to_the_validated_address(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[str, int]] = []

    def fake_connect(self, host, port, timeout=None, local_address=None, socket_options=None):
        calls.append((host, port))
        return object()

    monkeypatch.setattr(httpcore.SyncBackend, "connect_tcp", fake_connect)
    backend = PinnedNetworkBackend(["198.51.100.7"], port=8443)
    backend.connect_tcp("provider.example", 8443)
    assert calls == [("198.51.100.7", 8443)]


def test_pinned_backend_tries_each_validated_address(monkeypatch: pytest.MonkeyPatch) -> None:
    attempts: list[str] = []

    def flaky_connect(self, host, port, timeout=None, local_address=None, socket_options=None):
        attempts.append(host)
        if host == "198.51.100.7":
            raise OSError("unreachable")
        return object()

    monkeypatch.setattr(httpcore.SyncBackend, "connect_tcp", flaky_connect)
    backend = PinnedNetworkBackend(["198.51.100.7", "198.51.100.8"], port=443)
    backend.connect_tcp("provider.example", 443)
    assert attempts == ["198.51.100.7", "198.51.100.8"]
    assert backend.connected_address == "198.51.100.8"


def test_transport_uses_the_original_host_for_sni(provider_server) -> None:
    base, state, port = provider_server
    endpoint = parse_endpoint(base)
    target = resolve_and_validate(
        endpoint, TrustPolicy(approved_local_ports=frozenset({port}))
    )
    transport = PinnedTransport(target=target, timeout=5)
    try:
        assert transport.target.endpoint.host == "127.0.0.1"
        assert transport.backend.port == port
    finally:
        transport.close()
