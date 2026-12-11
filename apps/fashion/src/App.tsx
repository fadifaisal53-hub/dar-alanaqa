import { useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Crown, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LockScreen } from '@/components/LockScreen';
import { PrintHost } from '@/components/PrintHost';
import { ResetPasswordScreen } from '@/components/ResetPassword';
import { quickUnlockIsOn } from '@/lib/biometric';
import { useStore } from '@/lib/store';
import type { Role } from '@/lib/types';
import LoginPage from '@/pages/LoginPage';
import ShopSetupPage from '@/pages/ShopSetupPage';
import DashboardPage from '@/pages/DashboardPage';
import ProductsPage from '@/pages/ProductsPage';
import SalesPage from '@/pages/SalesPage';
import PurchasesPage from '@/pages/PurchasesPage';
import ReturnsPage from '@/pages/ReturnsPage';
import MarketersPage from '@/pages/MarketersPage';
import MarketerPage from '@/pages/MarketerPage';
import CustomersPage from '@/pages/CustomersPage';
import DebtsPage from '@/pages/DebtsPage';
import ReportsPage from '@/pages/ReportsPage';
import UsersPage from '@/pages/UsersPage';
import SettingsPage from '@/pages/SettingsPage';

function Protected({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { session } = useStore();
  if (!session) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(session.role)) return <Navigate to="/" replace />;
  return <AppShell>{children}</AppShell>;
}

function Splash() {
  return (
    <div className="app-bg min-h-dvh grid place-items-center p-6">
      <div className="text-center space-y-3">
        <div className="mx-auto grid place-items-center size-16 rounded-3xl bg-ink text-gold shadow-xl">
          <Crown size={30} />
        </div>
        <p className="font-display text-2xl">دار الأناقة</p>
        <p className="text-xs text-muted flex items-center justify-center gap-2">
          <Loader2 size={14} className="animate-spin" /> جارٍ تحميل بياناتك من السحابة…
        </p>
      </div>
    </div>
  );
}

export function App() {
  const { cloud } = useStore();
  const [unlocked, setUnlocked] = useState(() => !quickUnlockIsOn());

  if (cloud.enabled && cloud.recovery) return <ResetPasswordScreen />;
  if (cloud.enabled && cloud.status === 'loading') return <Splash />;
  if (cloud.enabled && cloud.status === 'ready' && !unlocked)
    return <LockScreen onUnlock={() => setUnlocked(true)} />;
  if (cloud.enabled && cloud.status === 'needs-shop') return <ShopSetupPage />;

  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/+$/, '') || '/'}>
      <PrintHost />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<Protected><DashboardPage /></Protected>} />
        <Route path="/products" element={<Protected><ProductsPage /></Protected>} />
        <Route path="/sales" element={<Protected><SalesPage /></Protected>} />
        <Route path="/purchases" element={<Protected roles={['merchant']}><PurchasesPage /></Protected>} />
        <Route path="/returns" element={<Protected><ReturnsPage /></Protected>} />
        <Route path="/marketers" element={<Protected><MarketersPage /></Protected>} />
        <Route path="/marketers/:id" element={<Protected><MarketerPage /></Protected>} />
        <Route path="/customers" element={<Protected><CustomersPage /></Protected>} />
        <Route path="/debts" element={<Protected roles={['merchant', 'agent']}><DebtsPage /></Protected>} />
        <Route path="/reports" element={<Protected roles={['merchant']}><ReportsPage /></Protected>} />
        <Route path="/users" element={<Protected roles={['merchant']}><UsersPage /></Protected>} />
        <Route path="/settings" element={<Protected roles={['merchant']}><SettingsPage /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
