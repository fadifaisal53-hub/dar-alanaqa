import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, BookOpen, ChevronRight, Folder, LayoutGrid, PlugZap, ShieldCheck, Sparkles } from 'lucide-react';
import { ENGINES, statusCounts } from '@nexus/contracts';
import { useLocale, useT } from '@/lib/i18n';
import { useFormat } from '@/lib/format';
import type { TranslationKey } from '@/lib/i18n/en';
import { Brand, LocaleSwitch } from '@/app/AppShell';
import { StatusPill, buttonStyles } from '@/components/ui';
import { ThemeSwitch } from '@/components/ThemeSwitch';

const stages: TranslationKey[] = [
  'pipeline.input',
  'pipeline.understand',
  'pipeline.reason',
  'pipeline.generate',
  'pipeline.interact',
  'pipeline.validate',
  'pipeline.improve',
];

const pillars = [
  { icon: ShieldCheck, title: 'landing.pillar.provenance.title', body: 'landing.pillar.provenance.body' },
  { icon: PlugZap, title: 'landing.pillar.provider.title', body: 'landing.pillar.provider.body' },
  { icon: BadgeCheck, title: 'landing.pillar.verify.title', body: 'landing.pillar.verify.body' },
] as const;

export function LandingPage() {
  const t = useT();
  const locale = useLocale();
  const f = useFormat();
  const counts = statusCounts();
  const statuses = (Object.keys(counts) as Array<keyof typeof counts>).filter((key) => counts[key] > 0);

  return (
    <div className="relative min-h-dvh overflow-hidden">
      {/* background */}
      <div className="pointer-events-none absolute inset-0 -z-10 hero-glow" />
      <div className="pointer-events-none absolute inset-0 -z-10 hero-grid opacity-40" />

      <header className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-6">
        <Brand />
        <div className="flex items-center gap-2">
          <ThemeSwitch />
          <LocaleSwitch />
          <Link to="/workspace" className={buttonStyles('primary', 'sm')}>
            {t('landing.cta')}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] px-5 pb-24">
        {/* hero */}
        <section className="grid gap-12 py-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:py-20">
          <div className="space-y-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3.5 py-1.5 text-[11px] font-medium text-accent shadow-sm backdrop-blur">
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span className="caps">{t('landing.eyebrow')}</span>
            </p>
            <h1 className="max-w-[20ch] text-[40px] leading-[1.04] font-semibold tracking-[-0.035em] text-ink sm:text-[58px]">
              {t('landing.h1')}
              <span className="text-gradient">.</span>
            </h1>
            <p className="max-w-[56ch] text-[15.5px] leading-relaxed text-ink-soft">
              {t('landing.lede')}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to="/workspace" className={buttonStyles('primary', 'lg')}>
                {t('landing.cta')}
                <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
              <Link to="/engines" className={buttonStyles('secondary', 'lg')}>
                {t('landing.secondary')}
              </Link>
            </div>
          </div>

          {/* status card */}
          <section
            aria-labelledby="status-heading"
            className="relative overflow-hidden rounded-[var(--radius-container)] border border-line bg-surface/80 shadow-pop backdrop-blur-xl"
          >
            <div className="pointer-events-none absolute -top-24 -end-24 size-48 rounded-full bg-accent/15 blur-3xl" />
            <div className="border-b border-line bg-raised/40 px-6 py-5">
              <div className="flex items-center justify-between gap-3">
                <h2 id="status-heading" className="text-[14.5px] font-semibold text-ink">
                  {t('landing.statusTitle')}
                </h2>
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-[11px] text-ink-faint">
                  {f.n(ENGINES.length)}
                </span>
              </div>

            </div>
            <ul className="divide-y divide-line">
              {statuses.map((status) => (
                <li key={status} className="flex items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-raised/40">
                  <StatusPill status={status} />
                  <span className="tnum font-mono text-[13px] text-ink-soft">
                    {f.n(counts[status])} <span className="text-ink-faint">/</span> {f.n(ENGINES.length)}
                  </span>
                </li>
              ))}
            </ul>

          </section>
        </section>

        {/* features */}
        <section aria-labelledby="features-heading" className="border-t border-line py-12">
          <h2 id="features-heading" className="caps pb-6 text-[10.5px] font-semibold text-ink-faint">
            {t('landing.featuresTitle')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { icon: BookOpen, title: 'landing.feature.knowledge.title', body: 'landing.feature.knowledge.body', to: '/knowledge' },
              { icon: Folder, title: 'landing.feature.projects.title', body: 'landing.feature.projects.body', to: '/projects' },
              { icon: LayoutGrid, title: 'landing.feature.workspace.title', body: 'landing.feature.workspace.body', to: '/workspace' },
            ].map((feature) => {
              const Icon = feature.icon;
              return (
                <Link
                  key={feature.title}
                  to={feature.to}
                  className="lift group block rounded-[var(--radius-container)] border border-line bg-surface p-6 shadow-card"
                >
                  <span className="mb-4 grid size-10 place-items-center rounded-full bg-accent-soft text-accent transition-colors group-hover:bg-accent group-hover:text-on-accent">
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </span>
                  <h3 className="text-[15px] font-medium text-ink">{t(feature.title as TranslationKey)}</h3>
                  <p className="pt-2 text-[13px] leading-relaxed text-ink-soft">
                    {t(feature.body as TranslationKey)}
                  </p>
                </Link>
              );
            })}
          </div>
        </section>

        {/* pipeline */}
        <section aria-labelledby="pipeline-heading" className="border-t border-line py-12">
          <h2 id="pipeline-heading" className="caps pb-6 text-[10.5px] font-semibold text-ink-faint">
            {t('landing.pipelineTitle')}
          </h2>
          <ol className="flex flex-wrap items-center gap-2">
            {stages.map((stage, index) => (
              <li key={stage} className="flex items-center gap-2">
                <span className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 shadow-sm transition-colors hover:border-line-strong hover:bg-raised">
                  <span className="font-mono text-[11px] font-semibold text-accent">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="text-[12.5px] font-medium text-ink-soft">{t(stage)}</span>
                </span>
                {index < stages.length - 1 ? (
                  <ChevronRight className="size-3.5 text-ink-faint rtl:rotate-180" aria-hidden="true" />
                ) : null}
              </li>
            ))}
          </ol>
        </section>

        {/* pillars */}
        <section aria-labelledby="pillars-heading" className="border-t border-line py-12">
          <h2 id="pillars-heading" className="caps pb-6 text-[10.5px] font-semibold text-ink-faint">
            {t('landing.pillarsTitle')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {pillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.title}
                  className="lift group rounded-[var(--radius-container)] border border-line bg-surface p-6 shadow-card"
                >
                  <span className="mb-4 grid size-10 place-items-center rounded-xl bg-accent-soft text-accent transition-colors group-hover:bg-accent group-hover:text-on-accent">
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </span>
                  <h3 className="text-[15px] font-semibold text-ink">{t(pillar.title)}</h3>
                  <p className="pt-2 text-[13px] leading-relaxed text-ink-soft">
                    {t(pillar.body)}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* build */}
        <section aria-labelledby="build-heading" className="border-t border-line py-12">
          <div className="grid gap-6 rounded-[var(--radius-container)] border border-line bg-raised/50 p-7 sm:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] sm:p-9">
            <h2 id="build-heading" className="text-[17px] font-semibold text-ink">
              {t('landing.buildTitle')}
            </h2>
            <p className="max-w-[72ch] text-[13.5px] leading-relaxed text-ink-soft">
              {t('landing.buildBody')}
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2 px-5 py-7">
          <p className="text-[11.5px] text-ink-faint">{t('landing.footer')}</p>
          <span className="font-mono text-[10.5px] text-ink-faint" lang={locale}>
            {t('brand.sub')}
          </span>
        </div>
      </footer>
    </div>
  );
}