import { Link } from 'react-router-dom';
import { ENGINES, statusCounts } from '@nexus/contracts';
import { useLocale, useT } from '@/lib/i18n';
import type { TranslationKey } from '@/lib/i18n/en';
import { useDb } from '@/lib/store';
import { useFormat } from '@/lib/format';
import { EmptyState, PageHeader, Panel, StatusPill, buttonStyles } from '@/components/ui';
import { cx } from '@/components/ui';

const ACTIVITY_LABELS: Record<string, TranslationKey> = {
  'project.created': 'activity.project.created',
  'project.archived': 'activity.project.archived',
  'project.restored': 'activity.project.restored',
  'task.added': 'activity.task.added',
  'task.status': 'activity.task.status',
  'task.removed': 'activity.task.removed',
  'settings.changed': 'activity.settings.changed',
};

export function OverviewPage() {
  const t = useT();
  const locale = useLocale();
  const f = useFormat();
  const db = useDb();

  const counts = statusCounts();
  const projects = db.projects.slice(0, 5);
  const activity = db.activity.slice(0, 5);

  return (
    <div>
      <PageHeader
        title={t('overview.title')}
        description={t('overview.subtitle')}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2 p-5">
          <h2 className="text-[14px] font-medium text-ink">{t('overview.introTitle')}</h2>
          <p className="pt-2 text-[13px] leading-relaxed text-ink-soft">
            {t('overview.introBody')}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/knowledge" className={buttonStyles('primary', 'sm')}>
              {t('nav.knowledge')}
            </Link>
            <Link to="/projects" className={buttonStyles('secondary', 'sm')}>
              {t('nav.projects')}
            </Link>
            <Link to="/engines" className={buttonStyles('secondary', 'sm')}>
              {t('nav.engines')}
            </Link>
          </div>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-[12.5px] font-medium text-ink-soft">{t('overview.apiStatus')}</h2>
          <div className="mt-3 flex items-center gap-2">
            <span
              className={cx(
                'size-2 rounded-full',
                db.api.status === 'online'
                  ? 'bg-ok'
                  : db.api.status === 'connecting'
                    ? 'bg-warn'
                    : 'bg-danger',
              )}
            />
            <span className="text-[13px] text-ink">
              {db.api.status === 'online'
                ? t('api.online')
                : db.api.status === 'connecting'
                  ? t('api.connecting')
                  : t('api.offlineTitle')}
            </span>
          </div>
          <p className="pt-3 text-[11.5px] text-ink-faint">
            {t('overview.apiStatusBody')}
          </p>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel className="p-0">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-[12.5px] font-medium text-ink">{t('overview.engineStatus')}</h2>
          </div>
          <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3">
            {(Object.keys(counts) as Array<keyof typeof counts>)
              .filter((s) => counts[s] > 0)
              .map((status) => (
                <div key={status} className="bg-surface p-3">
                  <StatusPill status={status} />
                  <p className="tnum pt-1.5 font-mono text-[16px] font-medium text-ink">
                    {f.n(counts[status])}
                  </p>
                </div>
              ))}
          </div>
          <div className="border-t border-line px-4 py-3">
            <Link
              to="/engines"
              className="text-[12px] font-medium text-accent hover:underline"
            >
              {t('overview.viewEngines')} →
            </Link>
            <p className="pt-1 text-[11px] text-ink-faint">
              {t('overview.plannedNote')}
            </p>
          </div>
        </Panel>

        <Panel className="p-0">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-[12.5px] font-medium text-ink">{t('overview.recentProjects')}</h2>
          </div>
          {projects.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t('projects.empty')}
                body={t('projects.emptyBody')}
              />
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {projects.map((project) => (
                <li key={project.id} className="px-4 py-3">
                  <Link
                    to={`/projects/${project.id}`}
                    className="block text-[13px] font-medium text-ink hover:text-accent"
                  >
                    {project.name}
                  </Link>
                  <p className="text-[11.5px] text-ink-faint">
                    {project.status} · {f.relative(project.updatedAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel className="mt-4 p-0">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-[12.5px] font-medium text-ink">{t('overview.recentActivity')}</h2>
        </div>
        {activity.length === 0 ? (
          <p className="p-4 text-[12.5px] text-ink-soft">{t('activity.empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {activity.map((event) => (
              <li key={event.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-[12.5px] text-ink">
                  {ACTIVITY_LABELS[event.type] ? t(ACTIVITY_LABELS[event.type]) : event.type}
                </span>
                <span className="text-[11px] text-ink-faint">{f.relative(event.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
