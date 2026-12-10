/**
 * NEXUS shared contracts.
 *
 * Source of truth for domain shapes and the capability registry through milestone 2.
 * From milestone 3 the Python API's OpenAPI document becomes authoritative and these
 * types are diffed against generated output in CI (docs/10-decisions.md, ADR-004).
 *
 * Rule: this module has no runtime dependencies and no UI strings beyond registry content.
 */

export type Locale = 'en' | 'ar';
export type Direction = 'ltr' | 'rtl';
export interface LocalizedText {
  en: string;
  ar: string;
}

export type EngineId =
  | 'brain'
  | 'knowledge'
  | 'learn'
  | 'discover'
  | 'create'
  | 'visual'
  | 'math'
  | 'engineering'
  | 'document'
  | 'study'
  | 'simulate'
  | 'invent'
  | 'memory'
  | 'workspace';

/** Exactly one meaning per value. See docs/03-modules.md §2. */
export type CapabilityStatus =
  | 'AVAILABLE'
  | 'PROTOTYPE'
  | 'PLANNED'
  | 'REQUIRES_PROVIDER'
  | 'UNAVAILABLE';

export interface CapabilityManifest {
  id: string;
  engineId: EngineId;
  name: LocalizedText;
  description: LocalizedText;
  status: CapabilityStatus;
  /** Ports, runtimes or provider capabilities required to be operational. */
  requires: string[];
  since: string;
}

export interface EngineManifest {
  id: EngineId;
  status: CapabilityStatus;
  name: LocalizedText;
  summary: LocalizedText;
  capabilities: CapabilityManifest[];
  ports: { requires: string[]; provides: string[] };
  limits: { maxInputBytes?: number; maxSteps?: number; timeoutMs: number };
  limitations: LocalizedText[];
  /** Route or area that exposes the engine, when one exists. */
  surface?: string;
  since: string;
}

export type ProjectStatus = 'active' | 'archived';

export interface Project {
  id: string;
  name: string;
  description?: string;
  objective?: string;
  status: ProjectStatus;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';

export interface Task {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export type ArtifactKind =
  | 'note'
  | 'summary'
  | 'comparison_table'
  | 'lesson'
  | 'dataset'
  | 'chart'
  | 'simulation_result';

export interface Artifact {
  id: string;
  projectId?: string;
  kind: ArtifactKind;
  title: string;
  citations: number;
  unsourced: boolean;
  createdAt: string;
}

export type DocumentStatus = 'uploaded' | 'parsing' | 'ready' | 'failed';

export interface Document {
  id: string;
  projectId?: string;
  title: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  pageCount?: number;
  status: DocumentStatus;
  createdAt: string;
}

export type ActivityType =
  | 'project.created'
  | 'project.archived'
  | 'project.restored'
  | 'task.added'
  | 'task.status'
  | 'task.removed'
  | 'settings.changed';

export interface ActivityEvent {
  id: string;
  type: ActivityType;
  at: string;
  projectId?: string;
  data?: Record<string, string | number | boolean | null>;
}

export interface UserPreferences {
  locale: Locale;
  density: 'comfortable' | 'compact';
  numerals: 'western' | 'arabic_indic';
  telemetry: 'off' | 'anonymous';
  localOnly: boolean;
}

export interface ProviderDescriptor {
  id: string;
  label: string;
  kind: 'local_http' | 'openai_compatible' | 'mock';
  health: 'ok' | 'unreachable' | 'unauthorized' | 'unknown' | 'disabled';
  configured: boolean;
  models: Array<{ id: string; label: string; supportsEmbeddings: boolean }>;
}

/* Orchestration contracts — designed now, implemented from milestone 2. */

export type StageId =
  | 'interpret'
  | 'classify'
  | 'decompose'
  | 'select'
  | 'validate'
  | 'execute'
  | 'verify'
  | 'present';

export type StageStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';
export type RunStatus =
  | 'queued'
  | 'planning'
  | 'awaiting_input'
  | 'running'
  | 'succeeded'
  | 'partial'
  | 'failed'
  | 'cancelled';
export type VerificationStatus = 'passed' | 'failed' | 'skipped' | 'partial';

export interface CheckResult {
  id: string;
  kind:
    | 'schema'
    | 'citation'
    | 'numeric'
    | 'unit'
    | 'consistency'
    | 'source_coverage'
    | 'human_review';
  label: string;
  status: VerificationStatus;
  detail: string;
}

export interface VerificationReport {
  status: VerificationStatus;
  checks: CheckResult[];
  notVerified: string[];
}

/** A passage returned by keyword retrieval, addressable in its source page. */
export interface Citation {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  page: number;
  charStart: number;
  charEnd: number;
  quote: string;
  /** Query-token coverage in the passage, 0–1. Not a model score. */
  score: number;
}

export type AnswerRefusalReason = 'no_documents' | 'no_match';

/** Quotes from the user's documents; no prose is generated. */
export interface ExtractiveAnswer {
  kind: 'extractive';
  query: string;
  refused: boolean;
  reason?: AnswerRefusalReason;
  citations: Citation[];
  verification: VerificationReport;
}

/** A model-synthesized answer grounded in retrieved passages and marked as generated. */
export interface SynthesizedAnswer {
  kind: 'synthesized';
  query: string;
  refused: boolean;
  reason?: AnswerRefusalReason;
  answer: string;
  citations: Citation[];
  verification: VerificationReport;
  generated: boolean;
  /** Sentences of the answer that could not be tied to a cited passage. */
  unsupported: string[];
}

export interface Run {
  id: string;
  projectId?: string;
  input: { text: string; locale: Locale; includeMemory: boolean };
  status: RunStatus;
  stages: Array<{ stage: StageId; status: StageStatus; at?: string }>;
  /** Set by the rule-based classifier in the API. */
  intent?: RunIntent;
  plan?: RunPlan;
  verification?: VerificationReport;
  error?: NexusError;
  artifactIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** The four intents the deterministic classifier can produce. */
export type RunIntent = 'explain' | 'compare' | 'plan' | 'learn';

export interface PlanStep {
  id: string;
  engineId: EngineId;
  capabilityId: string;
  title: LocalizedText;
  status: 'planned' | 'blocked';
  requires: string[];
}

export interface PlanBlocker {
  capabilityId: string;
  requirement: string;
  reason: NexusErrorCode;
}

export interface RunPlan {
  intent: RunIntent;
  method: 'rules';
  /** 0–1. Rule matches only; this is not a model confidence score. */
  confidence: number;
  /** Keyword rules that fired, in the order they matched. */
  matched: string[];
  assumptions: LocalizedText[];
  steps: PlanStep[];
  blockers: PlanBlocker[];
}

export type RunEventType =
  | 'run.created'
  | 'run.stage'
  | 'run.plan'
  | 'run.completed'
  | 'run.error';

/** One persisted SSE event. `seq` doubles as the SSE id and the replay cursor. */
export interface RunEvent {
  seq: number;
  runId: string;
  type: RunEventType;
  at: string;
  stage?: StageId;
  stageStatus?: StageStatus;
  run: Run;
}

export type NexusErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'capability_unavailable'
  | 'capability_planned'
  | 'provider_unconfigured'
  | 'provider_unauthorized'
  | 'provider_unreachable'
  | 'provider_rate_limited'
  | 'budget_exceeded'
  | 'resource_busy'
  | 'parse_failed'
  | 'verification_failed'
  | 'storage_error'
  | 'internal_error';

export interface NexusError {
  code: NexusErrorCode;
  message: string;
  detail?: string;
  retryable: boolean;
  action?: { label: string; href: string };
}

/* ---------------------------------------------------------------- registry -- */

const SINCE = '2026-12-07';

/**
 * The registry is code, not a database table: every status change is a reviewable diff.
 * At milestone 1 only WORKSPACE has a working (local) slice; everything else is declared.
 */
export const ENGINES: EngineManifest[] = [
  {
    id: 'brain',
    status: 'PROTOTYPE',
    name: { en: 'Brain', ar: 'المحرّك المركزي' },
    summary: {
      en: 'Interprets the request, classifies intent, builds an execution plan and dispatches steps to engines.',
      ar: 'يفهم الطلب، يصنّف النية، يبني خطة تنفيذ، ويوزّع الخطوات على المحرّكات المختصة.',
    },
    capabilities: [
      {
        id: 'brain.route_request',
        engineId: 'brain',
        name: { en: 'Route request', ar: 'توجيه الطلب' },
        description: {
          en: 'Classify the request and select the engine that can serve it.',
          ar: 'تصنيف الطلب واختيار المحرّك القادر على تنفيذه.',
        },
        status: 'PROTOTYPE',
        requires: ['kernel:registry'],
        since: SINCE,
      },
      {
        id: 'brain.show_plan',
        engineId: 'brain',
        name: { en: 'Show plan and assumptions', ar: 'عرض الخطة والافتراضات' },
        description: {
          en: 'Expose the steps, dependencies and assumptions before execution.',
          ar: 'إظهار الخطوات والتبعيات والافتراضات قبل التنفيذ.',
        },
        status: 'PROTOTYPE',
        requires: ['kernel:events'],
        since: SINCE,
      },
    ],
    ports: { requires: [], provides: [] },
    limits: { timeoutMs: 120000, maxSteps: 8 },
    limitations: [
      {
        en: 'Routing is deterministic and rule-based: the intent, plan and blockers you see come from keyword rules, not a model.',
        ar: 'التوجيه حتمي وقائم على القواعد: النية والخطة والعوائق المعروضة تنتجها قواعد كلمات مفتاحية، لا نموذج لغوي.',
      },
      {
        en: 'Execution stops at the first capability that is not implemented. No step in this milestone produces an answer.',
        ar: 'يتوقف التنفيذ عند أول قدرة غير مُنفَّذة. لا خطوة في هذه المرحلة تنتج إجابة.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'knowledge',
    status: 'PROTOTYPE',
    name: { en: 'Knowledge', ar: 'المعرفة' },
    summary: {
      en: 'Ingests documents, extracts text, chunks it, retrieves passages and keeps page-level citations.',
      ar: 'يستورد المستندات، يستخرج النص، يقطّعه، يسترجع المقاطع، ويحفظ الإحالات على مستوى الصفحة.',
    },
    capabilities: [
      {
        id: 'knowledge.ingest',
        engineId: 'knowledge',
        name: { en: 'Ingest document', ar: 'استيراد مستند' },
        description: {
          en: 'Upload a text-layer PDF, Markdown or plain text file and extract it page by page.',
          ar: 'رفع ملف PDF بطبقة نصية أو Markdown أو نص عادي واستخراجه صفحة بصفحة.',
        },
        status: 'PROTOTYPE',
        requires: ['storage:files', 'parser:pdf'],
        since: SINCE,
      },
      {
        id: 'knowledge.search',
        engineId: 'knowledge',
        name: { en: 'Search passages', ar: 'البحث في المقاطع' },
        description: {
          en: 'Keyword retrieval over parsed documents, returning passages with source ranges.',
          ar: 'استرجاع بالكلمات المفتاحية من المستندات المستخرجة، مع نطاقات المصدر.',
        },
        status: 'PROTOTYPE',
        requires: ['storage:index'],
        since: SINCE,
      },
      {
        id: 'knowledge.answer_extractive',
        engineId: 'knowledge',
        name: { en: 'Extractive cited answer', ar: 'إجابة استخراجية مستشهدة' },
        description: {
          en: 'Return the best-matching passages as a cited answer, and refuse when no passage matches. No text is generated.',
          ar: 'يعيد أفضل المقاطع المطابقة كإجابة مستشهدة، ويرفض إذا لم يطابق أي مقطع. لا يُولَّد أي نص.',
        },
        status: 'PROTOTYPE',
        requires: ['storage:index', 'KnowledgeRetrievalPort'],
        since: SINCE,
      },
      {
        id: 'knowledge.answer_synthesized',
        engineId: 'knowledge',
        name: { en: 'Synthesized cited answer', ar: 'إجابة مُولَّدة مستشهدة' },
        description: {
          en: 'Synthesize an answer from retrieved passages using a configured local or OpenAI-compatible model, with citations. Marked as generated and unverified.',
          ar: 'صياغة إجابة من المقاطع المسترجعة باستخدام نموذج محلي أو متوافق مع OpenAI مُهيّأ، مع إحالات. تُوسم كمُولَّدة وغير مُتحقَّق منها.',
        },
        status: 'PROTOTYPE',
        requires: ['provider:chat', 'KnowledgeRetrievalPort'],
        since: SINCE,
      },
    ],
    ports: {
      requires: ['storage:files', 'storage:index'],
      provides: ['KnowledgeRetrievalPort'],
    },
    limits: { timeoutMs: 60000, maxInputBytes: 26214400 },
    limitations: [
      {
        en: 'Text-layer PDFs only. Scanned pages and OCR are not supported, and the product will say so.',
        ar: 'ملفات PDF ذات طبقة نصية فقط. الصفحات الممسوحة والتعرف الضوئي غير مدعومة، وسيُذكر ذلك بوضوح.',
      },
      {
        en: 'Retrieval is BM25 keyword search over normalized text. There are no embeddings, so wording the source never uses is not found.',
        ar: 'الاسترجاع بحث بالكلمات المفتاحية BM25 على نص مطبَّع. لا توجد تمثيلات دلالية، فتعبير لا يستخدمه المصدر لا يُعثر عليه.',
      },
      {
        en: 'Answers are quotes with page and character ranges, not generated prose. They refuse when no passage matches.',
        ar: 'الإجابات اقتباسات مع الصفحة ونطاق الأحرف، وليست نثرًا مولّدًا. وتُرفض الإجابة إذا لم يطابق أي مقطع.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'learn',
    status: 'PLANNED',
    name: { en: 'Learn', ar: 'التعلّم' },
    summary: {
      en: 'Builds lessons, exercises and assessments from selected sources, and tracks progress.',
      ar: 'يبني دروسًا وتمارين وتقييمات من مصادر مختارة، ويتتبّع التقدّم.',
    },
    capabilities: [
      {
        id: 'learn.lesson',
        engineId: 'learn',
        name: { en: 'Generate lesson', ar: 'توليد درس' },
        description: {
          en: 'Produce a lesson outline whose sections cite the chunks they came from.',
          ar: 'إنتاج مخطط درس تستشهد أقسامه بالمقاطع التي استُمدّت منها.',
        },
        status: 'PLANNED',
        requires: ['provider:chat', 'KnowledgeRetrievalPort'],
        since: SINCE,
      },
      {
        id: 'learn.exercises',
        engineId: 'learn',
        name: { en: 'Create exercises', ar: 'إنشاء تمارين' },
        description: {
          en: 'Exercises with answer keys only where a deterministic checker validates the answer.',
          ar: 'تمارين مع مفاتيح إجابة فقط عندما يتحقق مدقّق حتمي من الإجابة.',
        },
        status: 'PLANNED',
        requires: ['provider:chat', 'compute:symbolic'],
        since: SINCE,
      },
    ],
    ports: { requires: ['provider:chat', 'KnowledgeRetrievalPort'], provides: [] },
    limits: { timeoutMs: 120000 },
    limitations: [
      {
        en: 'Every section must cite a source; unverified exercises are labelled, never presented as graded truth.',
        ar: 'كل قسم يجب أن يستشهد بمصدر؛ التمارين غير المتحقَّق منها تُوسم ولا تُعرض كحقيقة مُقيَّمة.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'discover',
    status: 'PLANNED',
    name: { en: 'Discover', ar: 'الاستكشاف' },
    summary: {
      en: 'Organizes evidence, compares what sources claim, and keeps hypotheses explicit.',
      ar: 'ينظّم الأدلة، يقارن ما تدّعيه المصادر، ويحفظ الفرضيات بشكل صريح.',
    },
    capabilities: [
      {
        id: 'discover.compare',
        engineId: 'discover',
        name: { en: 'Compare sources', ar: 'مقارنة المصادر' },
        description: {
          en: 'Show where sources agree, disagree or stay silent, with citations per claim.',
          ar: 'إظهار مواضع الاتفاق والاختلاف والصمت بين المصادر، مع إحالة لكل ادّعاء.',
        },
        status: 'PLANNED',
        requires: ['provider:chat', 'KnowledgeRetrievalPort'],
        since: SINCE,
      },
      {
        id: 'discover.evidence_table',
        engineId: 'discover',
        name: { en: 'Evidence table', ar: 'جدول الأدلة' },
        description: {
          en: 'Rows of claims against sources, editable and confirmable by the user.',
          ar: 'صفوف من الادّعاءات مقابل المصادر، قابلة للتحرير والتأكيد من المستخدم.',
        },
        status: 'PLANNED',
        requires: ['KnowledgeRetrievalPort'],
        since: SINCE,
      },
    ],
    ports: { requires: ['provider:chat', 'KnowledgeRetrievalPort'], provides: [] },
    limits: { timeoutMs: 120000 },
    limitations: [
      {
        en: 'NEXUS compares what sources say. It does not establish factual truth.',
        ar: 'نيكسوس يقارن ما تقوله المصادر، ولا يثبت صحّة الوقائع.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'create',
    status: 'PLANNED',
    name: { en: 'Create', ar: 'الإنشاء' },
    summary: {
      en: 'Produces structured artifacts: documents, tables, outlines and code sketches.',
      ar: 'ينتج مخرجات منظّمة: مستندات وجداول ومخططات ومسوّدات برمجية.',
    },
    capabilities: [
      {
        id: 'create.template',
        engineId: 'create',
        name: { en: 'Template artifact', ar: 'مخرج من قالب' },
        description: {
          en: 'Deterministic artifact writing from a template and explicit variables.',
          ar: 'كتابة مخرج بشكل حتمي من قالب ومتغيّرات صريحة.',
        },
        status: 'PLANNED',
        requires: ['ArtifactWritePort'],
        since: SINCE,
      },
      {
        id: 'create.draft',
        engineId: 'create',
        name: { en: 'Draft with a provider', ar: 'صياغة عبر مزوّد' },
        description: {
          en: 'Provider-assisted drafting, always attributed and marked as generated.',
          ar: 'صياغة بمساعدة مزوّد، مع نسبتها ووسمها كمُولَّدة دائمًا.',
        },
        status: 'PLANNED',
        requires: ['provider:chat'],
        since: SINCE,
      },
    ],
    ports: { requires: ['provider:chat', 'ArtifactWritePort'], provides: [] },
    limits: { timeoutMs: 90000 },
    limitations: [
      {
        en: 'Generated code is inert text. Nothing is executed in this build.',
        ar: 'الكود المُولَّد نصّ خامل. لا يُنفَّذ أي شيء في هذه النسخة.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'visual',
    status: 'PROTOTYPE',
    name: { en: 'Visual', ar: 'التصوّر' },
    summary: {
      en: 'Turns structured data into charts and interactive 3D scenes with accessible alternatives.',
      ar: 'يحوّل البيانات المنظّمة إلى مخططات ومشاهد ثلاثية الأبعاد تفاعلية مع بدائل ميسّرة.',
    },
    capabilities: [
      {
        id: 'visual.chart',
        engineId: 'visual',
        name: { en: 'Chart from data', ar: 'مخطط من بيانات' },
        description: {
          en: 'Deterministic 2D charts from a table, each with a text alternative.',
          ar: 'مخططات ثنائية الأبعاد حتمية من جدول، لكل منها بديل نصي.',
        },
        status: 'PLANNED',
        requires: ['ArtifactWritePort'],
        since: SINCE,
      },
      {
        id: 'concept_map_generation',
        engineId: 'visual',
        name: { en: 'Concept map', ar: 'خريطة مفاهيم' },
        description: { en: 'Generate concept maps.', ar: 'توليد خرائط مفاهيم.' },
        status: 'PROTOTYPE',
        requires: ['KnowledgeRetrievalPort'],
        since: SINCE,
      },
      {
        id: 'knowledge_graph_generation',
        engineId: 'visual',
        name: { en: 'Knowledge graph', ar: 'رسم بياني للمعرفة' },
        description: { en: 'Generate knowledge graphs.', ar: 'توليد رسوم بيانية للمعرفة.' },
        status: 'PROTOTYPE',
        requires: ['KnowledgeRetrievalPort'],
        since: SINCE,
      },
      {
        id: 'flowchart_generation',
        engineId: 'visual',
        name: { en: 'Flowchart', ar: 'مخطط تدفق' },
        description: { en: 'Generate flowcharts.', ar: 'توليد مخططات تدفق.' },
        status: 'PROTOTYPE',
        requires: ['KnowledgeRetrievalPort'],
        since: SINCE,
      },
      {
        id: 'diagram_generation',
        engineId: 'visual',
        name: { en: 'Diagram', ar: 'مخطط' },
        description: { en: 'Generate diagrams.', ar: 'توليد مخططات.' },
        status: 'PROTOTYPE',
        requires: ['KnowledgeRetrievalPort'],
        since: SINCE,
      },
      {
        id: 'mathematical_visualization',
        engineId: 'visual',
        name: { en: 'Math visualization', ar: 'تصوّر رياضي' },
        description: { en: 'Mathematical plots.', ar: 'رسوم رياضية.' },
        status: 'PROTOTYPE',
        requires: ['compute:symbolic'],
        since: SINCE,
      },
      {
        id: 'engineering_visualization',
        engineId: 'visual',
        name: { en: 'Engineering visualization', ar: 'تصوّر هندسي' },
        description: { en: 'Engineering diagrams.', ar: 'مخططات هندسية.' },
        status: 'PROTOTYPE',
        requires: ['compute:numeric'],
        since: SINCE,
      },
      {
        id: 'scientific_visualization',
        engineId: 'visual',
        name: { en: 'Scientific visualization', ar: 'تصوّر علمي' },
        description: { en: 'Scientific models.', ar: 'نماذج علمية.' },
        status: 'PROTOTYPE',
        requires: [],
        since: SINCE,
      },
      {
        id: 'three_dimensional_scene_generation',
        engineId: 'visual',
        name: { en: '3D scene', ar: 'مشهد ثلاثي الأبعاد' },
        description: { en: '3D scenes.', ar: 'مشاهد ثلاثية الأبعاد.' },
        status: 'PROTOTYPE',
        requires: ['runtime:webgl'],
        since: SINCE,
      },
      {
        id: 'visualization_export',
        engineId: 'visual',
        name: { en: 'Export', ar: 'تصدير' },
        description: { en: 'Export visualizations.', ar: 'تصدير تصورات.' },
        status: 'PROTOTYPE',
        requires: [],
        since: SINCE,
      },
    ],
    ports: { requires: ['runtime:webgl'], provides: [] },
    limits: { timeoutMs: 30000 },
    limitations: [
      {
        en: 'No prompt-to-3D generation. Only hand-authored scenes are planned for the first release.',
        ar: 'لا يوجد توليد ثلاثي الأبعاد من النص. المشاهد المُعدّة يدويًا فقط هي المخطّط لها.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'simulate',
    status: 'PLANNED',
    name: { en: 'Simulate', ar: 'المحاكاة' },
    summary: {
      en: 'Runs explicit numeric models with unit checking and a stated validity range.',
      ar: 'يشغّل نماذج عددية صريحة مع فحص الوحدات ونطاق صلاحية معلن.',
    },
    capabilities: [
      {
        id: 'simulate.model',
        engineId: 'simulate',
        name: { en: 'Closed-form model', ar: 'نموذج تحليلي' },
        description: {
          en: 'Parameterised models with equations, assumptions and result series.',
          ar: 'نماذج ذات معاملات مع المعادلات والافتراضات وسلاسل النتائج.',
        },
        status: 'PLANNED',
        requires: ['compute:numeric'],
        since: SINCE,
      },
      {
        id: 'simulate.units',
        engineId: 'simulate',
        name: { en: 'Unit verification', ar: 'التحقق من الوحدات' },
        description: {
          en: 'Dimensional checks on every quantity before a result is shown.',
          ar: 'فحص الأبعاد لكل كمية قبل عرض النتيجة.',
        },
        status: 'PLANNED',
        requires: ['compute:units'],
        since: SINCE,
      },
    ],
    ports: { requires: ['compute:numeric', 'compute:units'], provides: [] },
    limits: { timeoutMs: 30000 },
    limitations: [
      {
        en: 'A small, explicit model set — not general physics. Results are meaningless outside the stated range.',
        ar: 'مجموعة نماذج صغيرة وصريحة، وليست فيزياء عامة. النتائج بلا معنى خارج النطاق المعلن.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'invent',
    status: 'PLANNED',
    name: { en: 'Invent', ar: 'الاختراع' },
    summary: {
      en: 'Develops ideas against user-defined criteria and organizes prototypes.',
      ar: 'يطوّر الأفكار وفق معايير يحددها المستخدم وينظّم النماذج الأولية.',
    },
    capabilities: [
      {
        id: 'invent.matrix',
        engineId: 'invent',
        name: { en: 'Criteria matrix', ar: 'مصفوفة المعايير' },
        description: {
          en: 'Score concepts against weighted criteria, with the formula shown.',
          ar: 'تقييم المفاهيم وفق معايير موزونة، مع عرض المعادلة.',
        },
        status: 'PLANNED',
        requires: ['ArtifactWritePort'],
        since: SINCE,
      },
    ],
    ports: { requires: [], provides: [] },
    limits: { timeoutMs: 30000 },
    limitations: [
      {
        en: 'Scores reflect the weights you set. There is no hidden ranking or market validation.',
        ar: 'الدرجات تعكس الأوزان التي تحددها. لا يوجد ترتيب خفي ولا تحقّق من السوق.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'memory',
    status: 'PLANNED',
    name: { en: 'Memory', ar: 'الذاكرة' },
    summary: {
      en: 'User-controlled project and global notes, with an explicit disclosure trail.',
      ar: 'ملاحظات للمشروع وللمستخدم يتحكم بها، مع سجل إفصاح صريح.',
    },
    capabilities: [
      {
        id: 'memory.notes',
        engineId: 'memory',
        name: { en: 'Manual notes', ar: 'ملاحظات يدوية' },
        description: {
          en: 'Notes you create, scope and choose to include in a specific run.',
          ar: 'ملاحظات تنشئها وتحدد نطاقها وتختار تضمينها في طلب معين.',
        },
        status: 'PLANNED',
        requires: ['storage:local'],
        since: SINCE,
      },
    ],
    ports: { requires: [], provides: [] },
    limits: { timeoutMs: 5000 },
    limitations: [
      {
        en: 'No automatic extraction in this build: nothing is remembered without an explicit action.',
        ar: 'لا يوجد استخراج تلقائي في هذه النسخة: لا يُحفظ شيء دون إجراء صريح.',
      },
    ],
    since: SINCE,
  },
  {
    id: 'workspace',
    status: 'PROTOTYPE',
    name: { en: 'Workspace', ar: 'مساحة العمل' },
    summary: {
      en: 'Projects, tasks, files, artifacts and activity history in one place.',
      ar: 'المشاريع والمهام والملفات والمخرجات وسجل النشاط في مكان واحد.',
    },
    capabilities: [
      {
        id: 'workspace.projects',
        engineId: 'workspace',
        name: { en: 'Projects', ar: 'المشاريع' },
        description: {
          en: 'Create, describe and archive projects. Stored by the local NEXUS API in SQLite.',
          ar: 'إنشاء المشاريع ووصفها وأرشفتها. تُحفظ عبر واجهة نيكسوس المحلية في SQLite.',
        },
        status: 'PROTOTYPE',
        requires: ['storage:sqlite'],
        since: SINCE,
      },
      {
        id: 'workspace.tasks',
        engineId: 'workspace',
        name: { en: 'Tasks', ar: 'المهام' },
        description: {
          en: 'Add tasks to a project and mark them done or open. Stored by the local API.',
          ar: 'إضافة مهام إلى مشروع وتحديدها كمنجزة أو مفتوحة. تُحفظ عبر الواجهة المحلية.',
        },
        status: 'PROTOTYPE',
        requires: ['storage:sqlite'],
        since: SINCE,
      },
      {
        id: 'workspace.activity',
        engineId: 'workspace',
        name: { en: 'Activity history', ar: 'سجل النشاط' },
        description: {
          en: 'A feed of real events recorded from your own actions, served by the local API.',
          ar: 'تدفّق أحداث حقيقية مسجّلة من إجراءاتك، تقدّمه الواجهة المحلية.',
        },
        status: 'PROTOTYPE',
        requires: ['storage:sqlite'],
        since: SINCE,
      },
      {
        id: 'workspace.files',
        engineId: 'workspace',
        name: { en: 'Project files', ar: 'ملفات المشروع' },
        description: {
          en: 'Attach source documents to a project. Requires the knowledge pipeline.',
          ar: 'إرفاق مستندات المصدر بالمشروع. يتطلب مسار المعرفة.',
        },
        status: 'PLANNED',
        requires: ['storage:files'],
        since: SINCE,
      },
    ],
    ports: { requires: ['storage:sqlite'], provides: ['ArtifactWritePort'] },
    limits: { timeoutMs: 10000 },
    limitations: [
      {
        en: 'Local to this machine: one shared API, no accounts and no sync between machines.',
        ar: 'محلي على هذا الجهاز: واجهة واحدة مشتركة، بلا حسابات ولا مزامنة بين الأجهزة.',
      },
      {
        en: 'Files and artifacts tabs exist to show where they belong; upload and generation are not implemented.',
        ar: 'تبويبا الملفات والمخرجات موجودان لبيان موقعهما؛ الرفع والتوليد غير مُنفَّذين.',
      },
    ],
    surface: '/projects',
    since: SINCE,
  },
  {
    id: 'math',
    status: 'PROTOTYPE',
    name: { en: 'Math Lab', ar: 'مختبر الرياضيات' },
    summary: { en: 'Symbolic and numeric computation.', ar: 'حساب رمزي و عددي.' },
    capabilities: [
      { id: 'math.evaluate', engineId: 'math', name: { en: 'Evaluate', ar: 'تقييم' }, description: { en: 'Evaluate an expression.', ar: 'تقييم تعبير.' }, status: 'PROTOTYPE', requires: ['compute:symbolic'], since: SINCE },
      { id: 'math.solve', engineId: 'math', name: { en: 'Solve', ar: 'حل' }, description: { en: 'Solve an equation.', ar: 'حل معادلة.' }, status: 'PROTOTYPE', requires: ['compute:symbolic'], since: SINCE },
      { id: 'math.derivative', engineId: 'math', name: { en: 'Derivative', ar: 'مشتقة' }, description: { en: 'Differentiate.', ar: 'اشتقاق.' }, status: 'PROTOTYPE', requires: ['compute:symbolic'], since: SINCE },
      { id: 'math.integral', engineId: 'math', name: { en: 'Integral', ar: 'تكامل' }, description: { en: 'Integrate.', ar: 'تكامل.' }, status: 'PROTOTYPE', requires: ['compute:symbolic'], since: SINCE },
    ],
    ports: { requires: ['compute:symbolic'], provides: [] },
    limits: { timeoutMs: 30000 },
    limitations: [ { en: 'Basic symbolic operations only.', ar: 'عمليات رمزية أساسية فقط.' } ],
    surface: '/math',
    since: SINCE,
  },
  {
    id: 'engineering',
    status: 'PROTOTYPE',
    name: { en: 'Engineering Lab', ar: 'مختبر الهندسة' },
    summary: { en: 'Electrical engineering calculations.', ar: 'حسابات الهندسة الكهربائية.' },
    capabilities: [
      { id: 'engineering.ohm', engineId: 'engineering', name: { en: "Ohm's law", ar: 'قانون أوم' }, description: { en: 'Voltage, current, resistance.', ar: 'جهد، تيار، مقاومة.' }, status: 'PROTOTYPE', requires: ['compute:numeric'], since: SINCE },
      { id: 'engineering.series_resistance', engineId: 'engineering', name: { en: 'Series resistance', ar: 'مقاومة على التوالي' }, description: { en: 'Total series resistance.', ar: 'المقاومة الكلية على التوالي.' }, status: 'PROTOTYPE', requires: ['compute:numeric'], since: SINCE },
      { id: 'engineering.parallel_resistance', engineId: 'engineering', name: { en: 'Parallel resistance', ar: 'مقاومة على التوازي' }, description: { en: 'Total parallel resistance.', ar: 'المقاومة الكلية على التوازي.' }, status: 'PROTOTYPE', requires: ['compute:numeric'], since: SINCE },
      { id: 'engineering.rlc_impedance', engineId: 'engineering', name: { en: 'RLC impedance', ar: 'معاوقة RLC' }, description: { en: 'Impedance of RLC.', ar: 'معاوقة RLC.' }, status: 'PROTOTYPE', requires: ['compute:numeric'], since: SINCE },
    ],
    ports: { requires: ['compute:numeric'], provides: [] },
    limits: { timeoutMs: 30000 },
    limitations: [ { en: 'Basic calculations only, not industrial simulation.', ar: 'حسابات أساسية فقط، وليست محاكاة صناعية.' } ],
    surface: '/engineering',
    since: SINCE,
  },
  {
    id: 'document',
    status: 'PROTOTYPE',
    name: { en: 'Document Intelligence', ar: 'ذكاء المستندات' },
    summary: { en: 'Analyze, summarize, compare and answer questions from indexed documents.', ar: 'تحليل وتلخيص ومقارنة والإجابة عن أسئلة من مستندات مفهرسة.' },
    capabilities: [
      { id: 'document_analysis', engineId: 'document', name: { en: 'Analyze document', ar: 'تحليل مستند' }, description: { en: 'Structured overview of an indexed document.', ar: 'نظرة منظّمة لمستند مفهرس.' }, status: 'PROTOTYPE', requires: ['KnowledgeRetrievalPort'], since: SINCE },
      { id: 'document_summary', engineId: 'document', name: { en: 'Summarize', ar: 'تلخيص' }, description: { en: 'Summarize in several styles.', ar: 'تلخيص بأساليب متعددة.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
      { id: 'concept_extraction', engineId: 'document', name: { en: 'Extract concepts', ar: 'استخراج مفاهيم' }, description: { en: 'Extract terms, definitions, concepts.', ar: 'استخراج مصطلحات وتعريفات ومفاهيم.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
      { id: 'document_comparison', engineId: 'document', name: { en: 'Compare documents', ar: 'مقارنة مستندات' }, description: { en: 'Compare two or more documents.', ar: 'مقارنة مستندين أو أكثر.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
      { id: 'document_question_answering', engineId: 'document', name: { en: 'Question answering', ar: 'إجابة عن أسئلة' }, description: { en: 'Answer questions with citations.', ar: 'إجابة عن أسئلة مع إحالات.' }, status: 'PROTOTYPE', requires: ['provider:chat', 'KnowledgeRetrievalPort'], since: SINCE },
    ],
    ports: { requires: ['KnowledgeRetrievalPort'], provides: [] },
    limits: { timeoutMs: 120000 },
    limitations: [ { en: 'Outputs are generated and require review.', ar: 'المخرجات مُولَّدة وتحتاج مراجعة.' } ],
    surface: '/study',
    since: SINCE,
  },
  {
    id: 'study',
    status: 'PROTOTYPE',
    name: { en: 'Study Workspace', ar: 'مساحة الدراسة' },
    summary: { en: 'Generate study materials, flashcards, questions and exams.', ar: 'توليد مواد دراسية وبطاقات و أسئلة وامتحانات.' },
    capabilities: [
      { id: 'flashcard_generation', engineId: 'study', name: { en: 'Flashcards', ar: 'بطاقات' }, description: { en: 'Generate flashcards.', ar: 'توليد بطاقات.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
      { id: 'question_generation', engineId: 'study', name: { en: 'Question bank', ar: 'بنك أسئلة' }, description: { en: 'Generate questions.', ar: 'توليد أسئلة.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
      { id: 'exam_generation', engineId: 'study', name: { en: 'Exam', ar: 'امتحان' }, description: { en: 'Generate exams.', ar: 'توليد امتحانات.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
      { id: 'glossary_generation', engineId: 'study', name: { en: 'Glossary', ar: 'مسرد' }, description: { en: 'Generate glossary.', ar: 'توليد مسرد.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
      { id: 'study_plan_generation', engineId: 'study', name: { en: 'Study plan', ar: 'خطة دراسة' }, description: { en: 'Generate study plan.', ar: 'توليد خطة دراسة.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
      { id: 'mindmap_generation', engineId: 'study', name: { en: 'Mind map', ar: 'خريطة ذهنية' }, description: { en: 'Generate mind map.', ar: 'توليد خريطة ذهنية.' }, status: 'PROTOTYPE', requires: ['provider:chat'], since: SINCE },
    ],
    ports: { requires: ['KnowledgeRetrievalPort'], provides: [] },
    limits: { timeoutMs: 120000 },
    limitations: [ { en: 'Generated content requires review.', ar: 'المحتوى المُولَّد يحتاج مراجعة.' } ],
    surface: '/study',
    since: SINCE,
  },
];

export function statusCounts(engines: EngineManifest[] = ENGINES): Record<CapabilityStatus, number> {
  const counts: Record<CapabilityStatus, number> = {
    AVAILABLE: 0,
    PROTOTYPE: 0,
    PLANNED: 0,
    REQUIRES_PROVIDER: 0,
    UNAVAILABLE: 0,
  };
  for (const engine of engines) counts[engine.status] += 1;
  return counts;
}

export function findEngine(id: string): EngineManifest | undefined {
  return ENGINES.find((engine) => engine.id === id);
}

/** True only when at least one engine can actually execute a user request. */
export function hasExecutableEngine(engines: EngineManifest[] = ENGINES): boolean {
  return engines.some((engine) => engine.status === 'AVAILABLE' || engine.status === 'REQUIRES_PROVIDER');
}

/**
 * True when BRAIN can classify and plan a request, even though no engine can
 * execute it yet. The workspace uses this to allow a plan-only run whose result
 * is an honest "blocked at execution" report.
 */
export function canRouteRequests(engines: EngineManifest[] = ENGINES): boolean {
  const brain = engines.find((engine) => engine.id === 'brain');
  return brain?.status === 'AVAILABLE' || brain?.status === 'PROTOTYPE';
}
