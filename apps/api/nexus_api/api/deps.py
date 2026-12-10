"""Composition root: one place builds storage, registry, planner and runner."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Annotated

from fastapi import Depends, Request

from ..kernel.config import Settings
from ..kernel.registry import Registry, load_registry
from ..knowledge.limits import PdfLimits
from ..knowledge.retrieval import KnowledgeService
from ..orchestration.planner import Planner
from ..orchestration.runner import Runner
from ..providers.client import ProviderClient
from ..providers.credentials import CredentialState, ProviderCredentials
from ..providers.secrets import SecretBackendStatus
from ..storage.repository import Repository

logger = logging.getLogger("nexus.api.container")


@dataclass
class Container:
    settings: Settings
    repository: Repository
    registry: Registry
    planner: Planner
    runner: Runner
    knowledge: KnowledgeService
    provider: ProviderClient
    engine_runner: Any
    document_service: Any
    study_service: Any
    visualization_service: Any
    agent_service: Any
    credentials: ProviderCredentials
    credentials_state: CredentialState
    secret_backend: SecretBackendStatus
    warnings: list[str] = field(default_factory=list)


def build_container(settings: Settings) -> Container:
    repository = Repository(settings.db_path)
    registry = Registry(load_registry())
    planner = Planner(registry)

    warnings: list[str] = []
    credentials = ProviderCredentials(repository)
    state = credentials.load()
    if state.warning:
        warnings.append(state.warning)
    if not state.backend.name.startswith("keyring.backends.Windows"):
        warnings.append(state.backend.detail)

    provider = ProviderClient(state.config)
    knowledge = KnowledgeService(
        repository,
        chunk_chars=settings.chunk_chars,
        chunk_overlap=settings.chunk_overlap,
        provider=provider,
        limits=PdfLimits.from_env(),
    )
    runner = Runner(
        repository,
        planner,
        max_steps=settings.max_steps,
        budget_seconds=settings.run_budget_seconds,
    )
    from ..document_intelligence.service import DocumentIntelligenceService
    from ..study.service import StudyService
    from ..visualization.service import VisualizationService

    document_service = DocumentIntelligenceService(knowledge, provider)
    study_service = StudyService(knowledge, repository, provider)
    visualization_service = VisualizationService(knowledge, repository, provider, document_service)

    from ..agents.service import AgentService

    agent_services = {
        "knowledge": knowledge,
        "document_service": document_service,
        "study_service": study_service,
        "visualization_service": visualization_service,
        "provider": provider,
    }
    agent_service = AgentService(repository, agent_services)

    from ..engines.runner import EngineRunner

    engine_runner = EngineRunner(
        knowledge=knowledge,
        repository=repository,
        provider=provider,
        document_service=document_service,
        study_service=study_service,
        visualization_service=visualization_service,
    )

    recovered = repository.recover_interrupted_runs()
    if recovered:
        logger.warning("%s interrupted run(s) marked failed at startup", recovered)

    return Container(
        settings=settings,
        repository=repository,
        registry=registry,
        planner=planner,
        runner=runner,
        knowledge=knowledge,
        provider=provider,
        credentials=credentials,
        credentials_state=state,
        secret_backend=state.backend,
        warnings=warnings,
        engine_runner=engine_runner,
        document_service=document_service,
        study_service=study_service,
        visualization_service=visualization_service,
        agent_service=agent_service,
    )


def get_container(request: Request) -> Container:
    return request.app.state.container  # type: ignore[no-any-return]


ContainerDep = Annotated[Container, Depends(get_container)]
