# 10 — Architecture Decision Records and Open Decisions

Each ADR: context, decision, alternatives, consequences (including scalability, cost and external dependencies).

## ADR-001 — Modular monolith with one network seam

**Context.** Ten capability areas, one small team, an unproven domain model.
**Decision.** One frontend deployable, one backend deployable, engines as in-process modules behind ports.
**Alternatives.** (a) Microservices per engine — operational overhead, distributed tracing, no scaling need;
(b) single-process full-stack framework (Next.js API routes) — would put Python/scientific compute in the wrong
runtime; (c) single-language Node backend — weak numeric/symbolic ecosystem.
**Consequences.** + fast iteration, simple debugging, one deploy each side. − one process must be scaled as a unit
until S2/S3 in `docs/02` §11. Scalability: additive path already designed. Cost: none. Deps: none.

## ADR-002 — Python/FastAPI backend

**Context.** Scientific computing (units, symbolic math, PDF extraction, later simulation) is materially better in
Python; the brief requires a separate FastAPI backend.
**Decision.** FastAPI + Pydantic v2, serving `/v1` REST + SSE.
**Alternatives.** Node/Fastify (single runtime, but `pint`/`sympy` equivalents are weaker);
serverless functions (cold starts, no long-lived SSE, Python packaging pain).
**Consequences.** + correct tooling for compute, OpenAPI 3.1 for free. − two runtimes, two CI jobs, two lockfiles.
Cost: none mandatory. Deps: FastAPI/uvicorn/Pydantic (all permissive).

## ADR-003 — npm workspaces monorepo with a shared contracts package

**Context.** Frontend and domain types must be shared without publishing packages.
**Decision.** Root workspace with `apps/web` and `packages/contracts`; `apps/api` added at M2 as a Python project in
the same repo (not an npm workspace).
**Alternatives.** (a) single package with `src/` only — simplest today, painful when the backend needs the same
shapes; (b) separate repositories — version coordination overhead for one team; (c) pnpm/turbo — extra tooling
without a need at this size.
**Consequences.** + one `npm ci`, type sharing with no publish step. − occasional hoisting confusion. Reversible
before M2 at low cost. Cost/deps: none.

## ADR-004 — Hand-authored TS contracts now, Pydantic→OpenAPI 3.1 as authority later

**Context.** M1 has no backend, but the UI must be written against the real shape.
**Decision.** `packages/contracts` is the source of truth through M2. From M3, Pydantic models generate OpenAPI 3.1
(FastAPI default), a typed client is generated with `@hey-api/openapi-ts`, and CI diffs generated types against
`contracts`.
**Alternatives.** GraphQL (schema-first but adds a server + client layer for one consumer); tRPC (TypeScript-only,
impossible with Python); hand-maintained duplicate types forever (drift).
**Consequences.** + no drift, no codegen in the critical path at M1. − one migration step at M3, and generated code
must never be edited by hand. `openapi-typescript` is in maintenance mode, so Hey API is chosen; pin its version.
Cost: none. Deps: `@hey-api/openapi-ts` (dev only).

## ADR-005 — Capability registry as code, with CI parity

**Context.** The product's core promise is that status is honest.
**Decision.** Engine/capability manifests are typed constants in `contracts` and mirrored in the Python kernel; CI
asserts parity and asserts that non-`AVAILABLE` capabilities have no enabled entry point.
**Alternatives.** DB-driven registry (runtime-editable, but unreviewable and easy to drift); hard-coded UI strings
(current practice in most demos, unenforceable).
**Consequences.** + status changes are reviewable diffs, honesty is testable. − a status change is a two-file change.
Cost: none.

## ADR-006 — Typed pipeline with a stored plan, not a prompt chain or agent framework

**Context.** The brief demands interpret → classify → decompose → select → validate → execute → verify → present,
with provider independence.
**Decision.** Implement the stages explicitly; persist `ExecutionPlan` + `RunStep`s + events; engines are called by
the runner with validated inputs.
**Alternatives.** (a) one large prompt per request — unexplainable, unverifiable, provider-shaped;
(b) an agent framework (LangGraph/AutoGen-style) — helpful abstractions but adds a heavy dependency and hides the
control flow we specifically need to show; (c) queue-of-jobs without a plan — no user-visible reasoning.
**Consequences.** + observable, testable, cancellable, budgetable. − more code than a prompt chain; planner quality
is now our problem (rule-based first, model-assisted later). Scalability: runner can move to a worker queue
unchanged. Cost: none. Deps: none.

## ADR-007 — Deterministic verification tools; the model is never the verifier

**Context.** LLMs are unreliable at arithmetic, units and factual verification.
**Decision.** Verification checks are a closed set implemented in `compute/` and content checks (citations, schema,
coverage). `VerificationReport` lists executed and skipped checks; absence of checks is `skipped`.
**Alternatives.** (a) LLM self-critique — cheap, unmeasurable reliability, false assurance;
(b) human review only — correct but doesn't scale to every run; retained as the `human_review` check kind.
**Consequences.** + claims about verification are defensible. − some outputs remain honestly unverified; that is
the intended product behaviour. Cost: none (SymPy/pint are permissive).

## ADR-008 — Provider abstraction via ports + three adapters

**Context.** Must support different providers and local models without permanent dependence.
**Decision.** `ModelProvider` protocol (`chat`, `stream_chat`, `embed`, `health`); adapters: mock (test-only),
local HTTP (Ollama/llama.cpp style), OpenAI-compatible (with configurable `base_url`). Vendor SDKs confined to
adapter modules; engines import ports only.
**Alternatives.** (a) a unified AI SDK (Vercel AI SDK, LiteLLM proxy) — faster to start, but adds a dependency that
becomes the new lock-in and hides capability differences we need to surface; (b) per-vendor SDKs — N integrations,
N error models.
**Consequences.** + adding a provider is one file. − we own retry/stream/tooling semantics; capability negotiation
must be explicit. Cost: none. Deps: `httpx` only.

## ADR-009 — Radix primitives for interactive components

**Context.** Dialogs, menus, tabs and tooltips must be keyboard- and screen-reader-correct in LTR and RTL.
**Decision.** Use Radix Primitives (unstyled, MIT) for those behaviours; style everything with our tokens.
**Alternatives.** (a) hand-rolled — a11y bugs, focus-trap edge cases, RTL positioning work;
(b) React Aria Components — excellent i18n semantics, slightly heavier API; kept as the fallback if Radix's RTL
placement proves wrong in the M1 spike; (c) a full design system (MUI/Chakra) — fights the bespoke dark aesthetic.
**Consequences.** + correct behaviour without adopting a look. − another dependency; verify RTL menus in a spike.
Cost: none.

## ADR-010 — Dark-only interface in v1.0

**Context.** Brief specifies a dark professional environment; light mode doubles token/contrast/visual QA.
**Decision.** Ship dark only; tokens are semantic so a light theme is a token map, not a rewrite.
**Alternatives.** Dual theme now — more surface to verify, no user demand yet.
**Consequences.** + fewer contrast and visual states to certify. − no light mode for users who need it (accessibility
note: high-contrast dark is not a substitute for a light option; revisit after v1.0).

## ADR-011 — Local-first storage behind a repository port, Postgres later

**Context.** No auth, no hosted infrastructure, but persistence must be real.
**Decision.** M1 uses IndexedDB via `NexusApi`; M2 files + SQLite on the API host; M5 PostgreSQL + pgvector. All
behind the same `Repository` interfaces.
**Alternatives.** Backend-first (blocked on API existence); in-memory only (loses data, can't demo honestly);
a hosted BaaS now (paid/external dependency the brief forbids).
**Consequences.** + usable product without a server, no vendor. − two storage implementations to keep in parity;
IndexedDB eviction risk (export reminders). Cost: none.

## ADR-012 — Keyword retrieval before embeddings

**Context.** Retrieval quality is unknown; embeddings add a provider requirement, cost and an index to operate.
**Decision.** M3 ships BM25/SQLite FTS5 with page-level citations. Embeddings and hybrid retrieval arrive at M5 only
if a fixed evaluation set shows a real gain.
**Alternatives.** Embeddings day one — better recall in theory, but requires a provider before the product can
retrieve anything, and unmeasured.
**Consequences.** + knowledge works offline with zero cost; retrieval is explainable. − weaker semantic matching
until M5 (synonyms, paraphrase). Measured before/after at M5.

## ADR-013 — Charts and 3D do not mirror in RTL

**Context.** Mirroring a coordinate system changes the meaning of data.
**Decision.** UI chrome mirrors; chart axes, timelines, code, formulas and canvases stay LTR; labels are translated
and text alignment inside labels follows the locale.
**Alternatives.** Full mirroring — visually consistent, but reverses perceived trends and breaks convention for
technical readers.
**Consequences.** + correct data reading; requires an explicit rule (and a test) so it is not "fixed" later.

## ADR-014 — Western numerals by default in Arabic

**Context.** Source documents, page numbers and citations use Western numerals; Arabic-Indic numerals are
regionally preferred by some users.
**Decision.** Default `western`; `arabic_indic` available as a preference; identifiers, code and citations always
Western.
**Alternatives.** Arabic-Indic default — culturally closer for some audiences, but breaks citation matching and
copy/paste with sources.
**Consequences.** + consistency with sources. − one more preference to test. Confirm with Arabic-speaking users.

## ADR-015 — Loopback by default, shared token for network mode (implemented)

Supersedes the original "no authentication" decision. The API now checks the raw socket peer, requires an exact
`Origin` for state-changing requests, and supports an explicit, token-gated network mode. It still has no user
accounts; the token is one shared secret.

## ADR-016 — Provider destinations are validated, pinned and allowlisted

**Context.** A provider URL is user input that the server then fetches. Without a policy this is a confused-deputy
and credential-exfiltration path (SSRF), including DNS rebinding.
**Decision.** `providers/trust.py` canonicalizes the URL, classifies every DNS answer as loopback, private or public,
and enforces: HTTP or HTTPS on loopback port 11434 or an approved port; private ranges only with explicit approval;
public only over HTTPS with an allowlisted host. `providers/transport.py` then connects to a validated IP with a
custom httpcore network backend, keeping the original hostname for `Host` and TLS SNI. Redirects are refused, so a
key cannot follow a 3xx. Environment proxies are disabled for provider calls.
**Alternatives.** Post-resolution re-check (TOCTOU remains) — rejected. A DNS-pinning dependency — rejected: the
installed httpcore exposes `network_backend`, so no new dependency was needed.
**Consequences.** + rebinding-safe and testable. − a provider IP change requires a new request (fine, validation runs
per request); HTTPS public providers need their host added explicitly.

## ADR-017 — Provider keys live in Windows Credential Manager, bound to one endpoint

**Context.** Keys were stored as plaintext JSON in SQLite.
**Decision.** Keys are written to the Windows vault through keyring, read back and verified, then referenced from
SQLite by `secretRef` plus an endpoint fingerprint. Migration is a crash-safe state machine (`pending` → `active`,
`orphan` for detached keys) and keeps the legacy value usable if the store fails. A key is never attached to a
different endpoint: an endpoint change detaches it and asks for re-entry. Cleanup uses `secure_delete`, a WAL
checkpoint and `VACUUM`. If the Windows backend is unavailable, NEXUS uses a session-only in-memory store and says so;
it never falls back to plaintext.
**Consequences.** + no plaintext keys after migration. − SSD wear-levelling means physical erasure cannot be proven;
keys do not survive a restart when only the session store is available.

## ADR-018 — PDF parsing runs in bounded, isolated worker processes

**Context.** `pypdf` is CPU-bound and was called inside the request path with no page, size or queue boundary.
**Decision.** `knowledge/pdf_pool.py` runs one spawned process per job (no database, no credentials, no network
client), with at most 2 active and 8 waiting jobs, a 20 s wall-clock timeout, page/character/chunk limits, and a
Windows Job Object process-memory limit when assignment succeeds. If the Job Object is unavailable, a monitoring
thread terminates over-limit workers and the API reports `monitored` (best effort), never `job_object`.
Persistence is one transaction: a failure leaves no document, page or chunk rows.
**Alternatives.** Threads — the GIL and shared memory make limits weaker. A persistent worker pool — more state and
no hard per-job memory limit. A new dependency — not needed; `multiprocessing` and `pywin32` are available.
**Consequences.** + bounded concurrency and honest memory reporting. − process spawn adds tens of milliseconds per
PDF; the exact enforcement mode is machine-specific and visible on `/v1/health`.

## ADR-019 — Runs always reach a terminal state; interrupted runs are not retried

**Context.** An unexpected exception could leave a run in `running` forever, and a restart left stale runs.
**Decision.** `Runner.execute` wraps the pipeline and marks any unfinished run `failed` with `internal_error`.
On startup, `queued`/`planning`/`running` runs are marked failed with a detail that says they were interrupted and
were not retried. Provider health is cached and probed with a 3 s ceiling only on explicit request, never during
startup or `GET /settings`.
**Consequences.** + no permanently active runs and a fast shell. − interrupted work must be re-submitted by the user.

---

## ADR-020 — Original record: no authentication in v1.0, loopback-only API

**Context.** Brief forbids auth/payments now, but a local API without auth is dangerous if exposed.
**Decision.** No auth code. API binds `127.0.0.1`; binding elsewhere requires an explicit flag plus a startup
warning. Any hosted deployment is blocked until auth + per-user scoping exist.
**Alternatives.** Early minimal auth — more scope now, blocks the foundation milestone; no API at all — blocks M2
capabilities.
**Consequences.** + focused scope. − NEXUS is single-user and local until the auth track. This is a hard gate, not a
preference.

---

## 5. Open decisions requiring your input

Recommended defaults are chosen so work can continue if you do not answer; each can be changed cheaply before the
milestone that depends on it.

| # | Decision | Why it matters | Recommended default | Latest point to decide |
| --- | --- | --- | --- | --- |
| D1 | **Primary persona** for the first usable slice: graduate student/researcher, engineer, educator, or creator | Determines which engine slice ships first (KNOWLEDGE vs SIMULATE vs LEARN) | Graduate student / independent researcher | Before M3 (already assumed in the roadmap) |
| D2 | **Deployment model**: local desktop-style app, self-hosted server, or hosted SaaS | Decides whether auth/multi-tenancy is urgent and whether Postgres lands earlier | Local-first, self-hostable; hosted later | Before M5 |
| D3 | **AI availability now**: is a local model installed (Ollama/llama.cpp), do you have any hosted key, or should everything stay gated? | Without a provider, LEARN/DISCOVER/CREATE drafting cannot be tested; the roadmap then proves the pipeline with deterministic engines only | Build adapters + mock; keep generation `REQUIRES_PROVIDER` until a real provider is configured | Before M2 exit |
| D4 | **Multi-user timing**: single-user through v1.0, or accounts needed earlier | Accounts change storage scoping, API auth, and the settings/privacy surfaces | Single-user through v1.0 | Before any hosted deployment |
| D5 | **Simulation domain priority**: mechanics, electronics, chemistry, data/statistics | Each needs its own validated model set; cannot be generic in v1.0 | Mechanics + electronics (2–3 closed-form models) | Before M6 |
| D6 | **Arabic numeral policy**: Western default vs Arabic-Indic default | Affects citations and data entry conventions | Western default, Arabic-Indic as a setting (ADR-014) | Before M3 |
| D7 | **Licensing / openness**: private, open source, or source-available | Affects dependency license policy, contribution docs, and whether a public roadmap is expected | Private during foundation; decide before any public release | Before first public release |
| D8 | **Offline requirement**: must NEXUS work fully offline with a local model, or is cloud acceptable when configured? | Drives local adapter priority and whether embeddings can be remote | Fully usable offline for knowledge work; cloud optional | Before M5 |
| D9 | **Citation strictness**: block unsourced factual claims outright, or allow them with a badge? | A product-ethics decision, not a technical one | Allow with a prominent `unsourced` badge, never silently | Before M3 |
| D10 | **Brand surface**: is "NEXUS" the shipping name and is there an existing visual identity to honour? | Affects landing copy and logo/token work in M1 | Use NEXUS as specified, no logo generated; typographic wordmark only | Before M1 UI polish |
