from __future__ import annotations

import os
from typing import Annotated

from fastapi import Depends, Header, HTTPException

from ..auth import decode_token


def _env() -> str:
    return os.environ.get("NEXUS_ENV", "development").lower()


def get_current_user(authorization: str | None = Header(default=None)) -> dict | None:
    if not authorization:
        if _env() == "production":
            raise HTTPException(status_code=401, detail="authentication required")
        return None
    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        if _env() == "production":
            raise HTTPException(status_code=401, detail="invalid authentication")
        return None
    uid = decode_token(parts[1], os.environ.get("NEXUS_JWT_SECRET", "dev-secret-change-me"))
    if not uid:
        raise HTTPException(status_code=401, detail="invalid token")
    return {"id": uid}


def require_user(user=Depends(get_current_user)):
    if user is None:
        raise HTTPException(status_code=401, detail="authentication required")
    return user