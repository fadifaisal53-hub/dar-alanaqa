import { Link, useParams } from 'react-router-dom';
import { findEngine } from '@nexus/contracts';
import { useLocale, useT } from '@/lib/i18n';
import { useFormat } from '@/lib/format';
import { Button, EmptyState, PageHeader, Panel, StatusPill } from '@/components/ui';

export function EnginePage() {
  const { engineId } = useParams<{ engineId: string }>();
  const t = useT();
  const locale = useLocale();
  const f = useFormat();
  const engine = engineId ? findEngine(engineId) : undefined;

  if (!engine) {
    return (
      <div className="space-y-4">
        <Link to="/engines" className="text-[12.5px] text-ink-soft hover:text-ink">
          ← {t('common.back')}
        </Link>
        <EmptyState title={t('engines.notFound')} body={t('notfound.body')} />
      </div>
    );
  }

  return (
    <div>
      <div className="pb-3">
        <Link to="/engines" className="text-[12px] text-ink-soft hover:text-ink">
          ← {t('engines.title')}
        </Link>
      </div>

      <PageHeader
        title={engine.name[locale]}
        description={engine.summary[locale]}
        actions={<StatusPill status={engine.status} />}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
        <Panel>
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="text-[12.5px] font-medium text-ink">{t('engines.capability')}</h2>
            <span className="tnum font-mono text-[11px] text-ink-faint">
              {f.n(engine.capabilities.length)}
            </span>
          </div>
          <ul className="divide-y divide-line">
            {engine.capabilities.map((capability) => (
              <li key={capability.id} className="px-4 py-[var(--row-py)]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-ink">{capability.name[locale]}</p>
                    <p className="pt-0.5 max-w-[68ch] text-[12px] leading-relaxed text-ink-soft">
                      {capability.description[locale]}
                    </p>
                  </div>
                  <StatusPill status={capability.status} />
                </div>
                {capability.requires.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-1">
                    {capability.requires.map((requirement) => (
                      <li
                        key={requirement}
                        className="no-mirror rounded-[3px] border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10.5px] text-ink-faint"
                      >
                        {requirement}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
            <p className="max-w-[52ch] text-[11.5px] leading-relaxed text-ink-faint">
              {t('engines.actionDisabled')}
            </p>
            <Button variant="primary" disabled aria-describedby="engine-gate">
              {t('workspace.submit')}
            </Button>
          </div>
          <p id="engine-gate" className="sr-only">
            {t('engines.actionDisabled')}
          </p>
        </Panel>

        <div className="space-y-4">
          <Panel className="p-4">
            <h2 className="pb-2 text-[12.5px] font-medium text-ink">{t('common.limitations')}</h2>
            <ul className="space-y-2">
              {engine.limitations.map((limitation) => (
                <li
                  key={limitation.en}
                  className="border-s-2 border-warn/40 ps-2.5 text-[12px] leading-relaxed text-ink-soft"
                >
                  {limitation[locale]}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel className="p-4">
            <h2 className="pb-2 text-[12.5px] font-medium text-ink">{t('engines.whatItNeeds')}</h2>
            {engine.ports.requires.length === 0 ? (
              <p className="text-[12px] text-ink-faint">—</p>
            ) : (
              <ul className="flex flex-wrap gap-1">
                {engine.ports.requires.map((requirement) => (
                  <li
                    key={requirement}
                    className="no-mirror rounded-[3px] border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10.5px] text-ink-soft"
                  >
                    {requirement}
                  </li>
                ))}
              </ul>
            )}
            <dl className="space-y-1.5 pt-3 text-[11.5px] text-ink-faint">
              <div className="flex justify-between gap-3">
                <dt>{t('engines.since', { when: '' }).trim()}</dt>
                <dd className="tnum">{f.date(engine.since)}</dd>
              </div>
              {engine.surface ? (
                <div className="flex justify-between gap-3">
                  <dt>{t('engines.surface')}</dt>
                  <dd className="no-mirror font-mono">{engine.surface}</dd>
                </div>
              ) : null}
            </dl>
          </Panel>
        </div>
      </div>
    </div>
  );
}
