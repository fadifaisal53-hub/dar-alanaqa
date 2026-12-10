# NEXUS

A modular, provider-agnostic environment for knowledge work, learning, research and creation.
The product loop is explicit:

```
INPUT → UNDERSTANDING → REASONING → GENERATION → INTERACTION → VALIDATION → IMPROVEMENT
```

**Current state: milestone 2 plus the first knowledge slice.** The interface persists through a
local FastAPI service. Requests are classified by keyword rules and streamed over SSE. Documents
are ingested page by page, split into passages with character ranges, retrieved with BM25, and
answered **only with verbatim quotes** — no model provider is configured and no prose is generated.

## Run it

Requires Node 20.19+ (developed on Node 24) and Python 3.11+.

```bash
npm install
py -3 -m pip install -r apps/api/requirements.txt   # once
npm run api     # http://127.0.0.1:8000  (terminal 1)
npm run dev     # http://127.0.0.1:5173  (terminal 2)
```

Vite proxies `/v1` to the API on loopback. Data lives in `apps/api/.data/nexus.db` (git-ignored).

### Provider security (optional)

`Settings → Model provider` accepts an OpenAI-compatible endpoint. Default policy: `http://127.0.0.1:11434`
(Ollama) or HTTPS for a host you allowlist. Private/LAN addresses and other loopback ports need explicit approval in
the same panel. A configured key is stored in Windows Credential Manager, bound to that endpoint; changing the
endpoint requires re-entering it. `/v1/health` reports the real secret backend and the PDF memory-enforcement mode.

### PDF limits

PDF parsing runs in a separate process: 2 active workers, 8 waiting, 20 s timeout, 512 MB target, 500 pages,
5,000,000 characters, 100,000 characters per page, 10,000 chunks. Excess uploads get `429 resource_busy`. Every
value is configurable through `NEXUS_PDF_*` environment variables (see `docs/07-security-privacy-performance.md`).

`npm run api` runs `apps/api/run_api.py`. It binds `127.0.0.1` only and refuses any other
address while network mode is off.

### Local API security (default)

- The raw socket peer must be a loopback address (`127.0.0.0/8` or `::1`). Nothing else is local.
- Forwarded headers (`X-Forwarded-For`, `X-Real-IP`, `Forwarded`) are never read.
- State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) must carry an exactly allowlisted
  `Origin`. Missing, `null`, malformed or untrusted origins get `403`.
- CORS preflight is answered before the access checks and runs no application code.
- `X-Nexus-Client` and other static headers are not credentials.

### Network mode (explicit opt-in)

```bash
py -3 -c "import secrets;print(secrets.token_hex(32))"   # make a token
NEXUS_ALLOW_NETWORK=1 NEXUS_API_TOKEN=<token> \
  py -3 apps/api/run_api.py --host 0.0.0.0
```

The token must decode to at least 32 random bytes (hex or Base64). Every request then needs
`Authorization: Bearer <token>`. This is one shared token, **not** user accounts. The browser
client does not send it, so the bundled UI stays a local-mode client; SSE in network mode needs
an `Authorization` header that `EventSource` cannot send. See `docs/07-security-privacy-performance.md`.

Other commands:

```bash
npm run typecheck    # tsc --noEmit, strict
npm run build        # typecheck + production build
npm run test:api     # pytest: parity, lifecycle, documents, citations, eval baseline
npm run eval         # retrieval baseline over the sample corpus
npm run registry:export   # regenerate the Python registry from the TypeScript source
```

The interface is bilingual (English / العربية). Use the language control in the top bar or
**Settings → Language**; the choice is stored by the API.

## What actually works

| Area | State | Notes |
| --- | --- | --- |
| Workspace shell, navigation, responsive layout | Working | Rail on desktop, bottom tabs on mobile, skip link |
| English + Arabic, LTR/RTL | Working | Locale persisted by the API; `<html lang/dir>` follows it |
| Projects, tasks, activity | Working (`PROTOTYPE`) | Stored by the local API |
| Document ingestion | Working (`PROTOTYPE`) | Text-layer PDF, Markdown, plain text; page-level extraction |
| Passage search | Working (`PROTOTYPE`) | BM25 keyword retrieval with page and character ranges |
| Cited answers | Working (`PROTOTYPE`) | Verbatim passages only; refuses when nothing matches |
| Rule-based routing (BRAIN) | Working (`PROTOTYPE`) | Four intents, plan, assumptions, blockers, SSE stages |
| Engine explorer | Working (read-only) | Served status, capabilities, requirements and limitations |
| Run execution (other engines) | Not implemented | Runs stop at the first capability that is not `AVAILABLE` |
| Model providers | Working (`PROTOTYPE`) | Optional OpenAI-compatible endpoint (Ollama default). Key in Windows Credential Manager; connections pinned to validated IPs |
| Scanned PDFs / OCR | Not implemented | A PDF with no text layer is refused with `parse_failed` |
| Embeddings / semantic search | Not implemented | Keyword baseline is measured first (`npm run eval`) |
| Artifacts, 3D, simulation | Not implemented | Surfaced as `PLANNED`, never as usable |

The API accepts loopback peers only by default, rejects state-changing requests without an
allowlisted `Origin`, ignores proxy headers and reads no provider credentials unless the user
saves one in Settings (stored in the local database).

## API surface (v1)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/v1/health` | Version, registry counts, routable/executable flags |
| `GET` | `/v1/registry/engines` | Engine manifests, statuses, limits, limitations |
| `GET` | `/v1/registry/health` | Per-engine executable flag |
| `GET` `POST` | `/v1/projects` | List / create |
| `GET` `PATCH` | `/v1/projects/{id}` | Read / archive or restore |
| `GET` `POST` | `/v1/projects/{id}/tasks` | List / add tasks |
| `PATCH` `DELETE` | `/v1/tasks/{id}` | Update status / delete |
| `GET` | `/v1/activity` | Activity recorded from real mutations |
| `GET` | `/v1/tasks` | Every task in one request (the UI no longer fans out per project) |
| `GET` | `/v1/documents` | List ingested documents |
| `POST` | `/v1/documents` | Upload a PDF, Markdown or text file (multipart) |
| `GET` `DELETE` | `/v1/documents/{id}` | Detail / delete (cascades passages and index) |
| `GET` | `/v1/documents/{id}/passages?q=` | Passages from one document |
| `GET` | `/v1/documents/search?q=` | Cited passages across documents |
| `POST` | `/v1/documents/answer` | Extractive cited answer, or an explicit refusal |
| `GET` `PATCH` | `/v1/settings` | Preferences + provider descriptors (never a key) |
| `POST` | `/v1/settings/provider/health` | Cached, 3 s-bounded provider probe |
| `DELETE` | `/v1/data` | Confirmed reset of the local database |
| `POST` | `/v1/runs` | Start a run → `202 {runId, status}` |
| `GET` | `/v1/runs/{id}` | Full run state |
| `GET` | `/v1/runs/{id}/events` | SSE stream from the persisted event log |
| `POST` | `/v1/runs/{id}/cancel` | Cancel a non-terminal run |

Errors use one envelope: `{ "error": { code, message, detail, retryable, requestId } }`, localized
from `Accept-Language`.

## Knowledge slice

1. **Extract** — text-layer PDFs page by page with `pypdf`; Markdown and plain text as one page.
   Encrypted, scanned or malformed files are rejected with `parse_failed`, never stored as empty.
2. **Chunk** — overlapping windows (900/150 characters by default), split on sentence or word
   boundaries, each keeping its page and exact character range.
3. **Index** — one normalization for indexing and querying: Arabic diacritics, tatweel, alef/yaa
   variants and taa-marbuta are unified, so `حراره المدينه` finds `الحرارة في المدينة`.
4. **Retrieve** — SQLite FTS5 with `bm25()`, over normalized text, both languages.
5. **Answer** — the top passages, quoted verbatim with document, page and character range. The
   answer is `refused` with `no_documents` or `no_match` rather than guessing.
6. **Verify** — every citation is re-read from the stored page text at its range. A mismatch fails
   the citation check; numeric/unit/schema checks stay `skipped`, never "passed".

### Evaluation baseline

`apps/api/eval/` holds a small sample corpus (Arabic and English, clearly labelled sample data) and
12 queries — 10 answerable, 2 deliberately unanswerable. `npm run eval` prints per-query top-3
results and the metrics; `apps/api/eval/baseline.json` is the committed baseline. The pytest suite
fails if recall, MRR, citation support or refusal accuracy drop below it. Current baseline on this
corpus: recall@3 1.0, MRR 1.0, citation support 1.0, refusal accuracy 1.0 (7 Arabic queries).

## Repository layout

```
apps/web/              React 19 + TypeScript + Vite + Tailwind v4
  src/lib/nexus-api.ts typed HTTP + SSE + upload client (the only fetch call site)
  src/lib/store.ts     API-backed cache and actions consumed by pages
  src/features/        landing, workspace (run panel), projects, knowledge, engines, settings
packages/contracts/    shared domain types, registry source, registry export script
apps/api/              FastAPI service
  nexus_api/kernel/    config, models, errors, registry loader, text normalization
  nexus_api/knowledge/ PDF/text extraction, chunking, retrieval, extractive answers
  nexus_api/storage/   SQLite repository, FTS5 index, run event log
  nexus_api/orchestration/  planner, runner, pipeline stages, verifier
  nexus_api/api/       routers and the error envelope
  nexus_api/eval/      sample corpus evaluation harness
  tests/               pytest: parity, lifecycle, SSE, documents, citations, eval baseline
docs/                  engineering specification
```

## Engineering rules this build already enforces

1. **No capability theatre.** Engine status comes from the registry; the API serves the same
   declarations, and a parity test fails when they drift.
2. **Quoted, not generated.** Answers are source passages with page and character ranges. If no
   passage matches, there is no answer.
3. **No fabricated output.** No sample answers, no mock model text.
4. **No plaintext secrets.** Provider keys live in Windows Credential Manager; provider calls are pinned to validated
   destinations and never follow redirects.
5. **Bilingual by construction.** Arabic is typed against the English key set, and retrieval is
   evaluated in both languages.
6. **Skipped is not passed.** A check that did not run is reported as `skipped`.

## Specification

| Document | Contents |
| --- | --- |
| `docs/01-prd.md` | PRD, personas, capability inventory, FR/NFR |
| `docs/02-architecture.md` | Layers, orchestration pipeline, responsibilities, dependencies |
| `docs/03-modules.md` | Engine contracts, module boundaries, dependency map |
| `docs/04-ux.md` | Sitemap, journeys, design tokens, i18n/RTL, accessibility |
| `docs/05-domain-model.md` | Entities and TypeScript interfaces |
| `docs/06-api-and-providers.md` | API surface, error model, SSE, provider abstraction |
| `docs/07-security-privacy-performance.md` | Threat model, privacy, budgets |
| `docs/08-testing-roadmap.md` | Test strategy, milestones, acceptance criteria |
| `docs/09-risks.md` | Risk register, limitations, review findings |
| `docs/10-decisions.md` | ADRs, alternatives, open decisions |

Next milestone: the provider port (local HTTP adapter + test-only mock) so grounded answers can
also be *written* from the retrieved passages, with the same citation check and a hard budget.
