"""Wire models. Field aliases are camelCase to match packages/contracts exactly."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

CapabilityStatus = Literal["AVAILABLE", "PROTOTYPE", "PLANNED", "REQUIRES_PROVIDER", "UNAVAILABLE"]
StageId = Literal[
    "interpret",
    "classify",
    "decompose",
    "select",
    "validate",
    "execute",
    "verify",
    "present",
]
StageStatus = Literal["pending", "running", "succeeded", "failed", "skipped"]
RunStatus = Literal[
    "queued",
    "planning",
    "awaiting_input",
    "running",
    "succeeded",
    "partial",
    "failed",
    "cancelled",
]
RunIntent = Literal["explain", "compare", "plan", "learn"]
RunEventType = Literal["run.created", "run.stage", "run.plan", "run.completed", "run.error"]
VerificationStatus = Literal["passed", "failed", "skipped", "partial"]
Locale = Literal["en", "ar"]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class LocalizedText(CamelModel):
    en: str
    ar: str


class CapabilityManifest(CamelModel):
    id: str
    engine_id: str
    name: LocalizedText
    description: LocalizedText
    status: CapabilityStatus
    requires: list[str] = Field(default_factory=list)
    since: str


class EnginePorts(CamelModel):
    requires: list[str] = Field(default_factory=list)
    provides: list[str] = Field(default_factory=list)


class EngineLimits(CamelModel):
    max_input_bytes: int | None = None
    max_steps: int | None = None
    timeout_ms: int


class EngineManifest(CamelModel):
    id: str
    status: CapabilityStatus
    name: LocalizedText
    summary: LocalizedText
    capabilities: list[CapabilityManifest] = Field(default_factory=list)
    ports: EnginePorts
    limits: EngineLimits
    limitations: list[LocalizedText] = Field(default_factory=list)
    surface: str | None = None
    since: str


class Project(CamelModel):
    id: str
    name: str
    description: str | None = None
    objective: str | None = None
    status: Literal["active", "archived"]
    tags: list[str] = Field(default_factory=list)
    created_at: str
    updated_at: str


class Task(CamelModel):
    id: str
    project_id: str
    title: str
    status: Literal["todo", "in_progress", "blocked", "done"]
    order: int
    created_at: str
    updated_at: str


class ActivityEvent(CamelModel):
    id: str
    type: str
    at: str
    project_id: str | None = None
    data: dict[str, Any] | None = None


class Document(CamelModel):
    id: str
    project_id: str | None = None
    title: str
    filename: str
    mime_type: str
    size_bytes: int
    page_count: int | None = None
    status: Literal["uploaded", "parsing", "ready", "failed"]
    created_at: str
    owner_id: str | None = None


class Citation(CamelModel):
    chunk_id: str
    document_id: str
    document_title: str
    page: int
    char_start: int
    char_end: int
    quote: str
    score: float


class UserPreferences(CamelModel):
    locale: Locale = "en"
    density: Literal["comfortable", "compact"] = "comfortable"
    numerals: Literal["western", "arabic_indic"] = "western"
    telemetry: Literal["off", "anonymous"] = "off"
    local_only: bool = True


class ProviderDescriptor(CamelModel):
    id: str
    label: str
    kind: Literal["local_http", "openai_compatible", "mock"]
    health: Literal["ok", "unreachable", "unauthorized", "unknown", "disabled"]
    configured: bool
    models: list[dict[str, Any]] = Field(default_factory=list)


class CheckResult(CamelModel):
    id: str
    kind: Literal[
        "schema",
        "citation",
        "numeric",
        "unit",
        "consistency",
        "source_coverage",
        "human_review",
    ]
    label: str
    status: VerificationStatus
    detail: str


class VerificationReport(CamelModel):
    status: VerificationStatus
    checks: list[CheckResult] = Field(default_factory=list)
    not_verified: list[str] = Field(default_factory=list)


class PlanStep(CamelModel):
    id: str
    engine_id: str
    capability_id: str
    title: LocalizedText
    status: Literal["planned", "blocked"]
    requires: list[str] = Field(default_factory=list)


class PlanBlocker(CamelModel):
    capability_id: str
    requirement: str
    reason: str


class ExtractiveAnswer(CamelModel):
    kind: Literal["extractive"] = "extractive"
    query: str
    refused: bool
    reason: Literal["no_documents", "no_match"] | None = None
    citations: list[Citation] = Field(default_factory=list)
    verification: VerificationReport


class SynthesizedAnswer(CamelModel):
    kind: Literal["synthesized"] = "synthesized"
    query: str
    refused: bool
    reason: Literal["no_documents", "no_match"] | None = None
    answer: str = ""
    citations: list[Citation] = Field(default_factory=list)
    verification: VerificationReport
    generated: bool = True
    unsupported: list[str] = Field(default_factory=list)


class RunPlan(CamelModel):
    intent: RunIntent
    method: Literal["rules"] = "rules"
    confidence: float
    matched: list[str] = Field(default_factory=list)
    assumptions: list[LocalizedText] = Field(default_factory=list)
    steps: list[PlanStep] = Field(default_factory=list)
    blockers: list[PlanBlocker] = Field(default_factory=list)


class RunInput(CamelModel):
    text: str
    locale: Locale = "en"
    include_memory: bool = False


class ErrorBody(CamelModel):
    code: str
    message: str
    detail: str | None = None
    retryable: bool = False
    action: dict[str, Any] | None = None
    request_id: str | None = None


class StageState(CamelModel):
    stage: StageId
    status: StageStatus
    at: str | None = None


class Run(CamelModel):
    id: str
    project_id: str | None = None
    input: RunInput
    status: RunStatus
    stages: list[StageState] = Field(default_factory=list)
    intent: RunIntent | None = None
    plan: RunPlan | None = None
    verification: VerificationReport | None = None
    error: ErrorBody | None = None
    artifact_ids: list[str] = Field(default_factory=list)
    created_at: str
    updated_at: str

class RunEvent(CamelModel):
    seq: int
    run_id: str
    type: RunEventType
    at: str
    stage: StageId | None = None
    stage_status: StageStatus | None = None
    run: Run
