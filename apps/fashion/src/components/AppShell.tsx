import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Boxes,
  ChevronLeft,
  HandCoins,
  Home,
  LogOut,
  Menu,
  RotateCcw,
  Settings,
  ShoppingBag,
  Store,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import type { Role } from '@/lib/types';
import { UpdateBanner } from './UpdateBanner';
import { cx } from './ui';

const roleLabel: Record<Role, string> = {
  merchant: 'التاجرة',
  marketer: 'مسوقة',
  agent: 'مندوبة',
};

const moreLinks = [
  { to: '/purchases', label: 'المشتريات', icon: Truck, roles: ['merchant'] },
  { to: '/returns', label: 'المرتجعات', icon: RotateCcw, roles: ['merchant', 'marketer', 'agent'] },
  { to: '/marketers', label: 'المسوقات والمناديب', icon: Users, roles: ['merchant', 'marketer', 'agent'] },
  { to: '/customers', label: 'العميلات والموردون', icon: ShoppingBag, roles: ['merchant', 'marketer', 'agent'] },
  { to: '/debts', label: 'الديون والسداد', icon: HandCoins, roles: ['merchant', 'agent'] },
  { to: '/reports', label: 'التقارير والطباعة', icon: BarChart3, roles: ['merchant'] },
  { to: '/users', label: 'المستخدمون والصلاحيات', icon: Store, roles: ['merchant'] },
  { to: '/settings', label: 'الإعدادات', icon: Settings, roles: ['merchant'] },
] as { to: string; label: string; icon: typeof Home; roles: Role[] }[];

const tabs = [
  { to: '/', label: 'الرئيسية', icon: Home, roles: ['merchant', 'marketer', 'agent'] },
  { to: '/sales', label: 'المبيعات', icon: ShoppingBag, roles: ['merchant', 'marketer', 'agent'] },
  { to: '/products', label: 'المخزون', icon: Boxes, roles: ['merchant', 'marketer', 'agent'] },
  { to: '/debts', label: 'الديون', icon: HandCoins, roles: ['merchant', 'agent'] },
] as { to: string; label: string; icon: typeof Home; roles: Role[] }[];

export function AppShell({ children }: { children: ReactNode }) {
  const { db, session, cloud, signOut } = useStore();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const role = session?.role ?? 'merchant';
  const visibleTabs = tabs.filter((tab) => tab.roles.includes(role));
  const visibleMore = moreLinks.filter((link) => link.roles.includes(role));
  const navItems: { to: string; label: string; icon: typeof Home }[] = visibleTabs.map((tab) => ({
    ...tab,
  }));
  if (visibleMore.length) navItems.push({ to: '#more', label: 'المزيد', icon: Menu });

  return (
    <div className="app-bg min-h-dvh">
      <div className="mx-auto max-w-3xl min-h-dvh flex flex-col">
        <header className="px-4 pt-[max(0.9rem,env(safe-area-inset-top))] pb-2">
          <div className="flex items-center justify-between gap-3">
            <button
              onClick={() => setOpen(true)}
              className="grid place-items-center size-11 rounded-2xl bg-ink text-cream shadow-lg"
              aria-label="المزيد"
            >
              <Menu size={20} />
            </button>
            <div className="text-center flex-1 min-w-0">
              <div className="font-display text-2xl leading-none text-gold-deep truncate">
                {db.settings.shopName}
              </div>
              <div className="text-[0.68rem] text-muted mt-1">
                {session?.name}
                {session && session.name !== roleLabel[session.role]
                  ? ` · ${roleLabel[session.role]}`
                  : ''}
              </div>
            </div>
            <button
              onClick={() => signOut()}
              className="grid place-items-center size-11 rounded-2xl bg-white border border-sand"
              aria-label="خروج"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        <UpdateBanner className="mx-4 mb-1" />

        {cloud.blocked ? (
          <div className="mx-4 mb-1 rounded-2xl border border-bad/30 bg-[#fbeae6] px-3 py-2.5 text-[0.72rem] leading-relaxed text-bad">
            <p className="font-bold">لم تُحمَّل بيانات المتجر من السحابة.</p>
            <p className="mt-0.5">أُوقف الحفظ لحماية بيانات السحابة. لا تعدّلي الآن.</p>
            <button
              type="button"
              onClick={() => void cloud.retryLoad()}
              className="mt-1.5 rounded-lg bg-white px-2.5 py-1 font-bold"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : null}

        <main className="flex-1 px-4 pb-28 pt-2">{children}</main>

        <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-sand bg-[#fffdf8]/95 backdrop-blur">
          <div
            className="mx-auto max-w-3xl grid px-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1"
            style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
          >
            {navItems.map((tab) =>
              tab.to === '#more' ? (
                <button
                  key="more"
                  onClick={() => setOpen(true)}
                  className="flex flex-col items-center gap-0.5 py-2 text-[0.65rem] font-semibold text-muted"
                >
                  <Menu size={20} />
                  المزيد
                </button>
              ) : (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.to === '/'}
                  className={({ isActive }) =>
                    cx(
                      'flex flex-col items-center gap-0.5 py-2 text-[0.65rem] font-semibold',
                      isActive ? 'text-gold-deep' : 'text-muted',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={cx(
                          'grid place-items-center size-9 rounded-xl transition',
                          isActive ? 'bg-gold/20 text-gold-deep' : 'bg-transparent',
                        )}
                      >
                        <tab.icon size={20} />
                      </span>
                      {tab.label}
                    </>
                  )}
                </NavLink>
              ),
            )}
          </div>
        </nav>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50">
          <button
            aria-label="إغلاق"
            className="absolute inset-0 bg-ink/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <aside className="rise absolute inset-y-0 right-0 w-[86%] max-w-sm bg-cream border-s border-sand p-5 overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <div className="font-display text-2xl text-gold-deep">{db.settings.shopName}</div>
                <div className="text-xs text-muted mt-0.5">لوحة التاجرة</div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="grid place-items-center size-10 rounded-full bg-cream-2"
                aria-label="إغلاق"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-1.5">
              {visibleMore.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between rounded-2xl border border-sand bg-white/70 px-4 py-3 hover:border-gold/60"
                >
                  <span className="flex items-center gap-3 font-semibold">
                    <span className="grid place-items-center size-9 rounded-xl bg-cream-2 text-gold-deep">
                      <link.icon size={18} />
                    </span>
                    {link.label}
                  </span>
                  <ChevronLeft size={16} className="text-muted" />
                </Link>
              ))}
            </div>

            <button
              onClick={() => {
                setOpen(false);
                signOut();
                navigate('/login');
              }}
              className="btn btn-ghost w-full mt-5"
            >
              <LogOut size={16} /> تسجيل الخروج
            </button>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
