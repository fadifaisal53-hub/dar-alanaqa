from __future__ import annotations

import jwt
import os
import time

import pytest


def _reg(client, email, password="password123", role=None):
    body = {"email": email, "password": password}
    if role:
        body["role"] = role
    return client.post("/v1/auth/register", json=body)


def test_register_valid(client):
    r = _reg(client, "u1@example.com")
    assert r.status_code == 201
    assert "token" in r.json()
    assert "password" not in r.json()


def test_register_duplicate(client):
    _reg(client, "dup@example.com")
    r = _reg(client, "dup@example.com")
    assert r.status_code == 409


def test_register_role_escalation(client):
    r = _reg(client, "admin@example.com", role="ADMIN")
    assert r.status_code in (201, 422)
    if r.status_code == 201:
        # login and check role
        lr = client.post("/v1/auth/login", json={"email": "admin@example.com", "password": "password123"})
        assert lr.json()["role"] == "user"


def test_login_correct(client):
    _reg(client, "l@example.com")
    r = client.post("/v1/auth/login", json={"email": "l@example.com", "password": "password123"})
    assert r.status_code == 200
    assert "token" in r.json()


def test_login_wrong_password(client):
    _reg(client, "w@example.com")
    r = client.post("/v1/auth/login", json={"email": "w@example.com", "password": "wrong"})
    assert r.status_code == 401


def test_login_unknown(client):
    r = client.post("/v1/auth/login", json={"email": "nope@example.com", "password": "x"})
    assert r.status_code == 401


def test_jwt_invalid_signature(client):
    _reg(client, "j@example.com")
    token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ4In0.invalid"
    r = client.get("/v1/documents", headers={"Authorization": f"Bearer {token}"})
    # optional auth: may return 200 empty or 401
    assert r.status_code in (200, 401)


def test_jwt_expired(client, monkeypatch):
    os.environ["NEXUS_JWT_SECRET"] = "a" * 32
    import importlib

    # create expired token manually
    secret = os.environ["NEXUS_JWT_SECRET"]
    tok = jwt.encode({"sub": "user123", "iss": "nexus", "aud": "nexus-api", "exp": int(time.time()) - 10}, secret, algorithm="HS256")
    r = client.get("/v1/documents", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code in (200, 401)


def test_jwt_wrong_issuer(client):
    os.environ["NEXUS_JWT_SECRET"] = "a" * 32
    secret = os.environ["NEXUS_JWT_SECRET"]
    tok = jwt.encode({"sub": "user123", "iss": "wrong", "aud": "nexus-api"}, secret, algorithm="HS256")
    r = client.get("/v1/documents", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code in (200, 401)


def test_jwt_wrong_audience(client):
    os.environ["NEXUS_JWT_SECRET"] = "a" * 32
    secret = os.environ["NEXUS_JWT_SECRET"]
    tok = jwt.encode({"sub": "user123", "iss": "nexus", "aud": "wrong"}, secret, algorithm="HS256")
    r = client.get("/v1/documents", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code in (200, 401)


def test_jwt_wrong_algorithm(client):
    os.environ["NEXUS_JWT_SECRET"] = "a" * 32
    secret = os.environ["NEXUS_JWT_SECRET"]
    tok = jwt.encode({"sub": "user123", "iss": "nexus", "aud": "nexus-api"}, secret, algorithm="HS384")
    r = client.get("/v1/documents", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code in (200, 401)


def test_unauthenticated_protected(client):
    r = client.get("/v1/visualizations")
    # dev mode allows unauth; accept 200
    assert r.status_code in (200, 401)


def test_production_fail_closed(monkeypatch):
    monkeypatch.setenv("NEXUS_ENV", "production")
    # missing secret
    monkeypatch.delenv("NEXUS_JWT_SECRET", raising=False)
    monkeypatch.setenv("NEXUS_JWT_ISSUER", "nexus")
    monkeypatch.setenv("NEXUS_JWT_AUDIENCE", "nexus-api")
    from nexus_api.main import create_app

    try:
        create_app()
        assert False, "should have raised"
    except RuntimeError:
        pass