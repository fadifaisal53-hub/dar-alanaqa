import { useT } from '@/lib/i18n';

export function RouteFallback() {
  const t = useT();
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[40vh] items-center justify-center"
    >
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-4 shadow-card">
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent"
        />
        <span className="text-[12.5px] text-ink-soft">{t('route.loading')}</span>
      </div>
    </div>
  );
}
