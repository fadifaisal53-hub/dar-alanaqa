import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Crown, Download, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { useStore } from '@/lib/store';
import { googleEnabled } from '@/lib/cloud';
import { UpdateBanner } from '@/components/UpdateBanner';
import { Button, Card, Field, Input, Modal, useToast } from '@/components/ui';

export default function LoginPage() {
  const { session, emailAuth, signInWithGoogle, requestReset, cloud } = useStore();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNote, setResetNote] = useState<string | null>(null);
  /** null while we ask Supabase, so the button does not do nothing quietly. */
  const [googleReady, setGoogleReady] = useState<boolean | null>(cloud.enabled ? null : false);

  useEffect(() => {
    if (!cloud.enabled) return;
    let alive = true;
    googleEnabled().then((value) => {
      if (alive) setGoogleReady(value);
    });
    return () => {
      alive = false;
    };
  }, [cloud.enabled]);

  if (session) return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('email');
    setError(null);
    const result = await emailAuth(email, password);
    setBusy(null);
    setError(result.error);
    if (!result.error) toast('أهلاً بعودتك');
  };

  const connectGoogle = async () => {
    if (!googleReady) return;
    setBusy('google');
    setError(null);
    const message = await signInWithGoogle();
    setBusy(null);
    if (message) setError(message);
  };

  return (
    <div className="app-bg min-h-dvh flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-[26rem]">
        {/* People who never signed in still need to see a new build. */}
        <UpdateBanner className="mb-4" />
        <div className="text-center mb-7">
          <div className="mx-auto grid place-items-center size-20 rounded-[1.75rem] bg-ink text-gold shadow-[0_18px_40px_-24px_rgba(20,17,14,0.9)] ring-1 ring-gold/30">
            <Crown size={34} strokeWidth={1.6} />
          </div>
          <h1 className="font-display text-4xl mt-4 leading-none tracking-tight">دار الأناقة</h1>
        </div>

        <Card className="p-6 space-y-5 rounded-3xl border-sand/80">
          <form className="space-y-4" onSubmit={submit} autoComplete="off">
            <Field label="البريد الإلكتروني">
              <div className="relative">
                <Mail size={17} className="pointer-events-none absolute inset-y-0 left-3 my-auto text-muted/70" />
                <Input
                  type="email"
                  dir="ltr"
                  inputMode="email"
                  autoComplete="username"
                  className="input-icon-left text-left"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError(null);
                  }}
                  required
                />
              </div>
            </Field>

            <Field label="كلمة المرور">
              <div className="relative">
                <Lock size={17} className="pointer-events-none absolute inset-y-0 left-3 my-auto text-muted/70" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  className="input-icon-left input-icon-right text-left"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute inset-y-0 right-2 my-auto grid place-items-center size-8 rounded-full text-muted/70 hover:text-ink"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>

            {cloud.enabled ? (
              <button
                type="button"
                onClick={() => {
                  setResetEmail(email);
                  setResetNote(null);
                  setForgotOpen(true);
                }}
                className="text-xs font-bold text-gold-deep"
              >
                نسيت كلمة المرور؟
              </button>
            ) : null}

            {error ? (
              <p className="rounded-xl border border-bad/20 bg-bad/5 px-3 py-2 text-sm font-semibold text-bad leading-relaxed">
                {error}
              </p>
            ) : null}

            <Button
              type="submit"
              variant="gold"
              size="lg"
              className="w-full"
              disabled={busy !== null}
            >
              {busy === 'email' ? (
                <>
                  <Loader2 size={18} className="animate-spin" /> لحظة…
                </>
              ) : (
                'دخول'
              )}
            </Button>
          </form>

          {googleReady === true ? (
            <>
              <div className="flex items-center gap-3">
                <span className="h-px flex-1 bg-sand" />
                <span className="text-[0.68rem] font-semibold text-muted">أو</span>
                <span className="h-px flex-1 bg-sand" />
              </div>

              <button
                type="button"
                onClick={connectGoogle}
                disabled={busy !== null}
                className="btn btn-ghost w-full bg-white"
              >
                {busy === 'google' ? (
                  <Loader2 size={17} className="animate-spin" />
                ) : (
                  <span className="font-display text-lg leading-none">G</span>
                )}
                الدخول بحساب جوجل
              </button>
            </>
          ) : null}
        </Card>

        {Capacitor.isNativePlatform() ? null : (
          <a
            href={`${import.meta.env.BASE_URL}dar-alanaqa.apk`}
            download
            className="mt-6 flex items-center justify-center gap-2 rounded-2xl border border-sand bg-white/70 px-4 py-3 text-sm font-bold text-ink"
          >
            <Download size={16} className="text-gold-deep" /> تحميل التطبيق للهاتف (أندرويد)
          </a>
        )}

        <p className="mt-6 text-center text-[0.65rem] text-muted leading-relaxed">
          © 2026 دار الأناقة — جميع الحقوق محفوظة
        </p>

        <Modal open={forgotOpen} onClose={() => setForgotOpen(false)} title="نسيت كلمة المرور">
          <p className="text-sm leading-relaxed text-muted">
            اكتب بريد الحساب. نرسل لك رابطاً لتعيين كلمة مرور جديدة.
          </p>
          <Field label="البريد الإلكتروني">
            <Input
              type="email"
              dir="ltr"
              inputMode="email"
              className="text-left"
              value={resetEmail}
              onChange={(event) => {
                setResetEmail(event.target.value);
                setResetNote(null);
              }}
            />
          </Field>
          {resetNote ? (
            <p className="rounded-xl border border-sand bg-cream-2/70 px-3 py-2 text-xs font-semibold leading-relaxed">
              {resetNote}
            </p>
          ) : null}
          <Button
            variant="gold"
            className="w-full"
            disabled={resetBusy || !resetEmail.trim()}
            onClick={async () => {
              setResetBusy(true);
              const message = await requestReset(resetEmail);
              setResetBusy(false);
              setResetNote(
                message ?? 'أرسلنا رابط الاستعادة. افتح بريدك واضغط الرابط.',
              );
            }}
          >
            {resetBusy ? <Loader2 size={16} className="animate-spin" /> : null}
            إرسال رابط الاستعادة
          </Button>
        </Modal>
      </div>
    </div>
  );
}
