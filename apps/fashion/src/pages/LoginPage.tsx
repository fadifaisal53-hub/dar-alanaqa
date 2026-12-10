import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { CheckCircle2, Crown, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useStore } from '@/lib/store';
import { googleEnabled } from '@/lib/cloud';
import { Button, Card, Field, Input, useToast } from '@/components/ui';

const demos = [
  { label: 'تاجرة', email: 'owner@dar.com' },
  { label: 'مسوقة', email: 'sara@dar.com' },
  { label: 'مندوبة', email: 'reem@dar.com' },
];

export default function LoginPage() {
  const { session, emailAuth, signInWithGoogle, cloud } = useStore();
  const toast = useToast();
  const [email, setEmail] = useState(cloud.enabled ? '' : 'owner@dar.com');
  const [password, setPassword] = useState(cloud.enabled ? '' : '123456');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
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
    setNotice(null);
    const result = await emailAuth(email, password);
    setBusy(null);
    setError(result.error);
    setNotice(result.notice ?? null);
    if (!result.error && !result.notice) toast('أهلاً بعودتك');
  };

  const connectGoogle = async () => {
    if (!googleReady) return;
    setBusy('google');
    setError(null);
    setNotice(null);
    const message = await signInWithGoogle();
    setBusy(null);
    if (message) setError(message);
  };

  return (
    <div className="app-bg min-h-dvh flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-[26rem]">
        <div className="text-center mb-7">
          <div className="mx-auto grid place-items-center size-20 rounded-[1.75rem] bg-ink text-gold shadow-[0_18px_40px_-24px_rgba(20,17,14,0.9)] ring-1 ring-gold/30">
            <Crown size={34} strokeWidth={1.6} />
          </div>
          <h1 className="font-display text-4xl mt-4 leading-none tracking-tight">دار الأناقة</h1>
          <p className="text-sm text-muted mt-2">المخزون والمبيعات والحسابات في مكان واحد</p>
        </div>

        <Card className="p-6 space-y-5 rounded-3xl border-sand/80">
          <form className="space-y-4" onSubmit={submit}>
            <Field label="البريد الإلكتروني">
              <div className="relative">
                <Mail size={17} className="pointer-events-none absolute inset-y-0 left-3 my-auto text-muted/70" />
                <Input
                  type="email"
                  dir="ltr"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="name@example.com"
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
                  placeholder="••••••"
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

            {error ? (
              <p className="rounded-xl border border-bad/20 bg-bad/5 px-3 py-2 text-sm font-semibold text-bad leading-relaxed">
                {error}
              </p>
            ) : null}

            {notice ? (
              <p className="flex items-start gap-2 rounded-xl border border-ok/20 bg-ok/5 px-3 py-2 text-sm font-semibold text-ok leading-relaxed">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                {notice}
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

            <p className="text-center text-[0.7rem] text-muted leading-relaxed">
              {cloud.enabled
                ? 'إن لم يكن لك حساب، ننشئه تلقائياً بنفس البريد وكلمة المرور.'
                : 'الوضع المحلي: البيانات على هذا الجهاز فقط.'}
            </p>
          </form>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-sand" />
            <span className="text-[0.68rem] font-semibold text-muted">أو</span>
            <span className="h-px flex-1 bg-sand" />
          </div>

          <button
            type="button"
            onClick={connectGoogle}
            disabled={busy !== null || googleReady !== true}
            title={googleReady === false ? 'يحتاج تفعيله في Supabase' : undefined}
            className="btn btn-ghost w-full bg-white disabled:opacity-55 disabled:cursor-not-allowed"
          >
            {busy === 'google' ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <span className="font-display text-lg leading-none">G</span>
            )}
            الدخول بحساب جوجل
          </button>

          {cloud.enabled && googleReady === false ? (
            <p className="text-center text-[0.68rem] text-muted leading-relaxed">
              الدخول بجوجل غير مفعّل في Supabase بعد. استخدمي البريد أعلاه، أو فعّليه بالخطوة ٤ في
              دليل الإعداد.
            </p>
          ) : null}

          {cloud.enabled ? (
            <p className="flex items-start gap-2 rounded-xl bg-cream-2/70 px-3 py-2 text-[0.68rem] text-muted leading-relaxed">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-gold-deep" />
              بياناتك محفوظة على الإنترنت. سجّلي الدخول من أي هاتف لتجدي كل شيء كما هو.
            </p>
          ) : (
            <div className="rounded-2xl bg-cream-2 p-3">
              <p className="text-xs text-muted mb-2">حسابات تجريبية (كلمة المرور 123456):</p>
              <div className="grid grid-cols-3 gap-2">
                {demos.map((demo) => (
                  <button
                    key={demo.email}
                    type="button"
                    onClick={() => {
                      setEmail(demo.email);
                      setPassword('123456');
                      setError(null);
                    }}
                    className="rounded-xl bg-white border border-sand py-2 text-xs font-semibold"
                  >
                    {demo.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>

        <p className="text-center text-[0.68rem] text-muted mt-5 leading-relaxed">
          {cloud.enabled
            ? 'كل تعديل يُحفظ تلقائياً بعد لحظة.'
            : 'أضف مفاتيح Supabase في ملف .env لتشغيل السحابة.'}
        </p>
      </div>
    </div>
  );
}
