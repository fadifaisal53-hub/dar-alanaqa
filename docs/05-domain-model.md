# 05 — Domain Model and Initial TypeScript Interfaces

Version 1.0 · Status: draft for approval

## 1. Modelling principles

1. **Database-independent.** No ORM decorators, no SQL types, no vendor IDs. Timestamps are ISO-8601 strings
   (`string`), not `Date`, so JSON round-trips without timezone surprises.
2. **IDs are opaque strings** with a readable prefix (`run_…`, `doc_…`). Prefixes make logs and events
   unambiguous and keep the door open for UUIDv7 or ULID without changing types.
3. **No auth assumptions.** `ownerId` / `actorId` are optional now; when authentication lands they become
   required without reshaping entities.
4. **Statuses are closed unions**, not free strings. The UI switches on them exhaustively.
5. **Two kinds of text.** `LocalizedText` is for *authored content* (engine names, limitations). User data is a
   plain `string` with an optional `language` field — never machine-translated silently.
6. **Honesty is data.** `VerificationReport`, `capabilities`, `limitations` and `status` are persisted because
   the UI must render what actually happened.
7. **Domain types do not validate.** Validation lives in separate schemas at boundaries (`packages/contracts/src/api`
   with zod) so the domain layer stays dependency-free and usable by both fixture and HTTP clients.

## 2. Entity relationships

```
Project 1─* Document *─* Collection
   │           │
   │           └─1..* DocumentChunk ──(cited by)── Citation
   │
   ├─1..* Task
   ├─1..* Artifact 1─* ArtifactVersion
   ├─1..* MemoryItem
   ├─1..* Run 1─* RunStep (→ Engine, Capability)
   │        └─1─ ExecutionPlan (1─* PlannedStep → PlannedStep.dependsOn[])
   │        └─1─ VerificationReport (1─* CheckResult)
   └─1..* ActivityEvent

EngineManifest 1─* CapabilityManifest        (static registry, not user data)
ProviderConfig 1─* ModelDescriptor           (server-side config; ids only on the client)
```

## 3. Core enums

```ts
export type Locale = 'en' | 'ar';
export type Direction = 'ltr' | 'rtl';
export type LocalizedText = { en: string; ar: string };

export type EngineId =
  | 'brain' | 'knowledge' | 'learn' | 'discover' | 'create'
  | 'visual' | 'simulate' | 'invent' | 'memory' | 'workspace';

/** Exactly one meaning per value. See docs/03-modules.md §2. */
export type CapabilityStatus =
  | 'AVAILABLE'       // implemented + tested
  | 'PROTOTYPE'       // works on a constrained path
  | 'PLANNED'         // designed, not implemented
  | 'REQUIRES_PROVIDER' // implemented, needs a configured model provider
  | 'UNAVAILABLE';    // known not to work now

export type RunStatus =
  | 'queued' | 'planning' | 'awaiting_input' | 'running'
  | 'succeeded' | 'partial' | 'failed' | 'cancelled';

export type StageId =
  | 'interpret' | 'classify' | 'decompose' | 'select'
  | 'validate' | 'execute' | 'verify' | 'present';

export type StageStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';

export type ConfidenceBand = 'high' | 'medium' | 'low';
export type ConfidenceMethod = 'heuristic_rules' | 'model_logprobs' | 'model_self_report' | 'human_set';

export type VerificationStatus = 'passed' | 'failed' | 'skipped' | 'partial';
export type CheckKind = 'schema' | 'citation' | 'numeric' | 'unit' | 'consistency' | 'source_coverage' | 'human_review';
```

## 4. Orchestration contracts

```ts
export interface Confidence {
  band: ConfidenceBand;
  /** How the band was produced. Never present model self-report as a probability. */
  method: ConfidenceMethod;
}

export interface IntentClassification {
  intent: NexusIntent;
  confidence: Confidence;
  alternates: Array<{ intent: NexusIntent; confidence: Confidence }>;
  /** Human-readable reason, safe to show. */
  rationale: string;
}

export type NexusIntent =
  | 'answer_from_sources'
  | 'ingest_document'
  | 'compare_sources'
  | 'explain_concept'
  | 'compute_model'
  | 'inspect_project'
  | 'create_artifact'
  | 'unsupported';

export interface RunInput {
  text: string;
  locale: Locale;
  projectId?: Id;
  /** Explicitly attached references; the planner may not invent additional context. */
  documentIds?: Id[];
  collectionIds?: Id[];
  includeMemory: boolean;
  /** UI hints only; the server decides actual execution. */
  preferredEngine?: EngineId;
}

export interface ExecutionPlan {
  id: Id;
  runId: Id;
  revision: number;              // increments when the plan is amended (e.g. after clarifying input)
  strategy: 'single_engine' | 'pipeline' | 'multi_engine';
  steps: PlannedStep[];
  /** Stated explicitly so the UI can show "assuming …". */
  assumptions: string[];
  /** e.g. ['provider:chat', 'runtime:python'] */
  requires: string[];
  truncated: boolean;
}

export interface PlannedStep {
  id: Id;
  engineId: EngineId;
  capabilityId: string;
  inputs: JsonValue;
  dependsOn: Id[];
  optional: boolean;
  /** Set when the step can only run with a provider; drives the gated state. */
  requires?: string[];
}

export interface Citation {
  documentId: Id;
  chunkId: Id;
  page?: number;
  quote: string;
  charRange?: { start: number; end: number };
}

export interface StepOutput {
  kind: 'text' | 'markdown' | 'table' | 'json' | 'artifact_ref' | 'visual_spec' | 'none';
  payload: JsonValue;
  citations: Citation[];
  /** Which provider/model produced this, or null for deterministic engines. */
  producedBy: { providerId?: string; modelId?: string; deterministic: boolean };
}

export interface RunStep {
  id: Id;
  runId: Id;
  plannedStepId: Id;
  engineId: EngineId;
  capabilityId: string;
  status: StageStatus;
  startedAt?: string;
  finishedAt?: string;
  output?: StepOutput;
  error?: NexusError;
  verification?: VerificationReport;
}

export interface CheckResult {
  id: Id;
  kind: CheckKind;
  label: string;
  status: VerificationStatus;
  /** What was actually executed, e.g. "unit check: 12 quantities". */
  detail: string;
  /** Citations/rows the check covered, when applicable. */
  covered?: number;
}

export interface VerificationReport {
  status: VerificationStatus;
  checks: CheckResult[];
  /** Anything the system could not check. Rendered verbatim. */
  notVerified: string[];
}

export interface Run {
  id: Id;
  projectId?: Id;
  input: RunInput;
  status: RunStatus;
  intent?: IntentClassification;
  plan?: ExecutionPlan;
  steps: RunStep[];
  verification?: VerificationReport;
  artifactIds: Id[];
  /** Stage-level timestamps for the timeline, derived from activity events. */
  stages: Array<{ stage: StageId; status: StageStatus; at?: string }>;
  error?: NexusError;
  createdAt: string;
  updatedAt: string;
}

export interface NexusError {
  code: NexusErrorCode;
  /** Safe, user-facing message in the request locale. */
  message: string;
  /** Developer detail; not shown by default, never contains secrets. */
  detail?: string;
  retryable: boolean;
  /** Where the user can fix it, e.g. '/settings?tab=providers'. */
  action?: { label: string; href: string };
}

export type NexusErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'capability_unavailable'
  | 'capability_planned'
  | 'provider_unconfigured'
  | 'provider_unreachable'
  | 'provider_rate_limited'
  | 'budget_exceeded'
  | 'parse_failed'
  | 'verification_failed'
  | 'storage_error'
  | 'internal_error';

export type JsonValue =
  | string | number | boolean | null
  | JsonValue[] | { [key: string]: JsonValue };
```

## 5. Registry contracts

```ts
export interface CapabilityManifest {
  id: string;                  // stable, namespaced: 'knowledge.search'
  engineId: EngineId;
  name: LocalizedText;
  description: LocalizedText;
  status: CapabilityStatus;
  /** Ports/providers/runtimes this capability needs to be operational. */
  requires: string[];
  /** v1.0 surface: which route in the app exposes it, if any. */
  surface?: string;
  since: string;               // ISO date status last reviewed
  limitations: LocalizedText[];
}

export interface EngineManifest {
  id: EngineId;
  version: string;
  status: CapabilityStatus;
  name: LocalizedText;
  summary: LocalizedText;
  capabilities: CapabilityManifest[];
  ports: { requires: string[]; provides: string[] };
  limits: { maxInputBytes?: number; maxSteps?: number; timeoutMs: number };
  limitations: LocalizedText[];
  since: string;
}

export interface CapabilityHealth {
  capabilityId: string;
  /** Derived at runtime from actual probes — never hard-coded true. */
  operational: boolean;
  checkedAt: string;
  reason?: NexusError;
}
```

## 6. Knowledge contracts

```ts
export type DocumentStatus = 'uploaded' | 'parsing' | 'ready' | 'failed';

export interface DocumentSource {
  type: 'upload' | 'url' | 'text';
  /** For url/text sources: the origin reference, not the content. */
  ref?: string;
}

export interface Document {
  id: Id;
  projectId?: Id;
  collectionIds: Id[];
  title: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  /** sha256 of the original bytes — dedupe and provenance. */
  contentHash: string;
  pageCount?: number;
  language?: string;
  status: DocumentStatus;
  parseError?: NexusError;
  source: DocumentSource;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunk {
  id: Id;
  documentId: Id;
  index: number;
  text: string;
  charRange: { start: number; end: number };
  page?: number;
  tokenCount: number;
  /** True when the chunk starts mid-sentence because of forced splitting. */
  truncated: boolean;
}

export interface Passage {
  chunk: DocumentChunk;
  documentTitle: string;
  /** Present only when a ranking model produced it; keyword scores are not probabilities. */
  score?: number;
  scoreMethod: 'keyword_bm25' | 'fts5' | 'embedding_cosine';
}

export interface Collection {
  id: Id;
  projectId?: Id;
  name: string;
  description?: string;
  documentIds: Id[];
  createdAt: string;
}
```

## 7. Workspace, artifacts, memory, activity

```ts
export type ProjectStatus = 'active' | 'archived';

export interface Project {
  id: Id;
  name: string;
  description?: string;
  objective?: string;
  status: ProjectStatus;
  tags: string[];
  ownerId?: Id;                // optional until auth exists
  createdAt: string;
  updatedAt: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done' | 'cancelled';

export interface Task {
  id: Id;
  projectId: Id;
  title: string;
  notes?: string;
  status: TaskStatus;
  order: number;
  engineId?: EngineId;
  runId?: Id;
  dueAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type ArtifactKind =
  | 'note' | 'summary' | 'comparison_table' | 'lesson' | 'exercise'
  | 'dataset' | 'chart' | 'diagram' | 'scene3d' | 'markdown_doc'
  | 'code_snippet' | 'simulation_result';

export interface Artifact {
  id: Id;
  projectId?: Id;
  runId?: Id;
  kind: ArtifactKind;
  title: string;
  locale: Locale;
  /** Storage-adapter reference (blob key or inline JSON key). */
  storageRef: string;
  mimeType: string;
  sizeBytes: number;
  citations: Citation[];
  verified: VerificationStatus;
  /** True when the artifact makes claims without citations. Shown as a badge. */
  unsourced: boolean;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ArtifactVersion {
  artifactId: Id;
  version: number;
  storageRef: string;
  createdAt: string;
  /** Who/what produced this version; null for manual edits. */
  producedBy?: { runId?: Id; providerId?: string; modelId?: string };
}

export type MemoryKind = 'fact' | 'preference' | 'note' | 'reference';
export type MemoryScope = 'global' | 'project';
export type MemoryRetention = 'keep' | 'session' | 'ttl';

export interface MemoryItem {
  id: Id;
  scope: MemoryScope;
  projectId?: Id;
  kind: MemoryKind;
  content: string;
  /** Where it came from. v1.0: always a manual edit. */
  origin: 'user_authored' | 'user_confirmed';
  userEdited: boolean;
  retention: MemoryRetention;
  expiresAt?: string;
  /** Runs that disclosed this item to a provider — the privacy audit trail. */
  disclosedInRunIds: Id[];
  createdAt: string;
  updatedAt: string;
}

export type ActivityType =
  | 'project.created' | 'project.updated' | 'document.uploaded' | 'document.parsed'
  | 'document.failed' | 'run.started' | 'run.stage' | 'run.completed' | 'run.failed'
  | 'artifact.created' | 'artifact.updated' | 'task.changed' | 'memory.changed'
  | 'settings.changed';

export interface ActivityEvent {
  id: Id;
  type: ActivityType;
  at: string;
  projectId?: Id;
  runId?: Id;
  artifactId?: Id;
  documentId?: Id;
  actorId?: Id;
  /** Small, display-safe payload (titles, counts, stage ids). */
  data?: Record<string, string | number | boolean | null>;
}
```

## 8. Settings and providers (client-visible subset)

```ts
export interface ProviderDescriptor {
  id: string;
  label: string;
  kind: 'local_http' | 'openai_compatible' | 'mock';
  /** Health from a real probe; 'unknown' before the first check. */
  health: 'ok' | 'unreachable' | 'unauthorized' | 'unknown' | 'disabled';
  checkedAt?: string;
  models: Array<{
    id: string;
    label: string;
    contextTokens?: number;
    supportsEmbeddings: boolean;
    costNote?: string;
  }>;
  /** Never contains a key or a key fragment. */
  configured: boolean;
}

export interface UserPreferences {
  locale: Locale;
  density: 'comfortable' | 'compact';
  reducedMotion: 'system' | 'reduce';
  numerals: 'western' | 'arabic_indic';
  telemetry: 'off' | 'anonymous';
  localOnly: boolean;
}

export interface WorkspaceSettings {
  preferences: UserPreferences;
  providers: ProviderDescriptor[];
  defaultProviderId?: string;
  defaultChatModelId?: string;
  defaultEmbeddingModelId?: string;
  maxUploadBytes: number;
  version: number;
}
```

## 9. Ports (frontend-facing API surface)

```ts
export interface Page<T> {
  items: T[];
  nextCursor?: string;
  total?: number;
}

export interface Repository<T, TCreate, TPatch> {
  list(query?: { cursor?: string; limit?: number; projectId?: Id }): Promise<Page<T>>;
  get(id: Id): Promise<T | null>;
  create(input: TCreate): Promise<T>;
  update(id: Id, patch: TPatch): Promise<T>;
  remove(id: Id): Promise<void>;
}

export interface RunSubscription {
  /** Yields typed events until the run reaches a terminal state. */
  [Symbol.asyncIterator](): AsyncIterator<RunEvent>;
  cancel(): void;
}

export type RunEvent =
  | { type: 'run.queued'; runId: Id; at: string }
  | { type: 'run.plan'; runId: Id; plan: ExecutionPlan; at: string }
  | { type: 'run.stage'; runId: Id; stage: StageId; status: StageStatus; at: string }
  | { type: 'run.step.started'; runId: Id; step: RunStep; at: string }
  | { type: 'run.step.output'; runId: Id; step: RunStep; at: string }
  | { type: 'run.verification'; runId: Id; report: VerificationReport; at: string }
  | { type: 'run.awaiting_input'; runId: Id; question: LocalizedText; at: string }
  | { type: 'run.completed'; runId: Id; status: RunStatus; at: string }
  | { type: 'run.error'; runId: Id; error: NexusError; at: string };

/**
 * The only data access the UI knows about. Implemented twice:
 *  - local (IndexedDB + fixture registry) for M1
 *  - http (NEXUS API) from M2; the UI does not change.
 */
export interface NexusApi {
  registry: { listEngines(): Promise<EngineManifest[]>; health(): Promise<CapabilityHealth[]> };
  projects: Repository<Project, ProjectCreate, ProjectPatch>;
  tasks: Repository<Task, TaskCreate, TaskPatch>;
  documents: {
    list(query?: { projectId?: Id; cursor?: string }): Promise<Page<Document>>;
    get(id: Id): Promise<Document | null>;
    upload(file: File, projectId?: Id): Promise<Document>;
    passages(documentId: Id, query: string, limit?: number): Promise<Passage[]>;
    remove(id: Id): Promise<void>;
  };
  collections: Repository<Collection, CollectionCreate, CollectionPatch>;
  artifacts: {
    list(query?: { projectId?: Id; cursor?: string }): Promise<Page<Artifact>>;
    get(id: Id): Promise<Artifact | null>;
    content(id: Id, version?: number): Promise<string>;
  };
  runs: {
    start(input: RunInput): Promise<Run>;
    get(id: Id): Promise<Run>;
    subscribe(id: Id): RunSubscription;
    cancel(id: Id): Promise<void>;
    feedback(id: Id, feedback: RunFeedback): Promise<void>;
  };
  activity: { list(query: { projectId?: Id; cursor?: string }): Promise<Page<ActivityEvent>> };
  memory: Repository<MemoryItem, MemoryItemCreate, MemoryItemPatch>;
  settings: { get(): Promise<WorkspaceSettings>; update(patch: SettingsPatch): Promise<WorkspaceSettings> };
}

export type Id = string;

export interface ProjectCreate { name: string; description?: string; objective?: string; tags?: string[] }
export type ProjectPatch = Partial<ProjectCreate> & { status?: ProjectStatus };

export interface TaskCreate { projectId: Id; title: string; notes?: string; engineId?: EngineId; dueAt?: string }
export type TaskPatch = Partial<TaskCreate> & { status?: TaskStatus; order?: number };

export interface CollectionCreate { name: string; description?: string; projectId?: Id; documentIds?: Id[] }
export type CollectionPatch = Partial<CollectionCreate>;

export interface MemoryItemCreate { scope: MemoryScope; projectId?: Id; kind: MemoryKind; content: string; retention?: MemoryRetention }
export type MemoryItemPatch = Partial<Pick<MemoryItem, 'content' | 'kind' | 'retention' | 'expiresAt'>>;

export type SettingsPatch = Partial<Omit<UserPreferences, 'locale'>> & {
  locale?: Locale;
  defaultProviderId?: string;
  defaultChatModelId?: string;
};

export interface RunFeedback {
  rating: 'helpful' | 'not_helpful' | 'wrong_claim';
  stepId?: Id;
  note?: string;
}
```

## 10. Persistence plan

| Stage | Store | Notes |
| --- | --- | --- |
| M1 | In-memory + IndexedDB behind `NexusApi` local implementation | Real CRUD, survives reload, no server. Fixture engine registry with honest statuses. |
| M2 | Files + SQLite on the API host (`Repository` implementations) | Same interfaces; frontend switches client by config. |
| M3 | PostgreSQL: `projects`, `documents`, `document_chunks`, `collections`, `runs`, `run_steps`, `artifacts`, `memory_items`, `activity_events` + `pgvector` column on chunks | Migration run via Alembic or plain SQL files; no ORM types leak into domain. |
| M4+ | Object storage for blobs (`BlobStorePort`), DB for metadata | Artifacts reference `storageRef`, never absolute URLs. |

Indexing plan (Postgres): `documents(project_id, created_at desc)`, `document_chunks(document_id, index)`,
GIN/tsvector on chunk text for keyword search, HNSW on the embedding column when vectors exist,
`runs(project_id, created_at desc)`, `activity_events(project_id, at desc)`.

Deletion semantics: deleting a project cascades to tasks/artifacts/runs and *releases* documents to
"unassigned" rather than deleting source material silently; deleting a document cascades to chunks and marks
dependent artifacts as `unsourced` (it does not delete the user's generated work).

## 11. Compatibility rule

`packages/contracts` is the only place these types exist. When the Python backend becomes authoritative, its
Pydantic models generate JSON Schema → generated TS types are diffed against `contracts` in CI. A mismatch fails
the build; it is never resolved by editing generated output by hand (see ADR-004).
