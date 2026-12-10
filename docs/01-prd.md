# 01 — Product Requirements Document (PRD)

Version 1.0 · Status: draft for approval

## 1. Problem statement

Knowledge work is fragmented. A person studying a difficult paper, researching a question, modelling a
physical system and building a tool to test an idea uses four unrelated products and manually moves context
between them. Each step loses provenance: which source supported which claim, which assumption a model
relied on, what was actually verified versus merely generated.

NEXUS addresses one narrow, defensible problem first:

> **Turn source material into structured, traceable knowledge, and then into artifacts that state what they
> are based on and what was verified.**

Everything else in the vision (adaptive learning, simulations, 3D, invention workspaces) is an extension of
that loop, not a separate product bolted on.

## 2. Product thesis

The differentiator is not "an AI chat". It is a **pipeline with explicit stages, explicit provenance and
explicit verification**, where specialized engines can be added or replaced without rewriting the platform.

```
INPUT → UNDERSTANDING → REASONING → GENERATION → INTERACTION → VALIDATION → IMPROVEMENT
```

Each arrow is an observable, logged transition with a typed payload. A user can see which stage produced an
output, which sources it used, and which checks passed, failed or were skipped.

## 3. Personas

These are hypotheses to validate, not established facts. They constrain the first milestones; they are not
marketing claims.

| Persona | Job to be done | What NEXUS must do first | Risk if wrong |
| --- | --- | --- | --- |
| **Graduate student** (primary hypothesis) | Understand dense papers, keep citations straight | Ingest PDFs, chunk, search with page-level citations, generate a sourced summary | If real users are undergrads, summaries matter more than citations |
| **Researcher / analyst** | Organize evidence around a question, track hypotheses | Collections, cross-document links, evidence tables | If they need team collaboration early, single-user design blocks them |
| **Engineer** | Model a system, test an idea quickly | Deterministic computation + visual output, not LLM math | Simulation scope could absorb the whole roadmap |
| **Educator / creator** | Turn material into lessons or explainers | Lesson outline generation, exercise scaffolding | Quality bar for pedagogy is high; LLM-only output is insufficient |

**Decision needed:** which persona is the launch target. Default assumption for the roadmap: graduate student /
independent researcher, because it forces provenance and honest verification early.

## 4. Goals and non-goals

### Goals (v1.0 platform, first 6 months)

1. A workspace that is genuinely usable for one person on one machine, with real persistence and no
   simulated AI.
2. A working knowledge pipeline: upload → parse → chunk → search → cite.
3. A visible, honest engine registry that distinguishes implemented from designed.
4. Provider-agnostic model access with at least one local adapter and one OpenAI-compatible adapter.
5. Full English + Arabic UI with correctly mirrored layouts.
6. A documented API contract that a separate backend can implement without changing the frontend domain model.

### Non-goals (explicitly out of scope for v1.0)

- Accounts, authentication, billing, subscriptions, team roles.
- Multi-tenant hosting, org administration, SSO.
- 3D scene generation from prompts; autonomous simulation authoring.
- Real-time collaboration.
- A marketplace, plugin SDK publication, or third-party developer program.
- Any claim of factual correctness beyond what a cited source says.
- Mobile native apps.

## 5. Capability inventory (single source of truth: the registry, not this table)

`docs/03-modules.md` defines the registry. This table states intent for v1.0; the registry is what the UI reads.

| Engine | v1.0 status target | First real slice | Depends on |
| --- | --- | --- | --- |
| BRAIN | `PROTOTYPE` | Deterministic intent router over a small closed intent set + visible plan | kernel only |
| KNOWLEDGE | `PROTOTYPE` | PDF/text ingest, paragraph chunking, keyword search, citations | BRAIN (routing), WORKSPACE (storage) |
| LEARN | `PLANNED` → `REQUIRES_PROVIDER` | Lesson outline from selected chunks | KNOWLEDGE, provider |
| DISCOVER | `PLANNED` | Evidence table over a collection (no synthesis claims) | KNOWLEDGE |
| CREATE | `PLANNED` | Structured markdown/JSON artifact writer | BRAIN, WORKSPACE |
| VISUAL | `PLANNED` | Deterministic 2D charts from tabular data | WORKSPACE |
| SIMULATE | `PLANNED` | One validated numeric model (e.g. projectile with unit checks) | kernel compute tools |
| INVENT | `PLANNED` | Idea comparison matrix (user-authored criteria) | WORKSPACE |
| MEMORY | `PLANNED` → `PROTOTYPE` | Explicitly saved notes only; no automatic extraction | WORKSPACE |
| WORKSPACE | `PROTOTYPE` at M1 | Projects, files list, tasks, activity — local persistence | storage adapter |

`AVAILABLE` is reserved for capability with automated tests and a documented failure mode. No engine is
`AVAILABLE` at v1.0. This is intentional and must be visible in the product.

## 6. Functional requirements

### CORE — workspace and orchestration

- **FR-CORE-01** A user can submit a request from the main workspace. The request is stored as a `Run` with
  the raw input, timestamp and locale.
- **FR-CORE-02** The system classifies the request into a closed intent set and displays the classification
  before execution when the classification is low-confidence or ambiguous.
- **FR-CORE-03** A run displays its pipeline stages and the status of each stage (`pending`, `running`,
  `succeeded`, `failed`, `skipped`) as they occur.
- **FR-CORE-04** A run that requires an unconfigured provider fails with an explicit reason and a link to
  settings, and produces no fabricated output.
- **FR-CORE-05** Every run records which engine, capability, provider and model (if any) produced each step
  output.
- **FR-CORE-06** A run can be cancelled and leaves partial results clearly marked `partial`.
- **FR-CORE-07** Runs are replayable up to the plan: the plan and its assumptions are stored even if execution
  fails.

### KNOWLEDGE

- **FR-KNW-01** Upload PDF, plain text and Markdown files; reject unsupported types with a specific message.
- **FR-KNW-02** Extraction preserves page numbers (PDF) or section offsets (Markdown/text).
- **FR-KNW-03** Search returns passages with document, page and character range, and highlights the match.
- **FR-KNW-04** Any generated artifact that used documents must list its citations; an artifact with zero
  citations used to make a factual claim must be labelled "unsourced".
- **FR-KNW-05** A document that fails parsing shows a failure reason and does not appear in search.

### LEARN

- **FR-LRN-01** A lesson is generated only from user-selected sources and states those sources.
- **FR-LRN-02** Exercises carry an answer key only when the answer was produced by a deterministic check
  (symbolic/numeric) or explicitly marked "unverified".

### DISCOVER / CREATE / VISUAL / SIMULATE / INVENT / MEMORY

- **FR-ENG-01** Each engine surface states its status and current limitations in place (not only on a docs page).
- **FR-ENG-02** Any control for an unimplemented capability is disabled with an accessible explanation.
- **FR-MEM-01** Memory items are created only by explicit user action in v1.0.
- **FR-MEM-02** The user can view, edit and delete every memory item and every project file.

### WORKSPACE

- **FR-WKS-01** Projects list, create, rename, archive.
- **FR-WKS-02** Project view shows files, tasks, artifacts and activity in one place.
- **FR-WKS-03** Empty states explain what the area is for and the first action available.

### Settings

- **FR-SET-01** Language (en/ar) switches immediately, persists, and sets document direction.
- **FR-SET-02** Appearance: dark only in v1.0 (see ADR-010); density (comfortable/compact) supported.
- **FR-SET-03** Provider configuration lists configured adapters, their reachability status and which
  capabilities they unlock. Keys are entered in the backend configuration, never the UI.
- **FR-SET-04** Privacy: local-only mode toggle, telemetry opt-in, data export and delete.

### Honesty requirements (product-level)

- **FR-HON-01** No string in the UI may imply a capability that the registry marks other than `AVAILABLE` is
  operational.
- **FR-HON-02** No pre-written model answer may be shipped as an example result. Demo data must be labelled
  "sample data".

## 7. Non-functional requirements

| ID | Requirement | Target | How measured |
| --- | --- | --- | --- |
| NFR-01 | First contentful paint, workspace, mid-tier laptop, production build | < 1.8 s | Lighthouse trace, documented run |
| NFR-02 | Initial JS for landing route (gzip) | ≤ 180 KB; workspace route ≤ 300 KB; 3D chunk lazy | `vite build` report, CI budget check |
| NFR-03 | Keyboard reachability of all interactive elements | 100% | Manual audit + axe + focus-order test |
| NFR-04 | Contrast | WCAG 2.2 AA (4.5:1 text, 3:1 UI) | Automated token contrast test |
| NFR-05 | No horizontal overflow, 320 px → 2560 px, both directions | 0 occurrences | Playwright viewport sweep at 3 widths × 2 dirs |
| NFR-06 | Locale switch without reload | < 150 ms perceived | Manual + test |
| NFR-07 | Run stage feedback latency | first stage visible < 300 ms after submit | test with fixture provider |
| NFR-08 | Crash-free session | no unhandled rejection reaches UI | global handler + error boundary test |

## 8. Success metrics (targets, not measurements)

- **Capability integrity:** 100% of engine cards match registry status (enforced by automated test).
- **Provenance:** ≥ 90% of generated knowledge artifacts carry at least one citation or are labelled unsourced.
- **Task completion:** a new user can ingest a PDF and find a cited passage without documentation (usability
  test, n ≥ 5). Not yet measured.
- **Honesty incidents:** 0 cases of a `PLANNED` capability presented as working.

No metric in this document may be reported as achieved until a measurement is recorded with its method.

## 9. Constraints

- Local-first development; no mandatory paid service.
- Frontend and backend deployments must be separable (a user can run only the frontend with local storage).
- Arabic and English from day one; RTL correctness is a release criterion, not a follow-up.
- No authentication in v1.0 ⇒ the backend must not be exposed to the public internet without an auth layer.

## 10. Open product questions

Tracked with recommendations in `docs/10-decisions.md` §5: primary persona, multi-user timing, deployment
model, simulation domain priority, numeral policy for Arabic, and whether NEXUS is open source.
