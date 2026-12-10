# 02 — System Architecture

Version 1.0 · Status: draft for approval

## 1. Architectural stance

NEXUS is a **modular monolith with an enforced internal boundary system**, split at exactly one network seam:
browser (TypeScript) ↔ NEXUS API (Python). Inside each side, engines are modules that depend on a kernel of
contracts, never on each other's internals.

Why this shape (full tradeoffs in ADR-001, `docs/10-decisions.md`):

- A single deployable per side is the cheapest thing that can be correct while the domain model is still moving.
- The browser/API seam is the one boundary that is expensive to add later, so it exists from day one.
- Engine isolation is enforced by lint/CI rules rather than by process boundaries, so it can be lifted into
  separate services later without changing call sites (all cross-engine communication already goes through
  interfaces).

Explicitly rejected for now: microservices (operational cost, distributed tracing, no scale need),
server-side rendering (the app is an authenticated-style workspace, not a content site), a single
language everywhere (numeric/scientific work needs Python's ecosystem).

## 2. Context diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Browser (React SPA)                                                          │
│  routing · i18n/RTL · design system · engine surfaces · run timeline        │
│  storage adapter:  Memory/IndexedDB  ──or──  HTTP client → NEXUS API        │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ HTTPS JSON + SSE  (no provider keys here)
┌───────────────────────────────▼──────────────────────────────────────────────┐
│ NEXUS API (FastAPI)                                                          │
│                                                                              │
│  ┌──────────────────────────── Application layer ──────────────────────────┐ │
│  │ routers: runs · projects · documents · artifacts · registry · settings  │ │
│  └───────────────────────────────┬─────────────────────────────────────────┘ │
│  ┌───────────────────────────────▼───────────── Orchestration (BRAIN) ─────┐ │
│  │ interpret → classify → decompose → select → validate → execute          │ │
│  │ → verify → present      (plan/step graph, budgets, cancellation)        │ │
│  └───────────────────────────────┬─────────────────────────────────────────┘ │
│  ┌───────────────────────────────▼──────────── Engines ────────────────────┐ │
│  │ KNOWLEDGE · LEARN · DISCOVER · CREATE · VISUAL · SIMULATE · INVENT      │ │
│  │ MEMORY · WORKSPACE            (each: handlers + declared capabilities)  │ │
│  └───────────────────────────────┬─────────────────────────────────────────┘ │
│  ┌───────────────────────────────▼──────────── Kernel ─────────────────────┐ │
│  │ capability registry · contracts · event bus · config · telemetry        │ │
│  │ storage interfaces · compute tools (numeric/unit/symbolic)              │ │
│  └───────────────┬──────────────────────────────────┬──────────────────────┘ │
└──────────────────┼──────────────────────────────────┼────────────────────────┘
                   │                                  │
        ┌──────────▼──────────┐            ┌──────────▼──────────────────────┐
        │ Storage adapters    │            │ Provider adapters               │
        │ local files/SQLite  │            │ mock · local HTTP (Ollama-style) │
        │ → PostgreSQL later  │            │ · OpenAI-compatible             │
        └─────────────────────┘            └─────────────────────────────────┘
```

## 3. Layers and allowed dependencies

| Layer | May depend on | Must never depend on |
| --- | --- | --- |
| Presentation (`apps/web`) | `packages/contracts`, its own feature modules' public exports | backend internals, provider SDKs |
| Application (API routers) | orchestration, storage interfaces, contracts | engine internals beyond the registry |
| Orchestration (BRAIN) | kernel, engine *interfaces* via registry | concrete engine modules, routers |
| Engines | kernel only (contracts, registry, events, storage interfaces, compute tools) | other engines, orchestration internals, HTTP framework |
| Kernel | contracts, stdlib, declared third-party (see §8) | anything in the layers above |

Two rules make the graph acyclic:

1. **Engines do not import engines.** If LEARN needs retrieval, it declares a dependency on the
   `KnowledgeRetrievalPort` interface (owned by kernel contracts); the runtime injects the KNOWLEDGE
   implementation. Direction of source dependency is always downwards into kernel.
2. **Public module surface.** Each engine/module exposes exactly one `api` module (`engine.py` /
   `contracts.ts`). Anything else is private; import rules enforce it.

## 4. Frontend / backend responsibility split

| Concern | Frontend (browser) | Backend (NEXUS API) |
| --- | --- | --- |
| Rendering, layout, RTL | ✅ | — |
| Locale strings, formatting | ✅ (`Intl`) | returns locale-agnostic data |
| Intent classification | displays it; may run a fast local heuristic for UX | ✅ authoritative classification |
| Planning & task decomposition | never | ✅ |
| Model calls | never | ✅ (keys, retries, budgets) |
| Document parsing | light preview only | ✅ authoritative extraction |
| Chunking / indexing | never | ✅ |
| Compute (numeric, units, symbolic) | display only | ✅ via compute tools (Py) |
| Verification | renders `VerificationReport` | ✅ produces it |
| Persistence | local adapter (M1) | ✅ authoritative store (M2+) |
| Authorization | never trusted | ✅ (when auth exists) |
| Telemetry | opt-in client events | ✅ server-side aggregation |

Consequence: a static, backend-less deployment is a supported *degraded* mode (M1), showing `PLANNED` /
`REQUIRES_PROVIDER` states honestly rather than pretending.

## 5. Orchestration pipeline

Each stage is a pure-ish function with typed input/output and an explicit failure mode. The pipeline is
executed server-side and streamed to the client as run events.

| # | Stage | Input | Output | Failure mode |
| --- | --- | --- | --- | --- |
| 1 | **Interpret** | raw text/attachments, locale, project scope | normalized request + extracted entities | empty/oversize input → `invalid_input` |
| 2 | **Classify** | normalized request | `IntentClassification` (intent, confidence band, alternates) | below threshold → ask one clarifying question instead of acting |
| 3 | **Decompose** | intent + context | candidate steps | too many steps → cap and mark truncated |
| 4 | **Select** | steps + registry | `ExecutionPlan` (engines, capabilities, order, assumptions) | no matching capability → `capability_unavailable` with nearest alternatives |
| 5 | **Validate inputs** | plan + gathered inputs | per-step input payloads | missing required input → `awaiting_input` |
| 6 | **Execute** | plan | step outputs (partial, streaming) | per-step isolation: a failed step fails dependents, not the run |
| 7 | **Verify** | step outputs + declared checks | `VerificationReport` | verification unavailable → `skipped`, surfaced as such |
| 8 | **Present** | outputs + report | artifact/view model | renderer missing → raw structured fallback, never blank |
| 9 | **Feedback** | user rating/correction | `FeedbackEvent` | non-blocking |

Invariants:

- A run may enter `awaiting_input` at most once per missing input and must resume from the same plan.
- Budgets (wall clock, tokens, steps) are enforced by the runner, not by engines.
- Every stage writes an `ActivityEvent`; the run timeline the user sees is generated from those events,
  not from optimistic client state.
- **No stage may invent content to fill a gap.** Gaps surface as `partial`, `unsupported` or `awaiting_input`.

### Confidence handling

`confidence` is stored as a coarse band (`high`/`medium`/`low`) with a `method` field naming how it was
derived (`heuristic_rules`, `model_logprobs`, `model_self_report`). Model self-report is never displayed as
a probability and never gates a factual claim. This avoids false precision.

## 6. Provider abstraction (summary)

Full design in `docs/06-api-and-providers.md`. Summary:

- `ModelProvider` port with `chat`, `stream_chat`, `embed`, `health`; capability flags per model.
- Adapters: `mock` (deterministic, for tests and CI), `local-http` (Ollama/llama.cpp-compatible),
  `openai-compatible` (covers many vendors via `base_url`).
- Configuration is server-side; a run records `providerId` + `modelId` + prompt template version so output is
  reproducible in principle.
- Engine code depends on the port, never on a vendor SDK. Vendor SDKs appear only inside adapter modules.

## 7. State management (frontend)

| Kind of state | Mechanism | Why |
| --- | --- | --- |
| Server/authoritative data (projects, runs, documents) | one query layer with cache invalidation | avoids ad-hoc fetch effects; single source of truth |
| Ephemeral UI (panels, selection, draft input) | local component state or one small store | no global store for local concerns |
| Locale + appearance + privacy prefs | persisted settings store | must survive reload, affect `<html dir>` |
| Run stream | append-only event reducer keyed by `runId` | makes the timeline reconstructable and testable |

Avoid: a single god-store, duplicating server data into it, storing derived data that can be computed.

## 8. Dependency policy

Rule: every dependency needs a sentence of justification, a license check, and an exit path. Nothing is added
"for later".

### Frontend (all MIT/Apache-2.0 unless noted)

| Dependency | Role | Justification / exit path |
| --- | --- | --- |
| `react`, `react-dom` (19.x) | UI runtime | required by brief; R3F v9 pairs with React 19 |
| `typescript` | types | non-negotiable for the domain model |
| `vite` + `@vitejs/plugin-react` | build/dev | fast, zero-config, static output |
| `tailwindcss` v4 + `@tailwindcss/vite` | styling | CSS-first `@theme` tokens; no `tailwind.config.js` needed |
| `react-router` | routing | data-router patterns, nested layouts |
| `@tanstack/react-query` | server state | caching/retry/invalidations the run model needs |
| `zustand` | small client store | settings/session UI state, ~1 KB |
| `zod` | runtime validation at boundaries | stops schema drift at the API edge |
| `i18next` + `react-i18next` | i18n | ICU-ish interpolation, lazy namespaces, RTL-aware |
| `radix-ui` primitives | accessible dialogs/menus/tabs | a11y internals we should not hand-roll (see ADR-009) |
| `lucide-react` | icons | consistent stroke icons, tree-shakeable |
| `recharts` or `visx` | 2D charts | pick one at M1 (`recharts` faster, `visx` lower-level) |
| `three`, `@react-three/fiber` v9, `@react-three/drei` | 3D layer | lazy-loaded chunk only; not in initial bundle |
| `vitest`, `@testing-library/react`, `@playwright/test`, `@axe-core/playwright` | tests | dev-only |

Deliberately not included yet: component kit with heavy theming, animation libraries (CSS transitions
suffice), form libraries (few forms), state machines, GraphQL, PWA plugins.

### Backend (M2+, all permissive licenses)

| Dependency | Role | Justification / exit path |
| --- | --- | --- |
| `fastapi`, `uvicorn` | HTTP layer | typed, OpenAPI 3.1 by default |
| `pydantic` v2 | schemas/validation | same models drive OpenAPI and validation |
| `httpx` | provider/storage HTTP | async, testable |
| `pypdf` (or `pdfminer.six`) | PDF text extraction | permissive, pure-Python; swap if layout fidelity needed |
| `rank-bm25` or SQLite FTS5 | keyword retrieval M2 | no embedding cost to start |
| `sympy` | symbolic checks | deterministic verification for SIMULATE/LEARN |
| `pint` | unit checking | prevents dimension errors in numeric verification |
| `pytest`, `pytest-asyncio`, `httpx` test client | tests | — |
| optional: `psycopg`, `pgvector` | Postgres + vectors | only when persistence moves beyond local |

Cost/dependency notes: zero mandatory paid services. Two runtimes (Node for the frontend, Python for the API)
is an accepted operational cost, justified by the scientific computing requirement; it means two CI jobs and
two lockfiles.

## 9. Folder structure

```
nexus/
├─ package.json                    # npm workspaces: apps/web, packages/contracts
├─ tsconfig.base.json
├─ .env.example                    # names only, no values
├─ docs/                           # this specification set
├─ packages/
│  └─ contracts/
│     ├─ package.json
│     └─ src/
│        ├─ domain/                # entities, value objects, enums (no runtime deps)
│        │  ├─ run.ts  project.ts  knowledge.ts  artifact.ts
│        │  ├─ memory.ts  settings.ts  activity.ts  registry.ts
│        │  └─ index.ts
│        ├─ api/                   # request/response DTOs, error envelope
│        ├─ ports/                 # NexusApi, ModelProvider, Repository interfaces
│        └─ index.ts
└─ apps/
   ├─ web/
   │  ├─ index.html  vite.config.ts  tsconfig.json
   │  └─ src/
   │     ├─ app/                   # router, providers, AppShell, error boundary
   │     ├─ features/
   │     │  ├─ landing/  workspace/  projects/  engines/
   │     │  ├─ knowledge/  runs/  settings/
   │     │  └─ <feature>/index.ts  # public surface only
   │     ├─ components/ui/         # Button, Badge, StatusPill, Dialog, Table…
   │     ├─ lib/
   │     │  ├─ i18n/               # config, namespaces, dir handling
   │     │  ├─ api/                # http client + fixture client
   │     │  ├─ honest-ui/          # capability gating helpers
   │     │  └─ format/             # number/date/locale formatting
   │     ├─ styles/                # tokens.css (@theme), base.css
   │     └─ main.tsx
   └─ api/                         # M2+
      ├─ pyproject.toml
      └─ nexus_api/
         ├─ main.py
         ├─ api/routers/            # runs.py projects.py documents.py…
         ├─ orchestration/          # pipeline stages, planner, runner, budgets
         ├─ engines/
         │  ├─ brain/  knowledge/  learn/  discover/  create/
         │  └─ visual/ simulate/ invent/ memory/ workspace/
         ├─ kernel/                 # registry, contracts, events, config, telemetry
         ├─ compute/                # numeric, units, symbolic tools
         ├─ providers/              # adapters only
         └─ storage/                # repositories, migrations
```

Naming conventions: feature folders are plural nouns; one exported symbol per public module file where
possible; no barrel files beyond `index.ts` public surfaces (barrel files hurt tree-shaking and hide cycles).

## 10. Request walkthrough (target behaviour, not current behaviour)

> User: "Summarize these three papers on urban heat islands and tell me where they disagree."

1. `POST /v1/runs` → `202` with `{runId, status: "planning"}`.
2. Interpret: 3 document references resolved to `Document` ids; locale `en`.
3. Classify: `intent: "synthesize_sources"`, `band: high`, `method: heuristic_rules` (document refs present).
4. Decompose: retrieve → compare → synthesize.
5. Select: steps map to KNOWLEDGE (retrieval) and DISCOVER (comparison); synthesis requires a provider, so
   plan records `requires: ["provider:chat"]`.
6. Validate: all three documents parsed; if one failed, `awaiting_input` with the specific document.
7. Execute with SSE: `run.stage`, `run.step.started`, `run.step.output`, `run.verification`, `run.completed`.
8. Verify: citation check confirms every claim-bearing sentence has ≥1 chunk citation; disagreement claims
   must cite ≥2 documents or be downgraded to "not found in sources".
9. Present: artifact `comparison_table` + `synthesis` with inline citation markers and an "unsourced" badge
   where applicable.
10. Feedback: user marks one claim wrong → `FeedbackEvent` stored with run/step revision for later improvement.

Every one of those steps is observable in the UI timeline; nothing is hidden behind a spinner.

## 11. Scalability path

| Stage | Change | Trigger |
| --- | --- | --- |
| Now | single API process, local storage | — |
| S1 | PostgreSQL + pgvector; background worker for parsing | documents > ~2k or multi-user |
| S2 | split long-running execution into a worker queue with same port interfaces | runs > concurrent request capacity |
| S3 | extract the hottest engine into its own service | profiling shows one engine dominating; ports already abstract it |
| S4 | read replicas, object storage for artifacts | multi-tenant |

Each step is additive because engines only know kernel ports. No step requires rewriting feature code.
