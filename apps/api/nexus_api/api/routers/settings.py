"""Settings, preferences and provider configuration. Keys never leave the server."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Request

from ...kernel.errors import NexusError
from ...kernel.models import CamelModel, Locale, ProviderDescriptor, UserPreferences
from ...providers.client import ProviderClient
from ...providers.config import (
    PROVIDER_TIMEOUT_MAX_SECONDS,
    PROVIDER_TIMEOUT_MIN_SECONDS,
    ProviderConfig,
    ProviderTrust,
    default_timeout_seconds,
)
from ...providers.credentials import trust_from_record
from ...providers.trust import normalize_host_list, parse_endpoint, resolve_and_validate
from ..deps import ContainerDep
from ..errors import locale_from_header

router = APIRouter(prefix="/settings", tags=["settings"])


class ProviderTrustRequest(CamelModel):
    allow_private: bool = False
    allowed_hosts: list[str] = []
    local_ports: list[int] = []


class ProviderTrustResponse(CamelModel):
    allow_private: bool = False
    allowed_hosts: list[str] = []
    local_ports: list[int] = []


class SettingsResponse(CamelModel):
    preferences: UserPreferences
    providers: list[ProviderDescriptor]
    provider_url: str | None = None
    provider_model: str = "llama3.2"
    provider_timeout_seconds: float = default_timeout_seconds()
    provider_trust: ProviderTrustResponse = ProviderTrustResponse()
    provider_key_present: bool = False
    provider_key_needs_reentry: bool = False
    provider_warning: str | None = None
    secret_backend: str = "unknown"
    secret_backend_detail: str = ""


class UpdatePreferencesRequest(CamelModel):
    locale: Locale | None = None
    density: Literal["comfortable", "compact"] | None = None
    numerals: Literal["western", "arabic_indic"] | None = None
    telemetry: Literal["off", "anonymous"] | None = None
    local_only: bool | None = None


class ProviderConfigRequest(CamelModel):
    url: str | None = None
    model: str = "llama3.2"
    api_key: str | None = None
    clear_api_key: bool = False
    trust: ProviderTrustRequest | None = None
    # Seconds to wait for one provider request, including a cold model load.
    timeout_seconds: float | None = None


def _locale(request: Request) -> str:
    return locale_from_header(request.headers.get("accept-language"))


def _trust_from_request(payload: ProviderConfigRequest, existing: ProviderTrust) -> ProviderTrust:
    if payload.trust is None:
        return existing
    try:
        hosts = normalize_host_list(payload.trust.allowed_hosts)
    except NexusError:
        raise
    ports: list[int] = []
    for port in payload.trust.local_ports:
        if not 1 <= int(port) <= 65535:
            raise NexusError("invalid_input", detail=f"approved local port {port} is invalid")
        ports.append(int(port))
    return ProviderTrust(
        allow_private=payload.trust.allow_private,
        allowed_hosts=hosts,
        local_ports=tuple(sorted(set(ports))),
    )


def _timeout_from_request(payload: ProviderConfigRequest) -> float | None:
    if payload.timeout_seconds is None:
        return None
    timeout = float(payload.timeout_seconds)
    if timeout != timeout or not (
        PROVIDER_TIMEOUT_MIN_SECONDS <= timeout <= PROVIDER_TIMEOUT_MAX_SECONDS
    ):
        raise NexusError(
            "invalid_input",
            detail=(
                "the provider timeout must be between "
                f"{PROVIDER_TIMEOUT_MIN_SECONDS:g} and "
                f"{PROVIDER_TIMEOUT_MAX_SECONDS:g} seconds"
            ),
        )
    return timeout


def _response(container: ContainerDep, *, probe: bool = False) -> SettingsResponse:
    state = container.credentials.load()
    container.credentials_state = state
    record = container.repository.get_provider_config() or {}
    trust = trust_from_record(record)
    return SettingsResponse(
        preferences=container.repository.get_preferences(),
        providers=[container.provider.descriptor(probe=probe)],
        provider_url=container.provider.url,
        provider_model=container.provider.model,
        provider_timeout_seconds=container.provider.config.timeout_seconds,
        provider_trust=ProviderTrustResponse(
            allow_private=trust.allow_private,
            allowed_hosts=list(trust.allowed_hosts),
            local_ports=list(trust.local_ports),
        ),
        provider_key_present=state.secret_present,
        provider_key_needs_reentry=state.needs_reentry,
        provider_warning=state.warning,
        secret_backend=state.backend.name,
        secret_backend_detail=state.backend.detail,
    )


def _rebuild_provider(container: ContainerDep) -> None:
    state = container.credentials.load()
    client = ProviderClient(state.config)
    container.provider = client
    container.knowledge._provider = client
    container.credentials_state = state


@router.get("", response_model=SettingsResponse)
def get_settings(container: ContainerDep) -> SettingsResponse:
    # No probe here: a slow provider must not delay settings or startup.
    return _response(container, probe=False)


@router.post("/provider/health", response_model=ProviderDescriptor)
def provider_health(container: ContainerDep) -> ProviderDescriptor:
    return container.provider.descriptor(probe=True)


@router.patch("", response_model=SettingsResponse)
def update_settings(
    payload: UpdatePreferencesRequest,
    container: ContainerDep,
) -> SettingsResponse:
    patch = payload.model_dump(exclude_none=True)
    merged = container.repository.get_preferences().model_copy(update=patch)
    container.repository.save_preferences(merged)
    return _response(container)


@router.put("/provider", response_model=SettingsResponse)
def save_provider(
    payload: ProviderConfigRequest,
    container: ContainerDep,
) -> SettingsResponse:
    record = container.repository.get_provider_config() or {}
    existing_trust = trust_from_record(record)
    trust = _trust_from_request(payload, existing_trust)
    timeout = _timeout_from_request(payload)

    url = (payload.url or "").strip() or None
    if url:
        endpoint = parse_endpoint(url)
        resolve_and_validate(endpoint, trust.policy())
        url = endpoint.base_url

    state = container.credentials.save(
        url=url,
        model=(payload.model or "llama3.2").strip() or "llama3.2",
        api_key=payload.api_key,
        clear_api_key=payload.clear_api_key,
        trust=trust,
        timeout_seconds=timeout,
    )
    client = ProviderClient(state.config)
    container.provider = client
    container.knowledge._provider = client
    container.credentials_state = state
    return _response(container, probe=True)


@router.post("/provider/test", response_model=ProviderDescriptor)
def test_provider(
    payload: ProviderConfigRequest,
    request: Request,
    container: ContainerDep,
) -> ProviderDescriptor:
    locale = _locale(request)
    record = container.repository.get_provider_config() or {}
    trust = _trust_from_request(payload, trust_from_record(record))
    timeout = _timeout_from_request(payload)
    url = (payload.url or "").strip() or None
    if not url:
        return ProviderDescriptor(
            id="local",
            label=payload.model or "local provider",
            kind="openai_compatible",
            health="disabled",
            configured=False,
            models=[],
        )
    endpoint = parse_endpoint(url)
    try:
        resolve_and_validate(endpoint, trust.policy())
    except NexusError as exc:
        raise NexusError(exc.code, detail=exc.detail, locale=locale) from exc

    existing_key = container.provider.config.api_key if container.provider.configured else None
    config = ProviderConfig(
        url=endpoint.base_url,
        model=(payload.model or "llama3.2").strip() or "llama3.2",
        api_key=(payload.api_key or "").strip() or existing_key,
        timeout_seconds=(
            timeout
            if timeout is not None
            else container.provider.config.timeout_seconds
        ),
        trust=trust,
    )
    return ProviderClient(config).descriptor(probe=True)
