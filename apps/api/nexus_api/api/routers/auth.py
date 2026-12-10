from __future__ import annotations

from fastapi import APIRouter, Request, HTTPException
from pydantic import BaseModel, EmailStr

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel
from ..deps import ContainerDep
from ..errors import locale_from_header
from ...auth import hash_password, verify_password, create_token, decode_token
from ...rate_limit import check
import os

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterRequest(CamelModel):
    email: str
    password: str


class LoginRequest(CamelModel):
    email: str
    password: str


def _secret() -> str:
    return os.environ.get("NEXUS_JWT_SECRET", "dev-secret-change-me")


@router.post("/register", status_code=201)
def register(payload: RegisterRequest, request: Request, container: ContainerDep):
    if not check(f"reg:{request.client.host if request.client else 'x'}"):
        raise HTTPException(status_code=429, detail="rate limited")
    if container.repository.get_user_by_email(payload.email):
        raise NexusError("invalid_input", detail="email already registered", status_code=409)
    uid = container.repository.create_user(payload.email, hash_password(payload.password))
    token = create_token(uid, _secret())
    return {"user_id": uid, "token": token}


@router.post("/login")
def login(payload: LoginRequest, request: Request, container: ContainerDep):
    if not check(f"login:{request.client.host if request.client else 'x'}"):
        raise HTTPException(status_code=429, detail="rate limited")
    user = container.repository.get_user_by_email(payload.email)
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise NexusError("provider_unauthorized", detail="invalid credentials")
    token = create_token(user["id"], _secret())
    return {"user_id": user["id"], "token": token, "role": user["role"]}