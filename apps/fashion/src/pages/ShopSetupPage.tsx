import { useState } from 'react';
import { CloudUpload, Crown, LogOut, Users } from 'lucide-react';
import { useStore } from '@/lib/store';
import { Button, Card, Field, Input, useToast } from '@/components/ui';

export default function ShopSetupPage() {
  const { db, cloud, createShop, joinShop, signOut } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [name, setName] = useState(db.settings.shopName);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const message = tab === 'create' ? await createShop(name) : await joinShop(code);
    setBusy(false);
    setError(message);
    if (!message) toast(tab === 'create' ? 'تم إنشاء المتجر ومزامنة البيانات' : 'تم الانضمام للمتجر');
  };

  return (
    <div className="app-bg min-h-dvh flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center">
          <div className="mx-auto grid place-items-center size-14 rounded-3xl bg-ink text-gold shadow-xl">
            <Crown size={26} />
          </div>
          <h1 className="font-display text-3xl mt-3">متجرك على السحابة</h1>
          <p className="text-xs text-muted mt-1" dir="ltr">
            {cloud.email}
          </p>
        </div>

        <Card className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-cream-2 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold ${tab === 'create' ? 'bg-white shadow-sm' : 'text-muted'}`}
            >
              إنشاء متجر
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('join');
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold ${tab === 'join' ? 'bg-white shadow-sm' : 'text-muted'}`}
            >
              الانضمام بكود
            </button>
          </div>

          {tab === 'create' ? (
            <>
              <div className="flex items-start gap-3">
                <span className="grid place-items-center size-10 rounded-xl bg-ink text-gold shrink-0">
                  <CloudUpload size={18} />
                </span>
                <p className="text-[0.72rem] text-muted leading-relaxed">
                  المتجر الأول يكون لكِ كتاجرة. البيانات الموجودة على هذا الجهاز ستُرفع إلى السحابة.
                </p>
              </div>
              <Field label="اسم المتجر">
                <Input value={name} onChange={(event) => setName(event.target.value)} />
              </Field>
            </>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <span className="grid place-items-center size-10 rounded-xl bg-ink text-gold shrink-0">
                  <Users size={18} />
                </span>
                <p className="text-[0.72rem] text-muted leading-relaxed">
                  اطلبي كود المتجر من التاجرة. بريدك يجب أن يكون مضافاً في صفحة المستخدمين عندها.
                </p>
              </div>
              <Field label="كود المتجر">
                <Input
                  dir="ltr"
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="A1B2C3"
                />
              </Field>
            </>
          )}

          {error ? <p className="text-sm text-bad font-semibold">{error}</p> : null}

          <Button variant="gold" size="lg" className="w-full" onClick={submit} disabled={busy}>
            {tab === 'create' ? 'إنشاء المتجر' : 'انضمام'}
          </Button>
        </Card>

        <Button variant="soft" className="w-full" onClick={signOut}>
          <LogOut size={16} /> الخروج
        </Button>
      </div>
    </div>
  );
}
