from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from typing import Any

import jwt


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000)
    return f"{salt}${h.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, h = stored.split("$", 1)
    except ValueError:
        return False
    calc = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000).hex()
    return hmac.compare_digest(calc, h)


import os

def create_token(user_id: str, secret: str) -> str:
    claims = {"sub": user_id, "iss": os.environ.get("NEXUS_JWT_ISSUER", "nexus"), "aud": os.environ.get("NEXUS_JWT_AUDIENCE", "nexus-api")}
    return jwt.encode(claims, secret, algorithm="HS256")


def decode_token(token: str, secret: str) -> str | None:
    try:
        data = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            issuer=os.environ.get("NEXUS_JWT_ISSUER", "nexus"),
            audience=os.environ.get("NEXUS_JWT_AUDIENCE", "nexus-api"),
        )
        return data.get("sub")
    except Exception:
        return None