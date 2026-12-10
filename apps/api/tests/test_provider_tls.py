"""Provider TLS regression tests: local controlled certificates and servers only."""

from __future__ import annotations

import socket
import ssl
import threading
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import tempfile

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

from nexus_api.kernel.errors import NexusError
from nexus_api.providers import transport
from nexus_api.providers.transport import PinnedTransport, build_client
from nexus_api.providers.trust import TrustPolicy, parse_endpoint, resolve_and_validate


def _key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def _name(cn: str):
    return x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, cn)])


def _make_ca():
    key = _key()
    subject = issuer = _name("NEXUS Test CA")
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(datetime.now(timezone.utc) - timedelta(days=1))
        .not_valid_after(datetime.now(timezone.utc) + timedelta(days=365))
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .add_extension(x509.KeyUsage(digital_signature=True, key_encipherment=False, content_commitment=False, data_encipherment=False, key_agreement=False, key_cert_sign=True, crl_sign=True, encipher_only=False, decipher_only=False), critical=True)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
        .sign(key, hashes.SHA256())
    )
    return key, cert


def _make_server_cert(ca_key, ca_cert, cn: str, *, expired: bool = False, self_signed: bool = False):
    key = _key()
    issuer = ca_cert.subject if not self_signed else _name(cn)
    issuer_key = ca_key if not self_signed else key
    not_before = datetime.now(timezone.utc) - timedelta(days=2)
    if expired:
        not_after = datetime.now(timezone.utc) - timedelta(days=1)
    else:
        not_after = datetime.now(timezone.utc) + timedelta(days=365)
    san = x509.SubjectAlternativeName([x509.DNSName(cn), x509.IPAddress(__import__("ipaddress").ip_address("127.0.0.1"))])
    cert = (
        x509.CertificateBuilder()
        .subject_name(_name(cn))
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(not_before)
        .not_valid_after(not_after)
        .add_extension(san, critical=False)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key() if not self_signed else key.public_key()), critical=False)
        .sign(issuer_key, hashes.SHA256())
    )
    return key, cert


def _pem(cert):
    return cert.public_bytes(serialization.Encoding.PEM)


def _key_pem(key):
    return key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.TraditionalOpenSSL,
        serialization.NoEncryption(),
    )


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        return

    def do_GET(self):
        self.server.state["requests"].append({"path": self.path, "authorization": self.headers.get("Authorization")})
        body = b'{"ok": true}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def _start_https_server(server_cert_pem, server_key_pem):
    state = {"requests": []}
    handler = type("H", (_Handler,), {})
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    httpd.state = state
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(
        certfile=_write_temp(server_cert_pem),
        keyfile=_write_temp(server_key_pem),
    )
    httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    port = httpd.server_address[1]
    return port, httpd, thread, state


def _write_temp(data: bytes) -> str:
    fd, path = tempfile.mkstemp()
    import os

    with os.fdopen(fd, "wb") as f:
        f.write(data)
    return path


@pytest.fixture()
def ca():
    key, cert = _make_ca()
    return key, cert


@pytest.fixture()
def ca_file(ca):
    key, cert = ca
    path = _write_temp(_pem(cert))
    return path


def _trust_policy(port):
    return TrustPolicy(approved_local_ports=frozenset({port}))


def _make_target(port, host="localhost"):
    endpoint = parse_endpoint(f"https://{host}:{port}")
    target = resolve_and_validate(endpoint, _trust_policy(port))
    return target


def test_tls_valid_cert_matching_hostname(ca):
    ca_key, ca_cert = ca
    srv_key, srv_cert = _make_server_cert(ca_key, ca_cert, "localhost")
    port, httpd, thread, state = _start_https_server(_pem(srv_cert), _key_pem(srv_key))
    ca_path = _write_temp(_pem(ca_cert))
    # monkeypatch certifi.where to trust our CA
    transport.certifi = type("C", (), {"where": lambda: ca_path})
    try:
        target = _make_target(port)
        tr = PinnedTransport(target=target, timeout=5)
        try:
            assert tr.target.endpoint.host == "localhost"
            # perform a request via httpx client
            with build_client(target, timeout=5) as client:
                # patch context CA by monkeypatching create_default_context already used in transport? transport created context in __post_init__ using certifi.where at that time (patched)
                resp = client.get(f"https://localhost:{port}/")
                assert resp.status_code == 200
                assert state["requests"]
        finally:
            tr.close()
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


def test_tls_self_signed_rejected(ca):
    ca_key, ca_cert = ca
    # self-signed server cert not issued by CA
    srv_key, srv_cert = _make_server_cert(ca_key, ca_cert, "localhost", self_signed=True)
    port, httpd, thread, state = _start_https_server(_pem(srv_cert), _key_pem(srv_key))
    ca_path = _write_temp(_pem(ca_cert))
    transport.certifi = type("C", (), {"where": lambda: ca_path})
    try:
        target = _make_target(port)
        with build_client(target, timeout=5) as client:
            with pytest.raises(NexusError) as exc:
                client.get(f"https://localhost:{port}/")
            assert exc.value.code == "provider_unreachable"
        assert state["requests"] == []
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


def test_tls_expired_cert_rejected(ca):
    ca_key, ca_cert = ca
    srv_key, srv_cert = _make_server_cert(ca_key, ca_cert, "localhost", expired=True)
    port, httpd, thread, state = _start_https_server(_pem(srv_cert), _key_pem(srv_key))
    ca_path = _write_temp(_pem(ca_cert))
    transport.certifi = type("C", (), {"where": lambda: ca_path})
    try:
        target = _make_target(port)
        with build_client(target, timeout=5) as client:
            with pytest.raises(NexusError) as exc:
                client.get(f"https://localhost:{port}/")
            assert exc.value.code == "provider_unreachable"
        assert state["requests"] == []
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


def test_tls_hostname_mismatch_rejected(ca):
    ca_key, ca_cert = ca
    # cert for a different hostname
    srv_key, srv_cert = _make_server_cert(ca_key, ca_cert, "other.example")
    port, httpd, thread, state = _start_https_server(_pem(srv_cert), _key_pem(srv_key))
    ca_path = _write_temp(_pem(ca_cert))
    transport.certifi = type("C", (), {"where": lambda: ca_path})
    try:
        # endpoint hostname localhost, but cert is for other.example
        target = _make_target(port, host="localhost")
        with build_client(target, timeout=5) as client:
            with pytest.raises(NexusError) as exc:
                client.get(f"https://localhost:{port}/")
            assert exc.value.code == "provider_unreachable"
        assert state["requests"] == []
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


def test_tls_no_authorization_header_after_failure(ca):
    ca_key, ca_cert = ca
    srv_key, srv_cert = _make_server_cert(ca_key, ca_cert, "localhost", self_signed=True)
    port, httpd, thread, state = _start_https_server(_pem(srv_cert), _key_pem(srv_key))
    ca_path = _write_temp(_pem(ca_cert))
    transport.certifi = type("C", (), {"where": lambda: ca_path})
    try:
        target = _make_target(port)
        # client with Authorization header
        with build_client(target, timeout=5) as client:
            try:
                client.get(f"https://localhost:{port}/", headers={"Authorization": "Bearer secret-token"})
            except NexusError:
                pass
        # TLS failed before HTTP: no request recorded, and no auth header leaked
        assert state["requests"] == []
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


def test_tls_original_hostname_retained_for_verification(ca):
    ca_key, ca_cert = ca
    srv_key, srv_cert = _make_server_cert(ca_key, ca_cert, "localhost")
    port, httpd, thread, state = _start_https_server(_pem(srv_cert), _key_pem(srv_key))
    ca_path = _write_temp(_pem(ca_cert))
    transport.certifi = type("C", (), {"where": lambda: ca_path})
    try:
        target = _make_target(port)
        tr = PinnedTransport(target=target, timeout=5)
        try:
            assert tr.target.endpoint.host == "localhost"
        finally:
            tr.close()
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


def test_tls_validated_ip_used_for_tcp_connection(ca, monkeypatch):
    ca_key, ca_cert = ca
    srv_key, srv_cert = _make_server_cert(ca_key, ca_cert, "localhost")
    port, httpd, thread, state = _start_https_server(_pem(srv_cert), _key_pem(srv_key))
    ca_path = _write_temp(_pem(ca_cert))
    transport.certifi = type("C", (), {"where": lambda: ca_path})
    # force resolution to a validated IP
    monkeypatch.setattr("nexus_api.providers.trust.resolve_host", lambda host, port: ["127.0.0.1"])
    try:
        target = _make_target(port)
        import httpx

        tr = PinnedTransport(target=target, timeout=5)
        try:
            with httpx.Client(transport=tr, timeout=5, follow_redirects=False, trust_env=False) as client:
                client.get(f"https://localhost:{port}/")
            assert tr.backend.connected_address == "127.0.0.1"
        finally:
            tr.close()
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


def test_tls_redirect_refusal_still_works(ca):
    ca_key, ca_cert = ca
    srv_key, srv_cert = _make_server_cert(ca_key, ca_cert, "localhost")
    port, httpd, thread, state = _start_https_server(_pem(srv_cert), _key_pem(srv_key))
    # make handler redirect /redirect -> /secret
    original_do_GET = _Handler.do_GET

    def do_GET(self):
        if self.path == "/redirect":
            self.server.state["requests"].append({"path": self.path, "authorization": self.headers.get("Authorization")})
            self.send_response(302)
            self.send_header("Location", f"https://localhost:{port}/secret")
            self.send_header("Content-Length", "0")
            self.send_header("Connection", "close")
            self.end_headers()
            return
        self.server.state["requests"].append({"path": self.path, "authorization": self.headers.get("Authorization")})
        body = b'{"ok": true}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    _Handler.do_GET = do_GET
    ca_path = _write_temp(_pem(ca_cert))
    transport.certifi = type("C", (), {"where": lambda: ca_path})
    try:
        target = _make_target(port)
        with build_client(target, timeout=5) as client:
            resp = client.get(f"https://localhost:{port}/redirect")
            assert resp.status_code == 302
        paths = [r["path"] for r in state["requests"]]
        assert paths == ["/redirect"]
    finally:
        _Handler.do_GET = original_do_GET
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)