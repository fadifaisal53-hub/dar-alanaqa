import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Crown, Lock, Mail } from 'lucide-react';
import { useStore } from '@/lib/store';
import { Button, Card, Field, Input, useToast } from '@/components/ui';

const demos = [
  { label: 'تاجرة', email: 'owner@dar.com' },
  { label: 'مسوقة', email: 'sara@dar.com' },
  { label: 'مندوبة', email: 'reem@dar.com' },
];

export default function LoginPage() {
  const { session, signIn, signUp, signInWithGoogle, cloud } = useStore();
  const toast = useToast();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState(cloud.enabled ? '' : 'owner@dar.com');
  const [password, setPassword] = useState(cloud.enabled ? '' : '123456');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const message = mode === 'in' ? await signIn(email, password) : await signUp(email, password);
    setBusy(false);
    setError(message);
    if (!message) toast(mode === 'in' ? 'أهلاً بعودتك' : 'تم إنشاء الحساب');
  };

  return (
    <div className="app-bg min-h-dvh flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="mx-auto grid place-items-center size-16 rounded-3xl bg-ink text-gold shadow-xl">
            <Crown size={30} />
          </div>
          <h1 className="font-display text-4xl mt-4 leading-none">دار الأناقة</h1>
          <p className="text-sm text-muted mt-2">إدارة الأزياء والمخزون والمبيعات من هاتفك</p>
        </div>

        <Card className="p-5 space-y-4">
          {cloud.enabled ? (
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-cream-2 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('in');
                  setError(null);
                }}
                className={`rounded-xl py-2 text-xs font-bold ${mode === 'in' ? 'bg-white shadow-sm' : 'text-muted'}`}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('up');
                  setError(null);
                }}
                className={`rounded-xl py-2 text-xs font-bold ${mode === 'up' ? 'bg-white shadow-sm' : 'text-muted'}`}
              >
                حساب جديد
              </button>
            </div>
          ) : null}

          <form className="space-y-3" onSubmit={submit}>
            <Field label="البريد الإلكتروني">
              <div className="relative">
                <Mail size={16} className="absolute inset-y-0 left-3 my-auto text-muted" />
                <Input
                  type="email"
                  dir="ltr"
                  className="pl-9"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
            </Field>
            <Field label="كلمة المرور">
              <div className="relative">
                <Lock size={16} className="absolute inset-y-0 left-3 my-auto text-muted" />
                <Input
                  type="password"
                  dir="ltr"
                  className="pl-9"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
            </Field>
            {error ? <p className="text-sm text-bad font-semibold">{error}</p> : null}
            <Button type="submit" variant="gold" size="lg" className="w-full" disabled={busy}>
              {mode === 'in' ? 'تسجيل الدخول' : 'إنشاء الحساب'}
            </Button>
          </form>

          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setError(null);
              const message = await signInWithGoogle();
              if (message) {
                setError(message);
                toast(message, 'bad');
              }
            }}
            className="btn btn-ghost w-full bg-white"
          >
            <span className="font-display text-lg">G</span>
            الدخول بحساب جوجل
          </button>

          {cloud.enabled ? (
            <p className="text-center text-[0.7rem] text-muted leading-relaxed">
              بياناتك محفوظة في السحابة. سجّلي الدخول من أي هاتف لتجدي كل شيء كما هو.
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

        <p className="text-center text-[0.7rem] text-muted mt-4 leading-relaxed">
          {cloud.enabled
            ? 'المزامنة السحابية مفعّلة. كل تعديل يُحفظ على الإنترنت تلقائياً.'
            : 'البيانات الآن محفوظة على هذا الجهاز. أضف مفاتيح Supabase لتشغيل السحابة وجوجل.'}
        </p>
      </div>
    </div>
  );
}
