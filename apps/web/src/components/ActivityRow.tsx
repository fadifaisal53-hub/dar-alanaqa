import type { ActivityEvent, ActivityType } from '@nexus/contracts';
import type { TranslationKey } from '@/lib/i18n/en';
import { useT } from '@/lib/i18n';
import { useFormat } from '@/lib/format';

const labels: Record<ActivityType, TranslationKey> = {
  'project.created': 'activity.project.created',
  'project.archived': 'activity.project.archived',
  'project.restored': 'activity.project.restored',
  'task.added': 'activity.task.added',
  'task.status': 'activity.task.status',
  'task.removed': 'activity.task.removed',
  'settings.changed': 'activity.settings.changed',
};

export function ActivityRow({ event }: { event: ActivityEvent }) {
  const t = useT();
  const f = useFormat();
  const detail =
    typeof event.data?.name === 'string'
      ? event.data.name
      : typeof event.data?.title === 'string'
        ? event.data.title
        : null;

  return (
    <li className="flex items-start justify-between gap-4 py-[var(--row-py)]">
      <div className="flex min-w-0 items-start gap-2.5">
        <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-line-strong" />
        <div className="min-w-0">
          <p className="text-[13px] text-ink">{t(labels[event.type])}</p>
          {detail ? (
            <p className="truncate text-[12px] text-ink-faint" title={detail}>
              {detail}
            </p>
          ) : null}
        </div>
      </div>
      <time dateTime={event.at} className="shrink-0 text-[11.5px] text-ink-faint tnum">
        {f.relative(event.at)}
      </time>
    </li>
  );
}
