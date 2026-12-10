import { Link } from 'react-router-dom';
import { ENGINES } from '@nexus/contracts';
import { useLocale, useT } from '@/lib/i18n';
import type { TranslationKey } from '@/lib/i18n/en';
import { PageHeader, Panel, StatusPill } from '@/components/ui';
import { useFormat } from '@/lib/format';

const legend: Array<'AVAILABLE' | 'PROTOTYPE' | 'PLANNED' | 'REQUIRES_PROVIDER' | 'UNAVAILABLE'> = [
  'AVAILABLE',
  'PROTOTYPE',
  'PLANNED',
  'REQUIRES_PROVIDER',
  'UNAVAILABLE',
];

export function EnginesPage() {
  const t = useT();
  const locale = useLocale();
  const f = useFormat();

  return (
    <div>
      <PageHeader title={t('engines.title')} description={t('engines.subtitle')} />

      <Panel className="mb-4">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-[12.5px] font-medium text-ink">{t('engines.legend')}</h2>
        </div>
        <ul className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-5">
          {legend.map((status) => (
            <li key={status} className="bg-surface p-3">
              <StatusPill status={status} />
              <p className="pt-1.5 text-[11.5px] leading-relaxed text-ink-soft">
                {t(('statusHint.' + status) as TranslationKey)}
              </p>
            </li>
          ))}
        </ul>
      </Panel>

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ENGINES.map((engine) => (
          <li key={engine.id}>
            <Link
              to={`/engines/${engine.id}`}
              className="lift flex h-full flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-card hover:border-line-strong"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-[14px] font-medium text-ink">{engine.name[locale]}</h2>
                <StatusPill status={engine.status} />
              </div>
              <p className="text-[12.5px] leading-relaxed text-ink-soft">{engine.summary[locale]}</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-ink-faint">
                <span className="tnum">
                  {f.n(engine.capabilities.length)} {t('common.capabilities')}
                </span>
                {engine.ports.requires.length > 0 ? (
                  <span className="no-mirror font-mono">{engine.ports.requires.join(' · ')}</span>
                ) : null}
              </div>
            </Link>
          </li>
        ))}
      </ul>

    </div>
  );
}
