import { useEffect, useRef, useState } from 'react';
import { FileText, Search, Trash2, Upload } from 'lucide-react';
import type { Citation, Document, ExtractiveAnswer, SynthesizedAnswer } from '@nexus/contracts';
import { useT } from '@/lib/i18n';
import type { TranslationKey } from '@/lib/i18n/en';
import { useFormat } from '@/lib/format';
import { ApiError, api } from '@/lib/nexus-api';
import {
  Button,
  Callout,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Panel,
  SectionTitle,
  cx,
} from '@/components/ui';

type VerificationStatus = ExtractiveAnswer['verification']['status'];

const VERIFICATION_BADGES: Record<VerificationStatus, { tone: string; label: TranslationKey }> =
  {
    passed: { tone: 'border-ok/40 bg-ok/10 text-ok', label: 'knowledge.verificationPassed' },
    failed: { tone: 'border-danger/40 bg-danger/10 text-danger', label: 'knowledge.verificationFailed' },
    skipped: {
      tone: 'border-line-strong bg-raised text-ink-soft',
      label: 'knowledge.verificationSkipped',
    },
    // Retains the old fallback: any non-passed/non-failed status was neutral.
    partial: {
      tone: 'border-line-strong bg-raised text-ink-soft',
      label: 'knowledge.verificationSkipped',
    },
  };

function CitationRow({ citation, index }: { citation: Citation; index: number }) {
  const t = useT();
  const f = useFormat();
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[12.5px] font-medium text-ink">
          <span className="tnum pe-1.5 text-ink-faint">{f.n(index)}</span>
          {citation.documentTitle}
        </p>
        <span className="no-mirror font-mono text-[10.5px] text-ink-faint">
          {t('knowledge.page', { n: f.n(citation.page) })} ·{' '}
          {t('knowledge.chars', {
            start: f.n(citation.charStart),
            end: f.n(citation.charEnd),
          })}
        </span>
      </div>
      <blockquote className="mt-1.5 border-s-2 border-accent-quiet/50 ps-3 text-[12.5px] leading-relaxed whitespace-pre-line text-ink-soft">
        {citation.quote}
      </blockquote>
    </li>
  );
}

export function KnowledgePage() {
  const t = useT();
  const f = useFormat();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [asking, setAsking] = useState(false);
  const [results, setResults] = useState<Citation[] | null>(null);
  const [answer, setAnswer] = useState<ExtractiveAnswer | null>(null);
  const [synthesized, setSynthesized] = useState<SynthesizedAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Document | null>(null);
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // `useT` returns a new function each render; keep the effect keyed to mount only.
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    let alive = true;
    api
      .listDocuments()
      .then((items) => {
        if (alive) setDocuments(items);
      })
      .catch((cause: unknown) => {
        if (alive) {
          setError(cause instanceof ApiError ? cause.message : tRef.current('api.errorTitle'));
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  function describe(cause: unknown): string {
    return cause instanceof ApiError ? cause.message : t('api.errorTitle');
  }

  async function upload(file: File): Promise<void> {
    setUploading(true);
    setError(null);
    try {
      const document = await api.uploadDocument(file);
      setDocuments((previous) => [document, ...previous]);
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function run(mode: 'search' | 'answer'): Promise<void> {
    const text = query.trim();
    if (!text) {
      setError(t('knowledge.queryRequired'));
      return;
    }
    const setBusy = mode === 'search' ? setSearching : setAsking;
    setBusy(true);
    setError(null);
    // A new query must not leave an older synthesized answer on screen.
    setSynthesized(null);
    try {
      if (mode === 'search') {
        setAnswer(null);
        setResults(await api.searchDocuments(text));
      } else {
        setResults(null);
        setAnswer(await api.answerDocuments(text));
      }
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setBusy(false);
    }
  }

  const [synthesizing, setSynthesizing] = useState(false);
  async function runSynthesize(): Promise<void> {
    const text = query.trim();
    if (!text) {
      setError(t('knowledge.queryRequired'));
      return;
    }
    setSynthesizing(true);
    setError(null);
    try {
      setResults(null);
      setAnswer(null);
      setSynthesized(await api.synthesizeDocuments(text));
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setSynthesizing(false);
    }
  }

  async function confirmDelete(): Promise<void> {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setDeleting(true);
    try {
      await api.deleteDocument(target.id);
      setDocuments((previous) => previous.filter((item) => item.id !== target.id));
      setResults((previous) => previous?.filter((item) => item.documentId !== target.id) ?? null);
      setAnswer(null);
      setPendingDelete(null);
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setDeleting(false);
    }
  }

  const badge = VERIFICATION_BADGES[answer?.verification.status ?? 'skipped'];

  return (
    <div>
      <PageHeader
        title={t('knowledge.title')}
        description={t('knowledge.subtitle')}
        actions={
          <>
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,.md,.markdown,.txt"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
            <Button
              variant="primary"
              disabled={uploading}
              onClick={() => fileInput.current?.click()}
              aria-describedby="upload-hint"
            >
              <Upload className="size-4" aria-hidden="true" />
              {uploading ? t('knowledge.uploading') : t('knowledge.upload')}
            </Button>
          </>
        }
      />

      <p id="upload-hint" className="pb-4 text-[11.5px] text-ink-faint">
        {t('knowledge.uploadHint')}
      </p>

      {error ? (
        <div className="pb-4">
          <Callout tone="danger" title={t('api.errorTitle')}>
            {error}
          </Callout>
        </div>
      ) : null}

      <div
        className="relative"
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files?.[0];
          if (file) void upload(file);
        }}
      >
        {dragging ? (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-[var(--radius-container)] border-2 border-dashed border-accent bg-accent-soft/60 backdrop-blur-sm">
            <p className="text-[13px] font-medium text-accent">{t('knowledge.upload')}</p>
          </div>
        ) : null}
        <Panel>
        <div className="border-b border-line px-4 pt-4 pb-1">
          <SectionTitle
            hint={
              documents.length > 0
                ? t('knowledge.documentsCount', { n: f.n(documents.length) })
                : undefined
            }
          >
            {t('knowledge.documents')}
          </SectionTitle>
        </div>
        {loading ? (
          <p className="p-4 text-[12.5px] text-ink-faint">{t('api.connecting')}</p>
        ) : documents.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<FileText className="size-5" aria-hidden="true" />}
              title={t('knowledge.empty')}
              body={t('knowledge.emptyBody')}
            />
          </div>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {documents.map((document) => (
              <li
                key={document.id}
                className="flex flex-wrap items-start justify-between gap-3 px-4 py-[var(--row-py)]"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] text-ink">{document.title}</p>
                  <p className="no-mirror truncate font-mono text-[11px] text-ink-faint">
                    {document.filename}
                  </p>
                  <p className="pt-0.5 text-[11.5px] text-ink-faint">
                    {document.pageCount
                      ? `${t('knowledge.pages', { n: f.n(document.pageCount) })} · `
                      : ''}
                    {t('knowledge.kilobytes', {
                      n: f.n(Math.max(1, Math.round(document.sizeBytes / 1024))),
                    })}{' '}
                    ·{' '}
                    {t(('knowledge.status.' + document.status) as TranslationKey)} ·{' '}
                    {f.relative(document.createdAt)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('knowledge.delete')}
                  title={t('knowledge.delete')}
                  onClick={() => setPendingDelete(document)}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      </div>

      <Panel className="mt-4 p-4">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run('search');
          }}
          className="space-y-3"
        >
          <Field
            label={t('knowledge.ask')}
            hint={t('knowledge.askHint')}
            htmlFor="knowledge-query"
          >
            <Input
              id="knowledge-query"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('knowledge.askPlaceholder')}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={searching}>
              <Search className="size-3.5" aria-hidden="true" />
              {t('knowledge.search')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={asking}
              onClick={() => void run('answer')}
            >
              {t('knowledge.ask')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={synthesizing}
              onClick={() => void runSynthesize()}
            >
              {synthesizing ? t('knowledge.synthesizing') : t('knowledge.synthesize')}
            </Button>
          </div>
        </form>
      </Panel>

      {answer ? (
        <Panel className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 className="text-[12.5px] font-medium text-ink">{t('knowledge.answerTitle')}</h2>
            <span
              className={cx(
                'rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
                badge.tone,
              )}
            >
              {t(badge.label)}
            </span>
          </div>
          {answer.refused ? (
            <div className="p-4">
              <Callout tone="warn" title={t('knowledge.answerTitle')}>
                {answer.reason === 'no_documents'
                  ? t('knowledge.refusedNoDocuments')
                  : t('knowledge.refusedNoMatch')}
              </Callout>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {answer.citations.map((citation, index) => (
                <CitationRow key={citation.chunkId} citation={citation} index={index + 1} />
              ))}
            </ul>
          )}
        </Panel>
      ) : null}

      {synthesized ? (
        <Panel className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 className="text-[12.5px] font-medium text-ink">{t('knowledge.answerTitle')}</h2>
            <span
              className={cx(
                'rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
                VERIFICATION_BADGES[synthesized.verification.status ?? 'skipped'].tone,
              )}
            >
              {t(VERIFICATION_BADGES[synthesized.verification.status ?? 'skipped'].label)}
            </span>
          </div>
          {synthesized.refused ? (
            <div className="p-4">
              <Callout tone="warn" title={t('knowledge.answerTitle')}>
                {synthesized.reason === 'no_documents'
                  ? t('knowledge.refusedNoDocuments')
                  : t('knowledge.refusedNoMatch')}
              </Callout>
            </div>
          ) : (
            <div className="p-4 space-y-3">
              <p className="text-[13px] leading-relaxed text-ink whitespace-pre-line">
                {synthesized.answer}
              </p>
              {synthesized.unsupported.length > 0 ? (
                <Callout tone="warn" title={t('knowledge.unsupportedTitle')}>
                  <ul className="list-disc ps-4 text-[12px]">
                    {synthesized.unsupported.map((claim, index) => (
                      <li key={index}>{claim}</li>
                    ))}
                  </ul>
                </Callout>
              ) : null}
              <p className="text-[11px] text-ink-faint">
                {t('knowledge.generatedNote')}
              </p>
              <ul className="divide-y divide-line border-t border-line">
                {synthesized.citations.map((citation, index) => (
                  <CitationRow key={citation.chunkId} citation={citation} index={index + 1} />
                ))}
              </ul>
            </div>
          )}
        </Panel>
      ) : null}

      {results ? (
        <Panel className="mt-4">
          <div className="border-b border-line px-4 pt-4 pb-1">
            <SectionTitle hint={t('knowledge.citations', { n: f.n(results.length) })}>
              {t('knowledge.searchResults', { n: f.n(results.length) })}
            </SectionTitle>
          </div>
          {results.length === 0 ? (
            <p className="p-4 text-[12.5px] text-ink-soft">{t('knowledge.noResults')}</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {results.map((citation, index) => (
                <CitationRow key={citation.chunkId} citation={citation} index={index + 1} />
              ))}
            </ul>
          )}
        </Panel>
      ) : null}

      <Modal
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={t('knowledge.deleteTitle')}
        description={t('knowledge.deleteBody')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingDelete(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" disabled={deleting} onClick={() => void confirmDelete()}>
              {t('knowledge.deleteConfirm')}
            </Button>
          </>
        }
      />
    </div>
  );
}
