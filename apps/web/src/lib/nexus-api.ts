import type {
  ActivityEvent,
  Citation,
  Document,
  ExtractiveAnswer,
  NexusErrorCode,
  SynthesizedAnswer,
  Project,
  ProviderDescriptor,
  Run,
  RunEvent,
  RunStatus,
  Task,
  TaskStatus,
  UserPreferences,
} from '@nexus/contracts';

/**
 * The one HTTP port between the interface and the NEXUS API.
 * No other module calls fetch directly, and no secret is ever placed here.
 */

const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
const BASE = (env?.VITE_NEXUS_API ?? '/v1').replace(/\/+$/, '');

export class ApiError extends Error {
  readonly code: NexusErrorCode | 'network';
  readonly status: number;
  readonly detail?: string;
  readonly requestId?: string;
  readonly retryable: boolean;

  constructor(
    code: NexusErrorCode | 'network',
    message: string,
    status: number,
    options: { detail?: string; requestId?: string; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.detail = options.detail;
    this.requestId = options.requestId;
    this.retryable = options.retryable ?? false;
  }
}

function acceptLanguage(): string {
  const lang = typeof document === 'undefined' ? '' : document.documentElement.lang;
  return lang === 'ar' ? 'ar' : 'en';
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && init.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        'Accept-Language': acceptLanguage(),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('network', 'The NEXUS API is not reachable.', 0);
  }

  if (response.status === 204) return undefined as T;

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const envelope = body as { error?: Record<string, unknown> } | null;
    const error = envelope?.error;
    throw new ApiError(
      (error?.code as NexusErrorCode | undefined) ?? 'internal_error',
      typeof error?.message === 'string' ? error.message : response.statusText,
      response.status,
      {
        detail: typeof error?.detail === 'string' ? error.detail : undefined,
        requestId: typeof error?.requestId === 'string' ? error.requestId : undefined,
        retryable: error?.retryable === true,
      },
    );
  }
  return body as T;
}

export interface ProviderTrust {
  allowPrivate: boolean;
  allowedHosts: string[];
  localPorts: number[];
}

export interface SettingsEnvelope {
  preferences: UserPreferences;
  providers: ProviderDescriptor[];
  providerUrl?: string | null;
  providerModel: string;
  providerTimeoutSeconds?: number;
  providerTrust?: ProviderTrust;
  providerKeyPresent?: boolean;
  providerKeyNeedsReentry?: boolean;
  providerWarning?: string | null;
  secretBackend?: string;
  secretBackendDetail?: string;
}

export interface RunAccepted {
  runId: string;
  status: RunStatus;
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  objective?: string;
}

export const api = {
  getSettings: () => request<SettingsEnvelope>('/settings'),
  updateSettings: (patch: Partial<UserPreferences>) =>
    request<SettingsEnvelope>('/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
  saveProvider: (config: {
    url?: string | null;
    model?: string;
    apiKey?: string | null;
    clearApiKey?: boolean;
    trust?: ProviderTrust;
    timeoutSeconds?: number | null;
  }) =>
    request<SettingsEnvelope>('/settings/provider', {
      method: 'PUT',
      body: JSON.stringify({
        url: config.url,
        model: config.model,
        apiKey: config.apiKey,
        clearApiKey: config.clearApiKey ?? false,
        trust: config.trust,
        timeoutSeconds: config.timeoutSeconds ?? null,
      }),
    }),
  testProvider: (config: {
    url?: string | null;
    model?: string;
    apiKey?: string | null;
    trust?: ProviderTrust;
    timeoutSeconds?: number | null;
  }) =>
    request<ProviderDescriptor>('/settings/provider/test', {
      method: 'POST',
      body: JSON.stringify({
        url: config.url,
        model: config.model,
        apiKey: config.apiKey,
        trust: config.trust,
        timeoutSeconds: config.timeoutSeconds ?? null,
      }),
    }),
  /** Cached, short-timeout health probe. Never called during startup. */
  checkProviderHealth: () =>
    request<ProviderDescriptor>('/settings/provider/health', { method: 'POST' }),

  listProjects: () => request<Project[]>('/projects'),
  createProject: (input: CreateProjectInput) =>
    request<Project>('/projects', { method: 'POST', body: JSON.stringify(input) }),
  updateProject: (id: string, status: Project['status']) =>
    request<Project>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  listTasks: () => request<Task[]>('/tasks'),
  listProjectTasks: (projectId: string) => request<Task[]>(`/projects/${projectId}/tasks`),
  createTask: (projectId: string, title: string) =>
    request<Task>(`/projects/${projectId}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  updateTask: (id: string, status: TaskStatus) =>
    request<Task>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteTask: (id: string) => request<void>(`/tasks/${id}`, { method: 'DELETE' }),

  listActivity: () => request<ActivityEvent[]>('/activity'),

  listDocuments: () => request<Document[]>('/documents'),
  uploadDocument: (file: File, options: { projectId?: string; title?: string } = {}) => {
    const form = new FormData();
    form.append('file', file);
    if (options.projectId) form.append('project_id', options.projectId);
    if (options.title) form.append('title', options.title);
    return request<Document>('/documents', { method: 'POST', body: form });
  },
  deleteDocument: (id: string) => request<void>(`/documents/${id}`, { method: 'DELETE' }),
  searchDocuments: (query: string, limit = 5) =>
    request<Citation[]>(
      `/documents/search?q=${encodeURIComponent(query)}&limit=${limit}`,
    ),
  answerDocuments: (query: string, limit = 3) =>
    request<ExtractiveAnswer>('/documents/answer', {
      method: 'POST',
      body: JSON.stringify({ query, limit }),
    }),
  synthesizeDocuments: (query: string, limit = 3) =>
    request<SynthesizedAnswer>('/documents/answer/synthesized', {
      method: 'POST',
      body: JSON.stringify({ query, limit }),
    }),

  createRun: (input: {
    text: string;
    locale: UserPreferences['locale'];
    includeMemory: boolean;
  }) => request<RunAccepted>('/runs', { method: 'POST', body: JSON.stringify(input) }),
  getRun: (id: string) => request<Run>(`/runs/${id}`),
  cancelRun: (id: string) => request<Run>(`/runs/${id}/cancel`, { method: 'POST' }),

  resetData: () => request<void>('/data', { method: 'DELETE', body: JSON.stringify({ confirm: true }) }),

  runEngine: (engine: string, capability: string, input: Record<string, unknown> = {}) =>
    request<{ engine: string; capability: string; result: Record<string, unknown> }>(
      '/engines/run',
      { method: 'POST', body: JSON.stringify({ engine, capability, input }) },
    ),

  studyStats: () => request<Record<string, unknown>>('/study/stats'),
  studyFlashcards: (documentId: string) =>
    request<{ flashcards: unknown[] }>(`/study/documents/${documentId}/flashcards`),
  generateFlashcards: (documentId: string, count = 10) =>
    request<{ flashcards: unknown[] }>(`/study/documents/${documentId}/flashcards/generate?count=${count}`, { method: 'POST' }),
  dueFlashcards: (documentId?: string) =>
    request<{ flashcards: unknown[] }>(
      documentId ? `/study/flashcards/due?document_id=${encodeURIComponent(documentId)}` : '/study/flashcards/due',
    ),
  reviewFlashcard: (id: string, confidence: number) =>
    request<{ flashcard: unknown }>(`/study/flashcards/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ confidence }),
    }),
  studyQuestions: (documentId: string) =>
    request<{ questions: unknown[] }>(`/study/documents/${documentId}/questions`),
  generateQuestions: (documentId: string, questionType = 'mcq', count = 5) =>
    request<{ questions: unknown[] }>(
      `/study/documents/${documentId}/questions/generate?question_type=${encodeURIComponent(questionType)}&count=${count}`,
      { method: 'POST' },
    ),
  generateExam: (documentId: string, count = 10) =>
    request<{ exam: unknown }>(`/study/documents/${documentId}/exam/generate?count=${count}`, { method: 'POST' }),
  getExam: (id: string) => request<{ exam: unknown }>(`/study/exams/${id}`),
  submitExam: (id: string, answers: unknown[]) =>
    request<Record<string, unknown>>(`/study/exams/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  generateGlossary: (documentId: string) =>
    request<{ glossary: unknown[] }>(`/study/documents/${documentId}/glossary`, { method: 'POST' }),
  generatePlan: (documentId: string) =>
    request<Record<string, unknown>>(`/study/documents/${documentId}/plan`, { method: 'POST' }),
  generateMindmap: (documentId: string) =>
    request<Record<string, unknown>>(`/study/documents/${documentId}/mindmap`, { method: 'POST' }),
  generateSummary: (documentId: string, style = 'short') =>
    request<Record<string, unknown>>(`/study/documents/${documentId}/summary?style=${encodeURIComponent(style)}`, { method: 'POST' }),
  analyzeDocument: (documentId: string) =>
    request<Record<string, unknown>>(`/documents/${documentId}/analyze`, { method: 'POST' }),
  summarizeDocument: (documentId: string, style = 'short') =>
    request<Record<string, unknown>>(`/documents/${documentId}/summary`, {
      method: 'POST',
      body: JSON.stringify({ style }),
    }),
  conceptsDocument: (documentId: string) =>
    request<Record<string, unknown>>(`/documents/${documentId}/concepts`, { method: 'POST' }),
  compareDocuments: (ids: string[]) =>
    request<Record<string, unknown>>('/documents/compare', {
      method: 'POST',
      body: JSON.stringify({ document_ids: ids }),
    }),
  qaDocuments: (query: string, ids?: string[], limit = 5) =>
    request<Record<string, unknown>>('/documents/qa', {
      method: 'POST',
      body: JSON.stringify({ query, document_ids: ids, limit }),
    }),

  listVisualizations: () => request<unknown[]>('/visualizations'),
  getVisualization: (id: string) => request<Record<string, unknown>>(`/visualizations/${id}`),
  createVisualization: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>('/visualizations', { method: 'POST', body: JSON.stringify(payload) }),
  updateVisualization: (id: string, payload: Record<string, unknown>) =>
    request<Record<string, unknown>>(`/visualizations/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteVisualization: (id: string) => request<void>(`/visualizations/${id}`, { method: 'DELETE' }),
  vizFromDocument: (documentId: string, vizType = 'concept_map') =>
    request<Record<string, unknown>>('/visualizations/from-document', {
      method: 'POST',
      body: JSON.stringify({ document_id: documentId, viz_type: vizType }),
    }),
  vizMathPlot: (expression: string, xMin = -5, xMax = 5, points = 100) =>
    request<Record<string, unknown>>('/visualizations/math-plot', {
      method: 'POST',
      body: JSON.stringify({ expression, x_min: xMin, x_max: xMax, points }),
    }),
  vizMathPlotMulti: (expressions: string[], xMin = -5, xMax = 5, points = 100) =>
    request<Record<string, unknown>>('/visualizations/math-plot-multi', {
      method: 'POST',
      body: JSON.stringify({ expressions, x_min: xMin, x_max: xMax, points }),
    }),
  vizCircuit: (voltage: number, resistance: number) =>
    request<Record<string, unknown>>('/visualizations/circuit', {
      method: 'POST',
      body: JSON.stringify({ voltage, resistance }),
    }),
  vizSeries: (voltage: number, resistances: number[]) =>
    request<Record<string, unknown>>('/visualizations/series', {
      method: 'POST',
      body: JSON.stringify({ voltage, resistances }),
    }),
  vizParallel: (voltage: number, resistances: number[]) =>
    request<Record<string, unknown>>('/visualizations/parallel', {
      method: 'POST',
      body: JSON.stringify({ voltage, resistances }),
    }),
  vizScene3d: (params: Record<string, unknown>) =>
    request<Record<string, unknown>>('/visualizations/scene3d', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  listAgents: () => request<unknown[]>('/agents'),
  getAgent: (id: string) => request<Record<string, unknown>>(`/agents/${id}`),
  agentHealth: (id: string) => request<Record<string, unknown>>(`/agents/${id}/health`),
  createAgentRun: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>('/agents/runs', { method: 'POST', body: JSON.stringify(payload) }),
  listAgentRuns: () => request<unknown[]>('/agents/runs'),
  getAgentRun: (id: string) => request<Record<string, unknown>>(`/agents/runs/${id}`),
  cancelAgentRun: (id: string) => request<Record<string, unknown>>(`/agents/runs/${id}/cancel`, { method: 'POST' }),
};

/** Tasks are served per project, so the store rebuilds the flat list from projects. */
export async function listTasksFor(projects: Project[]): Promise<Task[]> {
  const lists = await Promise.all(projects.map((project) => api.listProjectTasks(project.id)));
  return lists.flat();
}

export type StreamState = 'open' | 'reconnecting' | 'closed';

/**
 * Subscribes to the persisted run event log. The browser sends Last-Event-ID on
 * reconnect, so a dropped connection replays instead of losing stages.
 */
export function openRunEvents(
  runId: string,
  handlers: {
    onRun: (run: Run) => void;
    onState?: (state: StreamState) => void;
  },
): () => void {
  const source = new EventSource(`${BASE}/runs/${runId}/events`);

  const receive = (event: MessageEvent<string>) => {
    try {
      const parsed = JSON.parse(event.data) as RunEvent;
      handlers.onRun(parsed.run);
      if (parsed.type === 'run.error' || parsed.type === 'run.completed') {
        handlers.onState?.('closed');
        source.close();
      }
    } catch {
      // A malformed frame is ignored; the next frame carries a full snapshot.
    }
  };

  for (const type of ['run.created', 'run.stage', 'run.plan', 'run.completed', 'run.error']) {
    source.addEventListener(type, receive as EventListener);
  }
  source.onopen = () => handlers.onState?.('open');
  source.onerror = () => {
    handlers.onState?.(source.readyState === EventSource.CLOSED ? 'closed' : 'reconnecting');
  };

  return () => source.close();
}
