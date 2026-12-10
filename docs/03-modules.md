# 03 — Modules, Boundaries and Dependency Map

Version 1.0 · Status: draft for approval

## 1. What an "engine" is

An engine is a **module that owns a capability family**. It is not a service, not a microservice, and not a
separate deployment. It consists of:

1. **Declaration** — a static `EngineManifest`: id, name/description in both locales, status, capabilities,
   required ports, limits.
2. **Handlers** — one function per capability: `(inputs, ctx) => Promise<StepOutput>`.
3. **Guards** — input validation and capability preconditions (e.g. "provider configured").
4. **Tests** — at minimum: happy path, missing input, and the "capability unavailable" path.

An engine has no route definitions, no HTML, no UI strings beyond its own manifest labels, and no knowledge of
other engines. Cross-engine needs are declared as ports (`KnowledgeRetrievalPort`, `ArtifactWritePort`)
implemented by the owning engine and injected by the kernel at composition time.

### Engine manifest (canonical shape)

```ts
export interface EngineManifest {
  id: EngineId;                       // stable, never reused: 'knowledge'
  version: string;                    // manifest semver
  status: EngineStatus;               // AVAILABLE | PROTOTYPE | PLANNED | REQUIRES_PROVIDER | UNAVAILABLE
  name: LocalizedText;
  summary: LocalizedText;
  capabilities: CapabilityManifest[];
  ports: { requires: PortId[]; provides: PortId[] };
  limits: { maxInputBytes?: number; maxSteps?: number; timeoutMs: number };
  limitations: LocalizedText[];        // shown verbatim in the UI
  since?: string;                      // ISO date the status was last reviewed
}
```

## 2. Status semantics and governance

| Status | Means exactly | UI treatment | Test requirement |
| --- | --- | --- | --- |
| `AVAILABLE` | Implemented, tested, documented; a user can complete the task end-to-end | Normal, enabled | End-to-end test exists and passes |
| `PROTOTYPE` | Works on a constrained path; known gaps | Enabled with an inline "Preview" note listing gaps | Integration test on the supported path |
| `PLANNED` | Designed, not implemented | Card visible, primary control disabled with reason | Registry test asserts no enabled control |
| `REQUIRES_PROVIDER` | Implemented but needs a configured model provider | Enabled only when a provider passes health check; otherwise disabled with "Configure provider" link | Test both configured and unconfigured |
| `UNAVAILABLE` | Known not to work now (missing runtime, blocked dependency) | Card visible, marked, no control | Registry test asserts disabled |

Governance rules:

- The registry is **code**, in `packages/contracts` (frontend) and mirrored in `kernel/registry.py` (backend),
  with a CI test comparing them. The UI never hard-codes a status string.
- Status changes require updating `since` and adding/removing the corresponding test; a status may not be
  upgraded in a PR that does not add the test that justifies it.
- `limitations` is required for every non-`AVAILABLE` engine and is rendered in the engine detail view. This is
  the mechanism that keeps §7 of the brief enforceable rather than aspirational.

## 3. Module catalogue

Each entry: owns / does not own / first slice / status at v1.0.

### 3.1 BRAIN — orchestration

- **Owns:** interpret, classify, decompose, plan, select, budget enforcement, run lifecycle, verification
  orchestration, run event emission.
- **Does not own:** any domain transformation (summarizing, parsing, computing), model transport, persistence.
- **First slice (M2):** deterministic rule-based classifier over 4 intents (`answer_from_sources`,
  `ingest_document`, `inspect_project`, `unsupported`) + plan rendering. No LLM required.
- **Status:** `PLANNED` at v1.0 (rule router design complete; not built).
- **Risk:** becomes a god-module. Mitigation: it orchestrates only; every transformation is delegated, and its
  own code must stay under ~800 LOC or it is split into `planner/`, `runner/`, `verifier/`.

### 3.2 KNOWLEDGE — sources → structured, retrievable knowledge

- **Owns:** ingestion, extraction, normalization, chunking, indexing, retrieval, citations, collections,
  cross-document relations (later).
- **Does not own:** summarizing (LEARN/DISCOVER consume retrieval), file storage bytes (WORKSPACE/storage
  adapter owns blobs), UI.
- **First slice (M3):** PDF/text/MD ingest → per-page text → paragraph chunks with char ranges → SQLite FTS5 or
  BM25 keyword search → results with page-level citations. No embeddings, no LLM.
- **Ports provided:** `KnowledgeRetrievalPort` (`search(query, scope, limit) => Passage[]`).
- **Status:** `PLANNED`.
- **Risk:** extraction quality (scanned PDFs, columns, tables). Mitigation: v1.0 accepts text-layer PDFs only
  and says so; OCR is a labelled `UNAVAILABLE` capability, not a silent failure.

### 3.3 LEARN — adaptive learning artifacts

- **Owns:** lesson plans, explanations grounded in sources, exercises, assessments, progress records.
- **Does not own:** retrieval (consumes `KnowledgeRetrievalPort`), scheduling, grading by model (deterministic
  checks only where possible).
- **First slice (M4):** lesson outline + section explanations from selected chunks, each section citing its
  chunks. Exercises: `REQUIRES_PROVIDER`, answer keys only when a deterministic checker validates them.
- **Status:** `PLANNED` (then `REQUIRES_PROVIDER` once the slice exists).
- **Risk:** plausible-but-wrong pedagogy. Mitigation: every section must cite a source chunk; "unverified"
  badge for generated exercises without a checker.

### 3.4 DISCOVER — research assistance

- **Owns:** evidence tables, claim extraction (labelled as model-extracted), contradiction/agreement detection
  across sources, hypothesis logs, research questions.
- **Does not own:** retrieval, judging truth. It compares what sources say, with citations, and marks inference.
- **First slice:** evidence table over a collection: rows = claims, columns = source, page, verdict
  (`supports`/`contradicts`/`silent`), produced by provider extraction with human-editable cells.
- **Status:** `PLANNED` / `REQUIRES_PROVIDER`.
- **Risk:** overstating "discovery". Mitigation: the UI calls these "candidate relationships" until a human
  confirms; confirmed vs unconfirmed is a persisted field.

### 3.5 CREATE — artifacts and structured output

- **Owns:** artifact generation (markdown docs, tables, JSON schemas, code sketches, slide outlines), templates,
  artifact versioning metadata.
- **Does not own:** rendering (frontend), storage (WORKSPACE), validation of domain correctness.
- **First slice:** template-driven artifact writer with variables (deterministic) → proves the artifact
  pipeline without a provider. Then provider-assisted drafting marked as such.
- **Status:** `PLANNED`.
- **Risk:** generating code users will run. Mitigation: code artifacts are inert text with a copy button; no
  execution in v1.0 (`UNAVAILABLE` and labelled).

### 3.6 VISUAL — interaction and visualization

- **Owns:** visualization specifications (a small declarative schema), chart/scene components, camera/selection
  state contracts, 3D scene descriptors.
- **Does not own:** data (comes from KNOWLEDGE/CREATE), styling system (design tokens), image generation.
- **First slice:** `VisualSpec` → 2D chart from a table, no 3D. 3D ships as one hand-authored, lazy-loaded demo
  scene (`PROTOTYPE`) to prove the pipeline; prompt-to-3D is `UNAVAILABLE`.
- **Status:** `PLANNED`.
- **Risk:** three.js bundle and GPU variance. Mitigation: separate lazy chunk, DPR cap, `prefers-reduced-motion`,
  WebGL-absence fallback to a static chart + explanation.

### 3.7 SIMULATE — deterministic models

- **Owns:** model definitions, parameter schemas, integration/step functions, unit-aware validation, result
  series, run-time error reporting.
- **Does not own:** physical correctness claims. A model's validity range is metadata the author must supply.
- **First slice:** 2–3 closed-form models (projectile motion with drag off, RC circuit, exponential growth) with
  `pint` unit checks and an analytic-vs-numeric comparison as the built-in verification.
- **Status:** `PLANNED`.
- **Risk:** users assuming arbitrary simulation fidelity. Mitigation: every result shows model name, equations,
  validity assumptions and the verification delta; no "AI-generated simulation" claims.
- **No provider required** — this is the engine that proves NEXUS is not just an LLM wrapper.

### 3.8 INVENT — idea development

- **Owns:** idea records, criteria matrices, trade-off scoring (explicit user weights), prototype links.
- **Does not own:** market validation claims, patent/prior-art search (external service → `UNAVAILABLE`).
- **First slice:** criteria matrix with user-weighted scoring, deterministic arithmetic, exportable.
- **Status:** `PLANNED`.
- **Risk:** pseudo-objective scoring. Mitigation: weights and formula are shown; no hidden ranking.

### 3.9 MEMORY — user-controlled memory

- **Owns:** memory items, scope (global/project), retention policy, export/delete, injection policy (which items
  may be sent to a model, and with what disclosure).
- **Does not own:** silent extraction. v1.0 has no automatic memory creation.
- **First slice:** manual notes attached to a project, explicitly included per run via a toggle.
- **Status:** `PLANNED`.
- **Risk:** privacy. Mitigation: every item shows scope + "sent to provider in run X" history; global delete and
  export are one click; nothing leaves the machine in local-only mode.

### 3.10 WORKSPACE — projects, files, tasks, activity

- **Owns:** projects, file metadata (not necessarily bytes in M1), tasks, activity feed, settings, artifact index.
- **Does not own:** parsing, generation, storage engine choice (uses `Repository` ports).
- **First slice (M1):** project CRUD, task list, activity from real user actions, fixture-backed repository —
  real persistence in IndexedDB, no fake AI.
- **Status:** `PROTOTYPE` target at M1.
- **Risk:** becoming the dumping ground for features that belong in engines. Mitigation: WORKSPACE may not
  import engine code; it only links to engine surfaces.

## 4. Dependency map

Allowed edges only (everything else is a lint error):

```
                    ┌──────────────┐
                    │  contracts   │  (types only, no imports outward)
                    └──────┬───────┘
                           │
      ┌────────────────────┼─────────────────────┐
      │                    │                     │
┌─────▼─────┐        ┌─────▼──────┐        ┌─────▼─────┐
│    web    │        │    api     │        │  kernel   │
│ (features)│        │  routers   │        │ registry  │
└─────┬─────┘        └─────┬──────┘        │  events   │
      │                    │               │  ports    │
      │              ┌─────▼──────┐        └─────┬─────┘
      │              │    BRAIN   │──────────────┤
      │              └─────┬──────┘              │
      │                    │ injects ports       │
      │      ┌─────────────┴───────────────┐     │
      │      │  ENGINES (siblings, no edges)│◄────┘
      │      │  KNOWLEDGE LEARN DISCOVER    │
      │      │  CREATE VISUAL SIMULATE      │
      │      │  INVENT MEMORY WORKSPACE     │
      │      └─────────────┬───────────────┘
      │                    │
      │         ┌──────────▼──────────┐
      └────────►│ storage · providers │
                │ compute tools       │
                └─────────────────────┘
```

Port edges (runtime, arrow = "implemented by", never an import):

```
LEARN      --requires--> KnowledgeRetrievalPort  <--provides-- KNOWLEDGE
DISCOVER   --requires--> KnowledgeRetrievalPort  <--provides-- KNOWLEDGE
CREATE     --requires--> ArtifactWritePort       <--provides-- WORKSPACE
KNOWLEDGE  --requires--> BlobStorePort           <--provides-- storage adapter
BRAIN      --requires--> EngineRegistryPort      <--provides-- kernel
any engine --requires--> ModelProviderPort       <--provides-- providers (if needed)
```

### Enforcement (must be in CI from M1)

- `eslint` + `import/no-restricted-paths`: `features/A/**` may not import `features/B/**` except `features/B/index.ts`.
- `dependency-cruiser` rule set: no cycles; `packages/contracts` imports nothing from `apps/*`; `features/**`
  may not import `app/**` internals.
- Python: `import-linter` contracts — `nexus_api.engines` independent of each other; `kernel` may not import
  `engines` or `api`; `providers` may not import `engines`.
- A generated dependency report is committed per milestone so drift is reviewable.

## 5. Circular dependency risk register

| Temptation | Why it happens | Rule that prevents it |
| --- | --- | --- |
| LEARN ↔ KNOWLEDGE (LEARN writes summaries back as documents) | "the lesson should be searchable" | LEARN returns artifacts; WORKSPACE indexes artifacts as a *new* artifact type — KNOWLEDGE never imports LEARN |
| DISCOVER ↔ CREATE (evidence table is an artifact) | output shape overlap | CREATE owns artifact writing; DISCOVER returns a `VisualSpec`/table payload; both depend on `ArtifactWritePort` |
| BRAIN ↔ engines (engine wants to call the planner recursively) | multi-step engines | engines return `nextActions` suggestions; only BRAIN schedules |
| WORKSPACE ↔ everything (activity logging) | convenience | engines emit domain events; WORKSPACE subscribes. Engines never import WORKSPACE |
| web features ↔ engines UI | cross-linking | shared pieces live in `components/ui` or `lib`, not in another feature |

## 6. Module contract checks (per PR)

1. Does the change add an import that violates §4? (CI)
2. Does it change a public port signature? (requires contract version bump + both-side test)
3. Does it change engine status? (requires `since` update + test justification)
4. Does it introduce a new third-party dependency? (requires a justification line in `docs/02-architecture.md` §8)
