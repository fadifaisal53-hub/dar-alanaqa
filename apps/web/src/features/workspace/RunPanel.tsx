import { cx, Button, Callout, Panel } from '@/components/ui';
import { useT } from '@/lib/i18n';
import type { TranslationKey } from '@/lib/i18n/en';
import type { Run, RunStatus, StageStatus } from '@nexus/contracts';
import type { StreamState } from '@/lib/nexus-api';

const terminal: RunStatus[] = ['succeeded', 'partial', 'failed', 'cancelled'];

const runTone: Record<RunStatus, string> = {
  queued: 'border-line-strong bg-raised text-ink-soft',
  planning: 'border-accent/40 bg-accent-soft text-accent',
  awaiting_input: 'border-warn/40 bg-warn/10 text-warn',
  running: 'border-accent/40 bg-accent-soft text-accent',
  succeeded: 'border-ok/40 bg-ok/10 text-ok',
  partial: 'border-warn/40 bg-warn/10 text-warn',
  failed: 'border-danger/40 bg-danger/10 text-danger',
  cancelled: 'border-line-strong bg-raised text-ink-soft',
};

const stageTone: Record<StageStatus, string> = {
  pending: 'text-ink-faint',
  running: 'text-accent',
  succeeded: 'text-ok',
  failed: 'text-danger',
  skipped: 'text-ink-faint',
};

function key(prefix: string, value: string): TranslationKey {
  return `${prefix}.${value}` as TranslationKey;
}

export function RunPanel({
  run,
  stream,
  canceling,
  onCancel,
}: {
  run: Run;
  stream: StreamState | 'idle';
  canceling: boolean;
  onCancel: () => void;
}) {
  const t = useT();
  const done = terminal.includes(run.status);

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[13px] font-medium text-ink">{t('run.title')}</h2>
          <span
            className={cx(
              'rounded-[3px] border px-1.5 py-0.5 text-[11px] font-medium',
              runTone[run.status],
            )}
          >
            {t(key('run.status', run.status))}
          </span>
          <span className="no-mirror font-mono text-[10.5px] text-ink-faint">{run.id}</span>
        </div>
        <div className="flex items-center gap-2 text-[11.5px] text-ink-faint">
          {stream !== 'idle' ? <span>{t(key('run.stream', stream))}</span> : null}
          {!done ? (
            <Button size="sm" variant="ghost" onClick={onCancel} disabled={canceling}>
              {t('run.cancel')}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 p-4 lg:grid-cols-2">
        <section aria-labelledby="run-stages">
          <h3 id="run-stages" className="pb-2 text-[12px] font-medium text-ink-soft">
            {t('run.stagesTitle')}
          </h3>
          <ol className="divide-y divide-line border-y border-line">
            {run.stages.map((state) => (
              <li key={state.stage} className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-[12.5px] text-ink-soft">
                  {t(key('run.stage', state.stage))}
                </span>
                <span className={cx('font-mono text-[10.5px]', stageTone[state.status])}>
                  {t(key('run.stageStatus', state.status))}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="space-y-3" aria-labelledby="run-understanding">
          <h3 id="run-understanding" className="text-[12px] font-medium text-ink-soft">
            {t('run.planTitle')}
          </h3>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[12px]">
            <dt className="text-ink-faint">{t('run.intent')}</dt>
            <dd className="text-ink">
              {run.intent ? t(key('run.intent', run.intent)) : '—'}
            </dd>
            <dt className="text-ink-faint">{t('run.method')}</dt>
            <dd className="text-ink">{t('run.methodRules')}</dd>
            <dt className="text-ink-faint">{t('run.confidence')}</dt>
            <dd className="tnum font-mono text-ink-soft">
              {run.plan ? run.plan.confidence.toFixed(2) : '—'}
            </dd>
          </dl>

          {run.plan && run.plan.matched.length > 0 ? (
            <div>
              <p className="pb-1 text-[11.5px] text-ink-faint">{t('run.matched')}</p>
              <ul className="flex flex-wrap gap-1">
                {run.plan.matched.map((word) => (
                  <li
                    key={word}
                    className="rounded-[3px] border border-line bg-canvas px-1.5 py-0.5 text-[10.5px] text-ink-soft"
                  >
                    {word}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {run.plan && run.plan.assumptions.length > 0 ? (
            <div>
              <p className="pb-1 text-[11.5px] text-ink-faint">{t('run.assumptions')}</p>
              <ul className="space-y-1">
                {run.plan.assumptions.map((assumption) => (
                  <li
                    key={assumption.en}
                    className="border-s-2 border-line-strong ps-2.5 text-[12px] leading-relaxed text-ink-soft"
                  >
                    {assumption[run.input.locale]}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>

      {run.plan ? (
        <section className="border-t border-line px-4 py-3" aria-labelledby="run-steps">
          <h3 id="run-steps" className="pb-2 text-[12px] font-medium text-ink-soft">
            {t('run.steps')}
          </h3>
          <ul className="space-y-2">
            {run.plan.steps.map((step) => (
              <li
                key={step.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-line bg-canvas px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-[12.5px] text-ink">{step.title[run.input.locale]}</p>
                  <p className="no-mirror font-mono text-[10.5px] text-ink-faint">
                    {step.engineId} · {step.capabilityId}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {step.requires.map((requirement) => (
                    <span
                      key={requirement}
                      className="no-mirror rounded-[3px] border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-faint"
                    >
                      {requirement}
                    </span>
                  ))}
                  <span
                    className={cx(
                      'rounded-[3px] border px-1.5 py-0.5 text-[10.5px] font-medium',
                      step.status === 'blocked'
                        ? 'border-warn/40 bg-warn/10 text-warn'
                        : 'border-ok/40 bg-ok/10 text-ok',
                    )}
                  >
                    {t(key('run.stepStatus', step.status))}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {run.verification ? (
        <section className="border-t border-line px-4 py-3" aria-labelledby="run-verification">
          <h3 id="run-verification" className="pb-1 text-[12px] font-medium text-ink-soft">
            {t('run.verification')}
          </h3>
          <p className="text-[12px] leading-relaxed text-ink-soft">
            {t('run.verificationSkipped')}
          </p>
          <p className="pt-1.5 text-[11.5px] text-ink-faint">
            {t('run.notVerified')}:{' '}
            <span className="no-mirror font-mono">
              {run.verification.notVerified.join(' · ')}
            </span>
          </p>
        </section>
      ) : null}

      {run.error ? (
        <div className="border-t border-line p-4">
          <Callout tone="danger" title={`${t('run.error')} · ${run.error.code}`}>
            <p>{run.error.message}</p>
            {run.error.detail ? (
              <p className="no-mirror pt-1 font-mono text-[11px] text-ink-faint">
                {run.error.detail}
              </p>
            ) : null}
          </Callout>
        </div>
      ) : null}
    </Panel>
  );
}
