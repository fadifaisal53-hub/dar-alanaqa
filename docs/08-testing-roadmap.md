# 08 — Testing Strategy, Acceptance Criteria, Roadmap

Version 1.0 · Status: draft for approval

## 1. Test strategy

Testing exists to protect three things: **contracts**, **honesty**, and **the pipeline's observable behaviour**.
Coverage percentage is not a goal; coverage of the kernel, orchestration and status registry is.

| Layer | Tool | Scope | Gate |
| --- | --- | --- | --- |
| Domain/unit | Vitest | reducers, formatters, planners, chunkers, validators | every PR |
| Component | Vitest + Testing Library | status pills, gated controls, tables, forms, run timeline | every PR |
| Contract | Vitest (zod schemas) + pytest (Pydantic) | every DTO used at the API edge | every PR after M2 |
| Integration (API) | pytest + httpx | run lifecycle, SSE event order, error envelopes, upload limits | every PR after M2 |
| E2E | Playwright | 5 critical journeys, both locales, 3 viewports | every PR (chromium only), nightly (all 3 browsers) |
| Accessibility | `@axe-core/playwright` | six routes × 2 locales | every PR |
| Visual/RTL | Playwright screenshots | 6 routes × (ltr, rtl) × (1440, 390) | milestone review, not per PR |
| Performance | build-size assertion + Lighthouse script | budget table (`docs/07` §4) | every PR (size), milestone (Lighthouse) |
| Dependency hygiene | `npm ci`, `pip install --require-hashes` (M2+), audit in CI | lockfile integrity | every PR |

Test data policy: fixtures are labelled **sample data** in the UI when displayed. No fixture may be shaped to look
like a real model answer (`FR-HON-02`). `MockProvider` is enabled only with an explicit env flag and is never
reachable from a production build.

### 1.1 Tests that must exist at M1 (they encode the product's promises)

1. **Status honesty:** for every engine with `PLANNED` or `UNAVAILABLE`, every control that would start it is
   disabled and has an accessible reason; and no card claims an operational verb ("Generate", "Run") without the
   gating state.
2. **Registry parity:** the frontend registry matches the documented status table (single source, asserted).
3. **Locale completeness:** every key used in components exists in `en`; `ar` missing keys are reported (warning at
   M1, error at M3).
4. **Direction:** `<html dir>` is `rtl` for `ar`; `ltr` for `en`; a test asserts no `left-*`/`right-*` classes in
   feature code.
5. **No overflow:** 320/768/1440 px × ltr/rtl asserts `scrollWidth <= clientWidth + 1`.
6. **Persistence:** created project/task survives reload (IndexedDB adapter).
7. **Error surface:** a forced storage failure renders `ErrorState` with retry, not a blank screen.

### 1.2 Tests that must exist by M2–M3

8. **Run lifecycle:** `202 → stage events in order → terminal event`; the persisted event log replays correctly after
   a simulated disconnect.
9. **Provider gating:** a capability requiring a chat provider fails with `provider_unconfigured` and produces zero
   step outputs — asserted on the payload, not just the UI.
10. **Budget:** a run exceeding `maxSteps` or wall clock ends `failed|partial` with `budget_exceeded`.
11. **Cancellation:** cancelling closes the provider request (asserted via the fake adapter) and marks the run
    `cancelled` with partial steps preserved.
12. **Citation integrity:** every `Citation.chunkId` resolves to a chunk whose text contains `quote` at
    `charRange` (fuzz with 100 generated cases).
13. **Upload rejection:** oversize, wrong magic bytes, and `.docx` are rejected with the documented codes.
14. **INVALID JSON from model:** structured-output steps validate against schema; on failure the step is `failed`
    with `schema` check result, not a partially parsed object.
15. **No verification masquerading:** a step with no checks renders `status: skipped`, never `passed`.

### 1.3 Out of scope for now

Load testing at multi-tenant scale, penetration testing, fuzzing the PDF parser (revisit before any hosted
deployment), visual regression at every PR, mutation testing.

## 2. Milestones and acceptance criteria

Estimates are engineering estimates in person-weeks for one experienced full-stack engineer, not commitments.

### M0 — Architecture (this document set) · done when approved

Exit criteria:
- Product scope, module boundaries, API shape and domain model approved.
- The three blocking decisions (§4) answered.
- No application code written.

### M1 — Frontend foundation + honest shell · ~2–3 weeks

Scope:
1. npm workspaces, Vite + React 19 + TS strict, Tailwind v4 `@theme` tokens, ESLint (boundaries, a11y, i18n rules).
2. Router + app shell (rail, topbar, mobile tabs), error boundaries, empty states.
3. Design system primitives listed in `docs/04` §4.4 (only what the six routes use).
4. i18n/RTL: `en` + `ar`, direction provider, Arabic font loading, locale switching, logical-property lint.
5. Landing page (identity, honest capability summary, entry).
6. Workspace, Projects, Project detail (tabs), Engine explorer + detail, Settings (language/appearance/privacy),
   Knowledge library **UI only** (upload disabled with "available when the knowledge pipeline ships").
7. `NexusApi` local implementation: IndexedDB persistence for projects/tasks/activity; fixture registry with real
   statuses; no model calls anywhere.
8. CI: typecheck, lint, unit, a11y, overflow, status honesty, build-size budget.

Exit criteria (all must pass):
- `npm ci && npm run build` clean; budgets met (≤180 KB landing, ≤300 KB workspace gzip).
- Six routes render in `en` and `ar`, 320/768/1440 px, zero horizontal overflow.
- axe: no serious/critical issues on six routes × 2 locales.
- Status honesty tests green; no enabled control for a non-`AVAILABLE` engine.
- Project/task creation persists across reload.
- README documents install, dev, build, and exactly what is not implemented.

**M1 is the first milestone to build. Nothing beyond it may be started before its exit criteria pass.**

### M2 — API skeleton, orchestration, providers · ~3 weeks

1. FastAPI app factory, error envelope, loopback bind, CORS/Origin check, structured logs with redaction.
2. Kernel: registry (parity test with the TS registry), ports, event bus, config validation, budgets.
3. BRAIN: rule-based classifier (4 intents) + planner + runner + SSE + cancellation + persisted event log.
4. Providers: `LocalHttpProvider`, `OpenAICompatibleProvider`, `MockProvider` (test-only), health probes.
5. Routers: health, registry, projects, runs, settings. Frontend `HttpNexusApi` behind the same port.
6. `REQUIRES_PROVIDER` gating proven end to end with a real local model or with no provider configured.

Exit: a run shows real stages and an honest failure when no provider exists; SSE reconnect replays; budgets and
cancellation tested; no key material in any response or log.

### M3 — Knowledge pipeline · ~3–4 weeks

1. Upload (size/magic validation, dedupe by hash), extract with page boundaries, chunk with char ranges.
2. Storage: files + SQLite; FTS5/BM25 retrieval; passage API with citations.
3. Run integration: `answer_from_sources` = retrieve → (provider optional) → answer with citation markers.
4. Document detail UI: page text, search, citation jump-to-range, parse failure states.
5. Citation integrity tests; parse timeout in a worker.

Exit: 20-document corpus ingested; a question returns cited passages; a document with no text layer fails
explicitly; retrieval p95 < 300 ms on the corpus (measured, not assumed).

### M4 — Learning, artifacts, memory · ~3–4 weeks

1. LEARN lesson outline + sections from selected chunks (provider gated), citations required per section.
2. CREATE template-driven artifact writer (deterministic) + provider draft path; artifact versioning + viewer.
3. MEMORY manual notes with disclosure audit and per-run inclusion toggle.
4. Privacy: export bundle, delete-all with confirmation, local-only mode enforcement (test that remote adapters are
   never called).

Exit: an artifact is created from a real run, shows its citations and verification state; export produces a valid,
re-importable bundle; deleting data leaves no rows and no blobs.

### M5 — Persistence and retrieval upgrade · ~3 weeks

1. PostgreSQL + Alembic migrations + repositories; pgvector embeddings behind the same retrieval port.
2. Hybrid retrieval (keyword + vector) with explicit `scoreMethod`, evaluated on a fixed 50-query set.
3. Background worker for parsing/embedding with retries and progress.
4. Decision recorded from measurement: keep, tune, or drop vectors.

Exit: retrieval quality measured before/after on the same query set; no regression in citation integrity; migration
script from local SQLite documented.

### M6 — Visual + Simulate first slices · ~3–4 weeks

1. VISUAL: declarative `VisualSpec` → 2D chart with accessible data-table alternative; one hand-authored 3D demo
   scene, lazy-loaded, with fallback.
2. SIMULATE: 2–3 models with `pint` unit checks, analytic-vs-numeric verification report, validity assumptions shown.
3. Charts and 3D reviewed in both locales for RTL behaviour.

Exit: a simulation result displays equation, parameters, assumptions, and the verification delta; 3D chunk stays
inside budget; reduced-motion and no-WebGL fallbacks verified.

### Later (not scheduled)

Authentication and multi-tenancy (mandatory before any public deployment), collaboration, INVENT/DISCOVER full
slices, plugin SDK, mobile apps, hosting/ops runbook.

## 3. Definition of done (per increment)

1. Types compile under `strict`; no `any` introduced without a comment justifying it.
2. New behaviour has a test at the lowest layer that can observe it.
3. Errors use `NexusErrorCode`; no bare `throw new Error('...')` surfaced to the UI.
4. Both locales covered; no hard-coded user-visible English in components.
5. Engine status changed? Registry + `since` + limitations + test updated in the same change.
6. Budgets unchanged or an explicit note explains the increase.
7. Docs updated when a contract or an architectural rule changes.

## 4. Blocking decisions before M1 starts

| # | Decision | Default if unanswered |
| --- | --- | --- |
| D1 | Primary persona for the first usable slice | Graduate student / independent researcher |
| D2 | Backend runtime timing: build the FastAPI seam in M2 as planned, or keep M1-only longer | Build M2 as planned |
| D3 | Which provider(s) are available for real testing (local model installed? any hosted key?) | Build adapters + mock; gate all generation behind `REQUIRES_PROVIDER` |

Everything else in `docs/10-decisions.md` §5 can be answered during M1 without blocking.
