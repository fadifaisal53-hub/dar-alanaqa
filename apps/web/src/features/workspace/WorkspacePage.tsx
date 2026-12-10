import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { FolderPlus } from 'lucide-react';
import {
  ENGINES,
  canRouteRequests,
  type Run,
} from '@nexus/contracts';
import { useLocale, useT } from '@/lib/i18n';
import { useFormat } from '@/lib/format';
import { useDb } from '@/lib/store';
import { ApiError, api, openRunEvents, type StreamState } from '@/lib/nexus-api';
import {
  Button,
  Callout,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  SectionTitle,
  StatusPill,
  Textarea,
  buttonStyles,
} from '@/components/ui';
import { ActivityRow } from '@/components/ActivityRow';
import { RunPanel } from './RunPanel';

export function WorkspacePage() {
  const t = useT();
  const locale = useLocale();
  const f = useFormat();
  const db = useDb();
  const [request, setRequest] = useState('');
  const [run, setRun] = useState<Run | null>(null);
  const [stream, setStream] = useState<StreamState | 'idle'>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeStream = useRef<(() => void) | null>(null);

  useEffect(() => () => closeStream.current?.(), []);

  const routing = canRouteRequests();
  const online = db.api.status === 'online';
  const canSubmit = online && routing && request.trim().length > 0 && !submitting;

  const projects = [...db.projects]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);
  const events = [...db.activity].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    closeStream.current?.();
    try {
      const accepted = await api.createRun({
        text: request.trim(),
        locale,
        includeMemory: false,
      });
      setRun(await api.getRun(accepted.runId));
      setStream('open');
      closeStream.current = openRunEvents(accepted.runId, {
        onRun: setRun,
        onState: setStream,
      });
    } catch (cause) {
      setError(cause instanceof ApiError && cause.code !== 'network' ? cause.message : t('api.offlineBody'));
      if (cause instanceof ApiError && cause.code === 'network') setStream('idle');
    } finally {
      setSubmitting(false);
    }
  }

  async function cancel(): Promise<void> {
    if (!run) return;
    setCanceling(true);
    try {
      setRun(await api.cancelRun(run.id));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('api.errorTitle'));
    } finally {
      setCanceling(false);
    }
  }

  return (
    <div>
      <PageHeader title={t('workspace.title')} description={t('workspace.subtitle')} />

      <Panel className="p-4">
        <form onSubmit={submit} className="space-y-3">
          <Field label={t('workspace.commandLabel')} htmlFor="run-request">
            <Textarea
              id="run-request"
              value={request}
              onChange={(event) => setRequest(event.target.value)}
              placeholder={t('workspace.commandPlaceholder')}
              rows={3}
              aria-describedby="run-routing-note"
            />
          </Field>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[12px] font-medium text-ink-soft">{t('workspace.routingLabel')}</p>
              <p className="no-mirror font-mono text-[11.5px] text-ink-faint">
                BRAIN · rules · {routing ? 'PROTOTYPE' : 'PLANNED'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!online ? (
                <span className="text-[11.5px] text-warn">{t('api.offlineTitle')}</span>
              ) : null}
              <Button type="submit" variant="primary" disabled={!canSubmit}>
                {submitting ? t('run.status.planning') : t('workspace.submit')}
              </Button>
            </div>
          </div>

          <Callout
            tone={routing ? 'info' : 'warn'}
            title={routing ? t('workspace.blockedTitle') : t('workspace.noEngine')}
            id="run-routing-note"
          >
            <p>{routing ? t('workspace.blockedBody') : t('workspace.noEngine')}</p>
          </Callout>

          {error ? (
            <Callout tone="danger" title={t('api.errorTitle')}>
              {error}
            </Callout>
          ) : null}
        </form>
      </Panel>

      {run ? (
        <div className="pt-4">
          <RunPanel
            run={run}
            stream={stream}
            canceling={canceling}
            onCancel={() => void cancel()}
          />
        </div>
      ) : (
        <Panel className="mt-4 p-4">
          <EmptyState title={t('run.emptyTitle')} body={t('run.empty')} />
        </Panel>
      )}

      <div className="grid gap-4 pt-4 lg:grid-cols-2">
        <Panel>
          <div className="px-4 pt-4 pb-1">
            <SectionTitle
              hint={
                db.projects.length > 0
                  ? t('projects.total', { n: f.n(db.projects.length) })
                  : undefined
              }
            >
              {t('workspace.recentProjects')}
            </SectionTitle>
          </div>
          {projects.length === 0 ? (
            <div className="px-4 pb-4">
              <EmptyState
                icon={<FolderPlus className="size-5" aria-hidden="true" />}
                title={t('workspace.emptyProjects')}
                body={t('workspace.emptyProjectsBody')}
                action={
                  <Link to="/projects" className={buttonStyles('secondary', 'sm')}>
                    {t('workspace.createProject')}
                  </Link>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {projects.map((project) => (
                <li key={project.id}>
                  <Link
                    to={`/projects/${project.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-[var(--row-py)] transition-colors hover:bg-raised"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] text-ink">{project.name}</span>
                      <span className="block truncate text-[11.5px] text-ink-faint">
                        {t('projects.updated', { when: f.relative(project.updatedAt) })}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <div className="px-4 pt-4 pb-1">
            <SectionTitle>{t('workspace.recentActivity')}</SectionTitle>
          </div>
          {events.length === 0 ? (
            <div className="px-4 pb-4">
              <EmptyState title={t('workspace.emptyActivity')} body={t('workspace.emptyActivityBody')} />
            </div>
          ) : (
            <ul className="divide-y divide-line border-t border-line px-4">
              {events.map((event) => (
                <ActivityRow key={event.id} event={event} />
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel className="mt-4">
        <div className="px-4 pt-4 pb-1">
                      <SectionTitle>{t('workspace.engineAccess')}</SectionTitle>
        </div>
        <ul className="grid grid-cols-1 gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-5">
          {ENGINES.map((engine) => (
            <li key={engine.id} className="bg-surface">
              <Link
                to={`/engines/${engine.id}`}
                className="flex h-full flex-col justify-between gap-2 p-3.5 transition-colors hover:bg-raised"
              >
                <span className="text-[12.5px] font-medium text-ink">{engine.name[locale]}</span>
                <StatusPill status={engine.status} />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
