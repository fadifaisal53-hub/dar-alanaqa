import { useState } from 'react';
import { Crown, KeyRound, Loader2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import { Button, Card, Field, Input, useToast } from './ui';

/** Shown after the reset link opens the app: the user types a new password. */
export function ResetPasswordScreen() {
  const { setNewPassword, signOut } = useStore();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (password.length < 6) return setError('كلمة المرور ٦ أحرف على الأقل');
    if (password !== confirm) return setError('الكلمتان غير متطابقتين');
    setBusy(true);
    setError(null);
    const message = await setNewPassword(password);
    setBusy(false);
    if (message) return setError(message);
    toast('تم تغيير كلمة المرور. ادخلي بها الآن');
  };

  return (
    <div className="app-bg grid min-h-dvh place-items-center px-4 py-8">
      <div className="w-full max-w-[26rem]">
        <div className="mb-6 text-center">
          <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-ink text-gold ring-1 ring-gold/30">
            <Crown size={28} strokeWidth={1.6} />
          </div>
          <h1 className="mt-4 font-display text-2xl leading-none">كلمة مرور جديدة</h1>
          <p className="mt-2 text-xs text-muted">اختر كلمة مرور للحساب ثم ادخل بها.</p>
        </div>

        <Card className="space-y-4 rounded-3xl p-6">
          <Field label="كلمة المرور الجديدة">
            <Input
              type="password"
              dir="ltr"
              autoComplete="new-password"
              className="text-left"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
            />
          </Field>
          <Field label="تأكيد كلمة المرور">
            <Input
              type="password"
              dir="ltr"
              autoComplete="new-password"
              className="text-left"
              value={confirm}
              onChange={(event) => {
                setConfirm(event.target.value);
                setError(null);
              }}
            />
          </Field>

          {error ? (
            <p className="rounded-xl border border-bad/20 bg-bad/5 px-3 py-2 text-sm font-semibold leading-relaxed text-bad">
              {error}
            </p>
          ) : null}

          <Button variant="gold" size="lg" className="w-full" disabled={busy} onClick={save}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : <KeyRound size={17} />}
            حفظ كلمة المرور
          </Button>

          <button
            type="button"
            onClick={() => signOut()}
            className="w-full text-center text-xs font-semibold text-muted"
          >
            الدخول بحساب آخر
          </button>
        </Card>
      </div>
    </div>
  );
}
