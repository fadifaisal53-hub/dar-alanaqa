import { useEffect, useState } from 'react';
import { Crown, Fingerprint, Loader2, KeyRound } from 'lucide-react';
import { useStore } from '@/lib/store';
import { quickUnlockSupported, verifyQuickUnlock } from '@/lib/biometric';
import { Button } from '@/components/ui';

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { cloud, signOut } = useStore();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [supported, setSupported] = useState<boolean | null>(null);

  const scan = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const ok = await verifyQuickUnlock();
    setBusy(false);
    if (ok) onUnlock();
    else setMessage('لم تنجح البصمة. أعيدي المحاولة');
  };

  useEffect(() => {
    let alive = true;
    quickUnlockSupported().then((value) => {
      if (alive) setSupported(value);
    });
    void scan();
    return () => {
      alive = false;
    };
    // Runs once when the lock appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="app-bg min-h-dvh flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="grid place-items-center size-20 rounded-[1.75rem] bg-ink text-gold shadow-[0_18px_40px_-24px_rgba(20,17,14,0.9)] ring-1 ring-gold/30">
        <Crown size={34} strokeWidth={1.6} />
      </div>
      <h1 className="font-display text-3xl mt-4">دار الأناقة</h1>
      {cloud.email ? (
        <p className="text-xs text-muted mt-1 break-all" dir="ltr">
          {cloud.email}
        </p>
      ) : null}

      <button
        type="button"
        onClick={scan}
        disabled={busy}
        className="mt-10 grid place-items-center size-24 rounded-full bg-white border border-sand shadow-lg text-gold-deep disabled:opacity-60"
        aria-label="الدخول بالبصمة"
      >
        {busy ? <Loader2 size={38} className="animate-spin" /> : <Fingerprint size={44} strokeWidth={1.4} />}
      </button>

      <p className="font-bold mt-4">الدخول السريع</p>
      <p className="text-xs text-muted mt-1">ضعي إصبعك على المستشعر لفتح التطبيق</p>

      {message ? <p className="text-sm font-semibold text-bad mt-3">{message}</p> : null}

      {supported === false ? (
        <p className="text-sm text-muted mt-3 leading-relaxed max-w-xs">
          البصمة غير متاحة الآن. استخدمي البريد وكلمة المرور.
        </p>
      ) : null}

      <div className="mt-8 space-y-2 w-full max-w-xs">
        <Button variant="gold" size="lg" className="w-full" onClick={scan} disabled={busy}>
          <Fingerprint size={18} /> فتح بالبصمة
        </Button>
        <Button variant="ghost" className="w-full" onClick={signOut}>
          <KeyRound size={16} /> الدخول بالبريد
        </Button>
      </div>
    </div>
  );
}
