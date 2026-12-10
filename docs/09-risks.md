# 09 — Risks, Limitations and Quality Review

Version 1.0 · Status: draft for approval

## 1. Risk register

Scoring: likelihood (L) and impact (I) on 1–5. Owner is a role, since no team exists yet.

| # | Risk | L | I | Mitigation | Early warning signal |
| --- | --- | --- | --- | --- | --- |
| R1 | **Scope collapse** — ten engines attempted at once; nothing finishes | 5 | 5 | Strict milestone gates; M1 ships one honest shell; each slice must end at a usable path | more than one engine `PROTOTYPE` with no `AVAILABLE` capability |
| R2 | **Honesty drift** — placeholders accumulate as if functional | 4 | 5 | Registry is code, status honesty test in CI, `limitations` mandatory, review checklist | a "Generate" button with no backend path behind it |
| R3 | **LLM over-trust** — users treat synthesis as verified fact | 4 | 5 | Citations mandatory for factual claims; `unsourced` badge; `VerificationReport` shows skipped checks | artifacts shipping without citations |
| R4 | **Retrieval quality** — wrong passages ⇒ confidently wrong answers | 4 | 4 | Evaluate on a fixed query set; show passages to the user; no answer without retrieved evidence | citation coverage falling below ~90% on the eval set |
| R5 | **PDF extraction fidelity** — columns, tables, scans | 4 | 3 | Accept text-layer PDFs only in v1.0; explicit failure state; OCR marked `UNAVAILABLE` | parse failure rate > 10% on the test corpus |
| R6 | **Provider instability / cost** | 4 | 3 | Adapter retries with backoff; per-run budgets; local adapter first; usage shown per run | runs failing with `provider_rate_limited` |
| R7 | **RTL regressions** — mirrored layout bugs, Arabic typography | 3 | 3 | Logical properties enforced by lint, direction tests, Arabic font rules, milestone screenshot review | physical-property lint violations appearing |
| R8 | **Accessibility debt** on a dark, dense UI | 3 | 4 | Token contrast test, axe in CI, keyboard-first shell from M1 | low-contrast token pairs merging |
| R9 | **Bundle bloat** (three.js, charts, icons) | 4 | 3 | Lazy chunks, size budgets in CI, per-import icons | workspace route crossing 300 KB gzip |
| R10 | **Two runtimes** (Node + Python) doubling CI/ops work | 4 | 2 | Two small CI jobs, one lockfile each, Dockerfile per app at M2+ | CI time > 15 min |
| R11 | **Security of ingestion** (parser exploits, XSS via text) | 2 | 5 | Subprocess with timeout, magic-byte validation, text-only rendering, CSP | parser crash/loop on a crafted file |
| R12 | **Public exposure without auth** | 3 | 5 | Loopback bind + warning flag; auth is a hard gate before any hosted deployment | a tunnel/port-forward in use |
| R13 | **Simulation credibility** — users over-trust a model outside its validity range | 3 | 4 | Validity assumptions displayed, analytic-vs-numeric delta, no "AI simulation" language | results shown without assumptions block |
| R14 | **Vendor lock-in creep** through convenience imports | 3 | 3 | Import-linter rules: engines may not import provider SDKs | an SDK import outside `providers/` |
| R15 | **Data loss in local mode** (IndexedDB eviction) | 3 | 4 | Export reminder, storage-persistence request API, optional export-on-schedule | quota errors |
| R16 | **Maintenance surface** — 10 modules, 2 languages, 2 locales | 4 | 3 | Fewer capabilities, better documented ports, no speculative abstractions | PRs touching core ports per feature |

## 2. Technical limitations to state in the product (not just the docs)

These must appear in the engine detail view (`limitations`) because they are the boundary between "designed" and
"true":

1. **No factual verification.** NEXUS can check that a claim cites a source and that the source says something
   similar; it cannot establish truth.
2. **No guaranteed extraction fidelity** for tables, figures, equations or scanned pages in v1.0.
3. **Model output is probabilistic.** Identical inputs may produce different outputs, even at low temperature.
   Determinism is a property of the deterministic engines only.
4. **Math belongs to compute tools, not the model.** Any numeric result shown as verified comes from
   `compute/`, with units checked.
5. **No code execution.** Generated code is inert text in v1.0; nothing runs it.
6. **No prompt-to-3D.** One hand-authored scene is a demo of the rendering path, not a generation capability.
7. **Simulations cover a small, explicit model set** with stated validity ranges; they are not general physics.
8. **Arabic support is UI-complete but not NLP-complete**: search uses the same tokenizer as English in v1.0;
   Arabic morphological search is `PLANNED`.
9. **Memory is manual.** No automatic extraction, no cross-project inference.
10. **Local data is not encrypted at rest** in v1.0.

## 3. Architectural contradictions found in review (and how they were resolved)

| # | Tension | Resolution |
| --- | --- | --- |
| C1 | "Ten engines" vs "do not build ten systems" | Engines are **module boundaries + registry entries**; only the slices in `docs/08` §2 are built. Status field makes the gap explicit. |
| C2 | "Separate Python backend" vs "no unnecessary backend services now" | M1 runs frontend-only against the same `NexusApi` port; the API exists from M2 when a capability genuinely needs a server. The seam is designed now, built when needed. |
| C3 | BRAIN orchestrates everything vs engines must be independent | BRAIN depends on the **registry and ports**, never on concrete engines; engines declare ports and never call the planner. Cycle rule in `docs/03` §4–5. |
| C4 | Provider independence vs streaming UX | Streaming is a **NEXUS-level SSE contract**; adapters internally stream or buffer. The UI never sees a vendor stream format. |
| C5 | Verification requirements vs "generated content" | Verification is a **report with skipped checks**, not a badge. Nothing renders success without an executed check. |
| C6 | Arabic-first support vs mirrored charts | Policy: chrome mirrors, **data axes do not** (ADR-013). Documented and tested, not incidental. |
| C7 | "Premium dark UI" vs WCAG AA on low-contrast accents | Tokens are contrast-tested in CI; accent colors are for large UI elements and borders, body text uses `--color-text`. Cyan is a data/accent color, never body copy. |
| C8 | Monorepo structure vs "avoid unnecessary complexity" | Two workspaces only (`web`, `contracts`). No build orchestration tool. Alternative (single package) is documented in ADR-003 and can be reversed at low cost before M2. |
| C9 | No auth vs future multi-user | `ownerId`/`actorId` exist but optional; all repository methods take an actor context so scoping is additive. Loopback-only enforced meanwhile. |
| C10 | "Memory" product promise vs "no silent learning" | v1.0 memory is user-authored only; automatic extraction is a separate, opt-in, disclosed capability if it ever ships. |

Remaining tensions (accepted, monitored): two runtimes; Python ecosystem quality variance across parsers; the
product's ambition will always exceed the registry, which is why the registry is treated as a first-class artifact.

## 4. Open research questions (identify, then verify — do not assume)

| Question | Why it blocks a decision | Where to verify |
| --- | --- | --- |
| Which PDF extraction approach preserves reading order + page mapping best for academic papers? | Knowledge MVP quality; citation accuracy | Benchmark `pypdf` vs `pdfminer.six` on 20 real two-column papers; record page/order accuracy by hand |
| What is pgvector + HNSW recall/latency at 100k and 1M chunks on target hardware? | Whether vectors are worth the operational cost (M5) | pgvector documentation + a local benchmark before committing |
| How reliable is JSON-mode structured output per provider adapter? | Artifact generation validity; retry policy design | Fixed-prompt contract tests against each configured model; measure schema-valid rate |
| Does an Arabic-aware tokenizer materially improve retrieval over the English tokenizer on Arabic PDFs? | Arabic search quality claim | Build a 30-query Arabic eval set; compare tokenizers before claiming support |
| What is the real cost per typical run for cloud providers? | Budget defaults and user-facing cost display | Price pages of the chosen providers + measured token counts from 20 real runs |
| Are React Three Fiber v9 + drei v10 stable enough for the single demo scene? | Whether VISUAL's 3D path ships at M6 or slips | Prototype the scene in M1 as a spike; check R3F release notes for breaking changes |
| What accessibility issues are specific to Arabic screen-reader output? | i18n a11y correctness claim | Test with NVDA + Arabic voice and VoiceOver; record findings |
| Does Radix (or an alternative) handle RTL popover/menu placement correctly? | Component library choice (ADR-009) | Spike: menu, dialog, tooltip in `dir="rtl"` with keyboard nav |

No claim in this specification rests on an unverified external finding. Where a number is a target, it is labelled
as a target (`docs/01` §7–8) and must be measured before being reported as achieved.
