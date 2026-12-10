import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  Activity,
  Bot,
  BookOpen,
  Brain,
  Compass,
  Eye,
  Folder,
  GraduationCap,
  Home,
  LayoutGrid,
  Lightbulb,
  Menu,
  MoreHorizontal,
  PenTool,
  Settings,
  X,
} from 'lucide-react';
import type { Locale, ProviderDescriptor } from '@nexus/contracts';
import { useLocale, useT } from '@/lib/i18n';
import type { TranslationKey } from '@/lib/i18n/en';
import { clearError, connect, updateSettings, useDb } from '@/lib/store';
import { Button, cx } from '@/components/ui';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { RouteFallback } from '@/components/RouteFallback';

interface NavItem {
  to: string;
  label: TranslationKey;
  icon: typeof LayoutGrid;
  end?: boolean;
  primary?: boolean;
}

const items: NavItem[] = [
  { to: '/overview', label: 'nav.overview', icon: Home, primary: true },
  { to: '/workspace', label: 'nav.brain', icon: Brain, primary: true },
  { to: '/knowledge', label: 'nav.knowledge', icon: BookOpen, primary: true },
  { to: '/math', label: 'nav.math', icon: Brain, primary: true },
  { to: '/engineering', label: 'nav.engineering', icon: Activity, primary: true },
  { to: '/study', label: 'nav.study', icon: GraduationCap, primary: true },
  { to: '/visualization', label: 'nav.visualization', icon: Eye, primary: true },
  { to: '/agents', label: 'nav.agents', icon: Bot, primary: true },
  { to: '/projects', label: 'nav.projects', icon: Folder, primary: true },
  { to: '/settings', label: 'nav.settings', icon: Settings, primary: true },
  { to: '/engines/learn', label: 'nav.learning', icon: GraduationCap },
  { to: '/engines/discover', label: 'nav.discovery', icon: Compass },
  { to: '/engines/create', label: 'nav.creation', icon: PenTool },
  { to: '/engines/visual', label: 'nav.visual', icon: Eye },
  { to: '/engines/simulate', label: 'nav.simulation', icon: Activity },
  { to: '/engines/invent', label: 'nav.invention', icon: Lightbulb },
];

const primaryItems = items.filter((item) => item.primary);
const moreItems = items.filter((item) => !item.primary);

function healthTone(health: ProviderDescriptor['health']): string {
  if (health === 'ok') return 'bg-ok';
  if (health === 'unreachable' || health === 'unauthorized') return 'bg-danger';
  return 'bg-warn';
}

/** Real provider state from the store, never a hard-coded "no provider" note. */
function ProviderPill({ className }: { className?: string }) {
  const t = useT();
  const provider = useDb().provider;
  const label = provider?.configured
    ? `${provider.label} · ${t(('providerHealth.' + provider.health) as TranslationKey)}`
    : t('settings.providersEmpty');
  return (
    <span
      title={label}
      className={cx(
        'max-w-[220px] items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] text-ink-soft',
        className,
      )}
    >
      <span aria-hidden="true" className={cx('size-1.5 shrink-0 rounded-full', healthTone(provider?.health ?? 'disabled'))} />
      <span className="truncate">{label}</span>
    </span>
  );
}

function useSectionTitle(): string {
  const t = useT();
  const { pathname } = useLocation();
  const match = [...items]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) => pathname === item.to || pathname.startsWith(item.to + '/'));
  return match ? t(match.label) : t('nav.overview');
}

export function Brand({ compact = false }: { compact?: boolean }) {
  const t = useT();
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label={t('brand.name')}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent font-mono text-[14px] font-semibold text-on-accent shadow-glow">
        N
      </span>
      {!compact ? (
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold tracking-tight text-ink">
            {t('brand.name')}
          </span>
          <span className="block truncate text-[10.5px] text-ink-faint">{t('brand.sub')}</span>
        </span>
      ) : null}
    </Link>
  );
}

export function LocaleSwitch({ compact = false }: { compact?: boolean }) {
  const locale = useLocale();
  const t = useT();
  const next: Locale = locale === 'en' ? 'ar' : 'en';
  const targetLabel = next === 'ar' ? t('settings.arabic') : t('settings.english');

  return (
    <button
      type="button"
      onClick={() => void updateSettings({ locale: next })}
      className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-ink-soft transition-colors hover:border-line-strong hover:bg-raised hover:text-ink"
      aria-label={`${t('common.language')}: ${targetLabel}`}
      title={`${t('common.language')}: ${targetLabel}`}
    >
      <span className="text-[12px] font-medium">{compact ? null : targetLabel}</span>
    </button>
  );
}

export function AppShell() {
  const t = useT();
  const section = useSectionTitle();
  const db = useDb();
  const locale = db.settings.locale;
  const apiState = db.api;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const menuItemRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const drawerTriggerRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [moreOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    menuItemRefs.current[0]?.focus();
  }, [moreOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    drawerCloseRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDrawerOpen(false);
        drawerTriggerRef.current?.focus();
      }
      if (e.key !== 'Tab' || !drawerRef.current) return;
      const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const onMoreKeyDown = (event: ReactKeyboardEvent) => {
    const entries = menuItemRefs.current.filter(Boolean) as HTMLAnchorElement[];
    if (entries.length === 0) return;
    const index = entries.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      entries[(index + 1) % entries.length].focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      entries[(index - 1 + entries.length) % entries.length].focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      entries[0].focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      entries[entries.length - 1].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setMoreOpen(false);
      moreButtonRef.current?.focus();
    } else if (event.key === 'Tab') {
      setMoreOpen(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-lg focus:border focus:border-line focus:bg-surface focus:px-3 focus:py-2 focus:text-[13px] focus:text-ink"
      >
        {t('nav.primary')}
      </a>

      {/* Top navigation */}
      <header className="glass sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 md:px-8">
          <Brand />

          <nav
            aria-label={t('nav.primary')}
            className="ms-6 hidden items-center gap-1 md:flex"
          >
            {primaryItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cx(
                      'inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium transition-colors',
                      isActive
                        ? 'bg-accent/10 text-accent'
                        : 'text-ink-soft hover:bg-raised hover:text-ink',
                    )
                  }
                >
                  <Icon className="size-[16px] shrink-0" aria-hidden="true" />
                  <span>{t(item.label)}</span>
                </NavLink>
              );
            })}
            <div className="relative" ref={moreRef}>
              <button
                type="button"
                ref={moreButtonRef}
                onClick={() => setMoreOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink"
              >
                <MoreHorizontal className="size-[16px] shrink-0" aria-hidden="true" />
                <span>{t('nav.more')}</span>
              </button>
              {moreOpen ? (
                <div
                  role="menu"
                  aria-label={t('nav.more')}
                  onKeyDown={onMoreKeyDown}
                  className="absolute end-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-line bg-surface shadow-pop"
                >
                  <ul className="py-1">
                    {moreItems.map((item, index) => {
                      const Icon = item.icon;
                      return (
                        <li key={item.to}>
                          <NavLink
                            to={item.to}
                            role="menuitem"
                            tabIndex={-1}
                            ref={(element) => {
                              menuItemRefs.current[index] = element;
                            }}
                            onClick={() => setMoreOpen(false)}
                            className={({ isActive }) =>
                              cx(
                                'flex items-center gap-3 px-4 py-2.5 text-[13px] font-medium transition-colors',
                                isActive
                                  ? 'bg-accent/10 text-accent'
                                  : 'text-ink-soft hover:bg-raised hover:text-ink',
                              )
                            }
                          >
                            <Icon className="size-[16px] shrink-0" aria-hidden="true" />
                            <span>{t(item.label)}</span>
                          </NavLink>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          </nav>

          <div className="ms-auto flex items-center gap-2">
            <ProviderPill className="hidden lg:inline-flex" />
            <ThemeSwitch />
            <LocaleSwitch />
            <button
              type="button"
              ref={drawerTriggerRef}
              className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-soft transition-colors hover:bg-raised hover:text-ink md:hidden"
              aria-label={t('nav.primary')}
              aria-expanded={drawerOpen}
              aria-controls="nexus-mobile-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu className="size-[18px]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label={t('common.close')}
            className="absolute inset-0 bg-ink/30 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            id="nexus-mobile-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.primary')}
            className="absolute inset-y-0 start-0 flex w-[280px] max-w-[85vw] flex-col border-e border-line bg-surface shadow-pop"
          >
            <div className="flex h-16 items-center justify-between border-b border-line px-5">
              <Brand compact />
              <button
                type="button"
                ref={drawerCloseRef}
                className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-raised hover:text-ink"
                aria-label={t('common.close')}
                onClick={() => {
                  setDrawerOpen(false);
                  drawerTriggerRef.current?.focus();
                }}
              >
                <X className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label={t('nav.primary')} className="flex-1 px-3 py-4">
              <div className="flex flex-col gap-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setDrawerOpen(false)}
                      className={({ isActive }) =>
                        cx(
                          'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors',
                          isActive
                            ? 'bg-accent/10 text-accent'
                            : 'text-ink-soft hover:bg-raised hover:text-ink',
                        )
                      }
                    >
                      <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                      <span>{t(item.label)}</span>
                    </NavLink>
                  );
                })}
              </div>
            </nav>
            <div className="border-t border-line p-3">
              <ProviderPill className="flex w-full rounded-xl bg-canvas text-[11.5px]" />
            </div>
          </aside>
        </div>
      ) : null}

      {apiState.status !== 'online' ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-warn/30 bg-warn-soft/60 px-4 py-2.5 text-[12px] text-ink-soft md:px-8"
        >
          <span>
            {apiState.status === 'connecting'
              ? t('api.connecting')
              : `${t('api.offlineTitle')} — ${t('api.offlineBody')}`}
          </span>
          {apiState.status === 'offline' ? (
            <Button size="sm" variant="secondary" onClick={() => void connect()}>
              {t('api.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}

      <main
        id="main"
        className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 pb-12 md:px-8 md:py-10"
        lang={locale}
      >
        {db.lastError ? (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3"
          >
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink">{t('api.errorTitle')}</p>
              <p className="text-[12px] leading-relaxed text-ink-soft">{db.lastError}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={clearError}>
              {t('api.dismiss')}
            </Button>
          </div>
        ) : null}

        <ErrorBoundary
          key={pathname}
          fallback={
            <div role="alert" className="rounded-2xl border border-danger/30 bg-danger-soft p-5">
              <p className="text-[13.5px] font-semibold text-ink">{t('route.errorTitle')}</p>
              <p className="pt-1 text-[12.5px] text-ink-soft">{t('route.errorBody')}</p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-3"
                onClick={() => window.location.reload()}
              >
                {t('route.retry')}
              </Button>
            </div>
          }
        >
          <Suspense key={pathname} fallback={<RouteFallback />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Mobile bottom nav */}
      <nav
        aria-label={t('nav.primary')}
        className="glass fixed inset-x-0 bottom-0 z-30 border-t border-line md:hidden"
      >
        <div className="grid grid-cols-5">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cx(
                    'flex flex-col items-center gap-1 py-2 text-[10.5px] font-medium transition-colors',
                    isActive ? 'text-accent' : 'text-ink-faint',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cx(
                        'grid size-8 place-items-center rounded-full transition-colors',
                        isActive && 'bg-accent/10',
                      )}
                    >
                      <Icon className="size-[17px]" aria-hidden="true" />
                    </span>
                    <span className="truncate px-0.5">{t(item.label)}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
      <div className="h-16 md:hidden" aria-hidden="true" />
    </div>
  );
}