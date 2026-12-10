"""Application factory."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

import os
import time
from collections import defaultdict
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import MILESTONE, __version__
from .api.access import AccessGuardMiddleware
from .api.deps import build_container
from .api.errors import (
    nexus_error_handler,
    unexpected_error_handler,
    validation_error_handler,
)
from .api.routers import (
    activity,
    data,
    documents,
    engines_run,
    study,
    visualization,
    agents,
    auth,
    health,
    projects,
    registry,
    runs,
    tasks,
    visualization,
)
from .api.routers import settings as settings_routes
from .kernel.config import Settings
from .kernel.errors import NexusError

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.container = build_container(resolved)
        try:
            yield
        finally:
            app.state.container.repository.close()

    app = FastAPI(
        title="NEXUS API",
        version=__version__,
        description="Kernel, rule-based orchestration and SSE run stream.",
        lifespan=lifespan,
        docs_url="/v1/docs",
        openapi_url="/v1/openapi.json",
    )

    # Middleware added last runs first. AccessGuard goes inside CORS so a valid
    # preflight is answered without a bearer token and without touching a route.
    if resolved.env == "production":
        secret = os.environ.get("NEXUS_JWT_SECRET", "")
        if not secret or secret == "dev-secret-change-me" or len(secret) < 32:
            raise RuntimeError("insecure or missing JWT secret in production")
        if not os.environ.get("NEXUS_JWT_ISSUER") or not os.environ.get("NEXUS_JWT_AUDIENCE"):
            raise RuntimeError("missing JWT issuer/audience in production")
    app.add_middleware(AccessGuardMiddleware, settings=resolved)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(resolved.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept-Language", "Last-Event-ID"],
        expose_headers=["Content-Type"],
        max_age=600,
    )

    app.add_exception_handler(NexusError, nexus_error_handler)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, validation_error_handler)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, unexpected_error_handler)

    for router in (
        health.router,
        registry.router,
        projects.router,
        tasks.router,
        documents.router,
        activity.router,
        data.router,
        runs.router,
        settings_routes.router,
        engines_run.router,
        study.router,
        visualization.router,
        agents.router,
        auth.router,
    ):
        app.include_router(router, prefix="/v1")

    @app.get("/", include_in_schema=False)
    def index() -> dict[str, str]:
        return {
            "name": "NEXUS API",
            "version": __version__,
            "milestone": MILESTONE,
            "docs": "/v1/docs",
        }

    return app


app = create_app()
