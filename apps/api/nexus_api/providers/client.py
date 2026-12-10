"""OpenAI-compatible chat provider client with destination policy enforcement.

Every request goes through ``providers/trust.py`` (canonical URL, trust category,
DNS answers) and ``providers/transport.py`` (connect to a validated IP). Redirects
are refused, so an ``Authorization`` header can never follow one. Health is
cached and probed with a short timeout, so a slow provider cannot block settings.
"""

from __future__ import annotations

import time
from typing import Any

from ..kernel.errors import NexusError
from ..kernel.models import ProviderDescriptor
from .config import PROVIDER_TIMEOUT_MAX_SECONDS, ProviderConfig
from .transport import build_client
from .trust import Endpoint, ValidatedTarget, parse_endpoint, resolve_and_validate

HEALTH_TTL_SECONDS = 30.0
HEALTH_PROBE_TIMEOUT_SECONDS = 3.0


def _normalize_base(endpoint: Endpoint) -> str:
    path = endpoint.path
    if not path.endswith("/v1"):
        path = f"{path}/v1" if path else "/v1"
    return f"{endpoint.origin}{path}"


class ProviderClient:
    def __init__(self, config: ProviderConfig) -> None:
        self._config = config
        self._health: tuple[float, ProviderDescriptor] | None = None

    @property
    def configured(self) -> bool:
        return self._config.configured

    @property
    def url(self) -> str | None:
        return self._config.url

    @property
    def model(self) -> str:
        return self._config.model

    @property
    def config(self) -> ProviderConfig:
        return self._config

    # ---------------------------------------------------------------- health --
    def descriptor(self, *, probe: bool = True) -> ProviderDescriptor:
        if not self._config.configured:
            return self._empty("disabled")

        now = time.monotonic()
        if self._health and now - self._health[0] < HEALTH_TTL_SECONDS:
            return self._health[1]
        if not probe:
            # Not yet probed: configured, status unknown, and never a reason to block.
            return self._health[1] if self._health else self._empty("unknown", configured=True)

        health = "unknown"
        models: list[str] = []
        try:
            models = self._list_models(timeout=HEALTH_PROBE_TIMEOUT_SECONDS)
            health = "ok"
        except NexusError as exc:
            if exc.code == "provider_unauthorized":
                health = "unauthorized"
            elif exc.code == "provider_unreachable":
                health = "unreachable"
            else:
                health = "unknown"
        except Exception:
            health = "unreachable"

        descriptor = ProviderDescriptor(
            id="local",
            label=self._config.model or "local provider",
            kind="openai_compatible",
            health=health,  # type: ignore[arg-type]
            configured=True,
            models=[
                {"id": model, "label": model, "supportsEmbeddings": False}
                for model in (models or [self._config.model])
            ],
        )
        self._health = (now, descriptor)
        return descriptor

    def _empty(self, health: str, *, configured: bool = False) -> ProviderDescriptor:
        return ProviderDescriptor(
            id="local",
            label=self._config.model or "local provider",
            kind="openai_compatible",
            health=health,  # type: ignore[arg-type]
            configured=configured,
            models=[],
        )

    def invalidate_health(self) -> None:
        self._health = None

    # --------------------------------------------------------------- request --
    def _target(self) -> tuple[ValidatedTarget, str]:
        if not self._config.url:
            raise NexusError("provider_unconfigured", detail="no provider URL is set")
        endpoint = parse_endpoint(self._config.url)
        target = resolve_and_validate(endpoint, self._config.trust.policy())
        return target, _normalize_base(endpoint)

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self._config.api_key:
            headers["Authorization"] = f"Bearer {self._config.api_key}"
        return headers

    def _request(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        timeout: float | None = None,
    ) -> Any:
        target, base = self._target()
        bounded = max(
            1.0,
            min(float(timeout or self._config.timeout_seconds), PROVIDER_TIMEOUT_MAX_SECONDS),
        )
        try:
            with build_client(target, timeout=bounded) as client:
                response = client.request(
                    method,
                    f"{base}{path}",
                    json=json_body,
                    headers=self._headers(),
                    timeout=bounded,
                )
        except NexusError:
            raise
        except Exception as exc:  # transport already maps its own errors
            raise NexusError(
                "provider_unreachable", detail="the provider request failed"
            ) from exc

        if 300 <= response.status_code < 400:
            raise NexusError(
                "provider_unreachable",
                detail="the provider responded with a redirect; redirects are refused",
            )
        if response.status_code in (401, 403):
            raise NexusError(
                "provider_unauthorized", detail=f"status={response.status_code}"
            )
        if response.status_code == 429:
            raise NexusError("provider_rate_limited", detail="status=429")
        if response.status_code >= 400:
            raise NexusError(
                "provider_unreachable", detail=f"status={response.status_code}"
            )
        try:
            return response.json()
        except ValueError as exc:
            raise NexusError("provider_unreachable", detail="invalid json") from exc

    def _list_models(self, *, timeout: float | None = None) -> list[str]:
        payload = self._request("GET", "/models", timeout=timeout)
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, list):
            return [self._config.model]
        ids = [
            str(item.get("id"))
            for item in data
            if isinstance(item, dict) and item.get("id")
        ]
        return ids or [self._config.model]

    def chat(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float = 0.2,
        max_tokens: int = 512,
    ) -> str:
        if not self._config.configured:
            raise NexusError("provider_unconfigured", detail="no provider URL is set")
        payload = self._request(
            "POST",
            "/chat/completions",
            json_body={
                "model": self._config.model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "stream": False,
            },
        )
        choices = payload.get("choices") if isinstance(payload, dict) else None
        if not isinstance(choices, list) or not choices:
            raise NexusError("provider_unreachable", detail="no choices returned")
        message = choices[0].get("message") if isinstance(choices[0], dict) else None
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise NexusError("provider_unreachable", detail="empty content")
        return content.strip()
