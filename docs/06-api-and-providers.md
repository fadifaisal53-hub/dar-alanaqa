# 06 — API Architecture and AI Provider Abstraction

Version 1.0 · Status: draft for approval

## 1. API principles

1. **Resource-oriented REST + one streaming channel.** No GraphQL (single client, no need for query flexibility),
   no tRPC (the backend is Python).
2. **Versioned path prefix** `/v1`. Breaking changes ship as `/v2`; additive fields never require a version bump.
3. **Runs are resources, not long requests.** `POST /v1/runs` returns immediately with a `runId`; progress streams
   over SSE. This survives page reloads, proxies and long model calls.
4. **Server-Sent Events over WebSockets** for run progress: one-directional, plain HTTP, works through proxies,
   trivially supported by FastAPI and `EventSource`. WebSockets are reserved for future collaboration.
5. **Errors use one envelope** with stable machine codes and a safe user message.
6. **The client never sends secrets.** Provider configuration is edited out of band (env/config file) and exposed
   to the client only as `ProviderDescriptor` (label, health, model ids, `configured`).
7. **Locale is a request concern.** `Accept-Language` plus an explicit `locale` field in body payloads;
   responses are locale-neutral data except for `LocalizedText` content fields.

## 2. Endpoint surface (v1, planned)

| Method | Path | Purpose | Milestone |
| --- | --- | --- | --- |
| `GET` | `/v1/health` | Liveness + version + capability probe summary | M2 |
| `GET` | `/v1/registry/engines` | Engine manifests (incl. status, limitations) | M2 |
| `GET` | `/v1/registry/health` | Runtime `CapabilityHealth[]` | M2 |
| `GET` | `/v1/projects` | List projects (cursor) | M2 |
| `POST` | `/v1/projects` | Create | M2 |
| `GET` `PATCH` `DELETE` | `/v1/projects/{id}` | Read/update/archive | M2 |
| `GET` `POST` | `/v1/projects/{id}/tasks` | Tasks | M2 |
| `PATCH` `DELETE` | `/v1/tasks/{id}` | Task update/remove | M2 |
| `GET` `POST` | `/v1/documents` | List / upload (multipart) | M3 |
| `GET` `DELETE` | `/v1/documents/{id}` | Detail / delete | M3 |
| `GET` | `/v1/documents/{id}/passages?q=` | Retrieval with citations | M3 |
| `GET` `POST` | `/v1/collections` | Collections | M3 |
| `POST` | `/v1/runs` | Start a run → `202 {runId, status}` | M2 |
| `GET` | `/v1/runs/{id}` | Full run state (safe to poll as fallback) | M2 |
| `GET` | `/v1/runs/{id}/events` | SSE stream of `RunEvent` | M2 |
| `POST` | `/v1/runs/{id}/cancel` | Cancel | M2 |
| `POST` | `/v1/runs/{id}/input` | Answer an `awaiting_input` question | M2 |
| `POST` | `/v1/runs/{id}/feedback` | Rating + wrong-claim marker | M2 |
| `GET` | `/v1/artifacts?projectId=` | Artifact index | M3 |
| `GET` | `/v1/artifacts/{id}` / `/content` | Metadata / content by version | M3 |
| `GET` `POST` `PATCH` `DELETE` | `/v1/memory` | Memory items | M4 |
| `GET` `PATCH` | `/v1/settings` | Workspace settings + provider descriptors | M2 |
| `GET` | `/v1/privacy/export` | JSON export bundle | M4 |
| `DELETE` | `/v1/privacy/data` | Delete all local data (confirmed body) | M4 |

Not exposed: `/v1/providers/*` (no key handling over HTTP in v1.0), model listing beyond descriptors, admin
endpoints, user management.

## 3. Error model

```json
{
  "error": {
    "code": "provider_unconfigured",
    "message": "This capability needs a configured model provider.",
    "detail": "capability=learn.generate_lesson requires provider:chat",
    "retryable": false,
    "action": { "label": "Open provider settings", "href": "/settings?tab=providers" },
    "requestId": "req_01J..."
  }
}
```

- `code` values are the `NexusErrorCode` union in `docs/05-domain-model.md`. Adding a code is additive; renaming is
  breaking.
- `message` is localized server-side from `Accept-Language` using the same key catalogue as the UI.
- `detail` is developer-facing and must never contain prompts, keys, file bytes, or PII.
- `requestId` appears in server logs; the UI shows it on error states for support.

Status mapping: `400 invalid_input`, `404 not_found`, `409 conflict (e.g. document already parsing)`,
`413 payload_too_large`, `422 schema_validation`, `429 budget_exceeded|provider_rate_limited`,
`503 capability_unavailable|provider_unreachable`, `500 internal_error`.

## 4. Streaming contract

`GET /v1/runs/{id}/events` → `text/event-stream`.

```
event: run.stage
data: {"runId":"run_…","stage":"classify","status":"running","at":"2026-12-07T10:12:03Z"}

event: run.step.output
data: {"runId":"run_…","step":{…},"at":"2026-12-07T10:12:05Z"}
```

- Event names equal the `RunEvent.type` values.
- Server sends `id:` per event; on reconnect the client sends `Last-Event-ID` and the server replays from its
  persisted event log (events are stored, not just streamed).
- Heartbeat comment (`: ping`) every 15 s to defeat idle proxies.
- Terminal events: `run.completed`, `run.error`. After a terminal event the server closes the stream.
- Client behaviour: reduce events into local run state, always reconcile with `GET /v1/runs/{id}` on reconnect.

## 5. Provider abstraction

### 5.1 Port (Python, conceptual)

```python
class ModelProvider(Protocol):
    id: str
    kind: Literal["local_http", "openai_compatible", "mock"]

    async def health(self) -> ProviderHealth: ...
    async def list_models(self) -> list[ModelDescriptor]: ...

    async def chat(
        self,
        model: str,
        messages: list[ChatMessage],
        *,
        max_tokens: int | None = None,
        temperature: float | None = None,
        stop: list[str] | None = None,
        response_format: Literal["text", "json"] = "text",
        timeout_s: float = 60.0,
    ) -> ChatResult: ...

    def stream_chat(self, model: str, messages: list[ChatMessage], **kw) -> AsyncIterator[ChatDelta]: ...

    async def embed(self, model: str, inputs: list[str]) -> EmbedResult: ...
```

```python
@dataclass(frozen=True)
class ChatResult:
    text: str
    finish_reason: Literal["stop", "length", "tool_calls", "error"]
    usage: Usage | None              # prompt/completion tokens when the provider reports them
    model: str
    provider_id: str
    latency_ms: int

@dataclass(frozen=True)
class Usage:
    prompt_tokens: int
    completion_tokens: int
```

Rules:

- Engines import the `ModelProvider` **port**, never a vendor SDK. Vendor SDKs live only inside
  `providers/<adapter>.py`.
- `chat` returns `ChatResult` or raises `ProviderError(code, retryable, provider_id)`; adapters translate vendor
  errors into that one type so the runner has a single retry policy.
- Capability negotiation is explicit: a model that cannot do JSON mode is not offered for tasks that need it
  (`ModelDescriptor.supports_json`). No silent downgrade.
- Retries: at most 2, exponential backoff with jitter, only for `retryable=True` (network, 429, 5xx). Never retry
  on auth failure or context-length errors.
- Timeouts are per-request and enforced by the caller's budget, not by the adapter.
- Every call records `providerId`, `modelId`, `latency_ms`, `usage` and a **prompt template id + version** in the
  run step. Prompts are code with versioned ids, not inline strings spread across engines.

### 5.2 Adapters for v1.0

| Adapter | Kind | Purpose | Notes |
| --- | --- | --- | --- |
| `MockProvider` | `mock` | CI and deterministic tests | Returns canned, explicitly-labelled text; only enabled with `NEXUS_ALLOW_MOCK_PROVIDER=1` and never offered to end users |
| `LocalHttpProvider` | `local_http` | Ollama / llama.cpp style servers | `base_url` default `http://127.0.0.1:11434`, no key; zero cost |
| `OpenAICompatibleProvider` | `openai_compatible` | Any vendor exposing `/v1/chat/completions` | `base_url` + key from env; works with many hosted vendors without per-vendor code |

Deliberately not built yet: per-vendor SDK adapters, Anthropic-style native APIs, tool/function calling,
vision inputs, fine-tuning, batch APIs. Each is additive behind the same port.

### 5.3 Configuration

```bash
# .env.example — names only, values never committed
NEXUS_ENV=development
NEXUS_API_BASE_URL=http://127.0.0.1:8000
NEXUS_ALLOW_MOCK_PROVIDER=0
NEXUS_LOCAL_PROVIDER_URL=http://127.0.0.1:11434
NEXUS_LOCAL_CHAT_MODEL=
NEXUS_OPENAI_COMPAT_BASE_URL=
NEXUS_OPENAI_COMPAT_API_KEY=
NEXUS_OPENAI_COMPAT_CHAT_MODEL=
NEXUS_OPENAI_COMPAT_EMBED_MODEL=
NEXUS_MAX_UPLOAD_BYTES=26214400
NEXUS_RUN_BUDGET_SECONDS=120
NEXUS_TELEMETRY=off
```

`GET /v1/settings` returns descriptors derived from these values, never the values themselves. `configured`
is `bool(base_url and (key or adapter requires none))`.

### 5.4 Where verification fits (and does not)

| Task | Tool | Model allowed? |
| --- | --- | --- |
| Arithmetic, unit consistency | `compute/numeric.py`, `pint` | No |
| Symbolic equivalence (e.g. answer keys) | `sympy` | No |
| Citation coverage | deterministic text/offset check against chunks | No |
| Schema validity of generated JSON | `pydantic` / JSON Schema | No |
| Claim ↔ source agreement | provider-assisted extraction, human confirmation | Yes, labelled |
| Factual truth | **not attempted** | — |

The `VerificationReport` must enumerate `skipped` checks. A run with no checks reports
`status: "skipped"` and the UI renders "No verification was performed", never a green check.

## 6. Contract generation strategy

- **M1–M2:** TypeScript types in `packages/contracts` are hand-authored (source of truth) and validated at the
  API edge with zod schemas derived from the same file.
- **M3+:** FastAPI/Pydantic becomes authoritative for wire schemas. `app.openapi()` emits **OpenAPI 3.1**
  (FastAPI's default since 0.99.0). The CI job writes `openapi.json`, generates TypeScript with
  `@hey-api/openapi-ts` (maintained; note `openapi-typescript` is in maintenance mode and its output is
  types-only), and diffs the generated types against `packages/contracts`. Drift fails the build.
- Contract tests (schemathesis or hand-written pytest cases) validate request/response pairs against the same
  OpenAPI document.

## 7. Backend skeleton (M2 scope, no domain logic yet)

```
apps/api/nexus_api/
├─ main.py                 # app factory, CORS (loopback only), routers
├─ api/
│  ├─ deps.py              # composition root: registry, ports, storage, providers
│  ├─ errors.py            # NexusError → HTTP envelope
│  └─ routers/{health,registry,projects,runs,settings}.py
├─ orchestration/
│  ├─ pipeline.py          # stage sequencing
│  ├─ planner.py           # classify + decompose + select (rule-based first)
│  ├─ runner.py            # step execution, budgets, cancellation, event emission
│  └─ verifier.py          # check registry, report assembly
├─ kernel/
│  ├─ registry.py          # loads EngineManifest/Engine classes
│  ├─ ports.py             # Protocol definitions
│  ├─ events.py            # RunEvent model + in-process bus
│  ├─ config.py            # env parsing, validation
│  └─ telemetry.py         # structured logs, counters
├─ engines/{brain,knowledge,...}/engine.py + handlers.py
├─ providers/{mock,local_http,openai_compatible}.py
├─ compute/{numeric,units,symbolic}.py
└─ storage/{repositories.py, sqlite.py, files.py}
```

Composition is explicit in `deps.py`: one place constructs storage, providers, registry and passes ports into
engines. No import-time singletons, so tests can build a tiny app with a mock provider and in-memory storage.
