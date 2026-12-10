import { useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Role } from '@/lib/types';
import { Button, Card, Empty, Field, Input, Modal, SectionTitle, Select, useToast } from '@/components/ui';

const roleLabel: Record<Role, string> = {
  merchant: 'التاجرة (كل الصلاحيات)',
  marketer: 'مسوقة (مبيعاتها فقط)',
  agent: 'مندوبة (التحصيل)',
};

export default function UsersPage() {
  const { db, session, cloud, addAccount, deleteAccount } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('123456');
  const [role, setRole] = useState<Role>('marketer');
  const [marketerId, setMarketerId] = useState('');

  const save = () => {
    if (!name.trim() || !email.trim()) return toast('الاسم والبريد مطلوبان', 'bad');
    if (!cloud.enabled && password.length < 6) return toast('كلمة المرور ٦ أحرف على الأقل', 'bad');
    if (role !== 'merchant' && !marketerId) return toast('اربط الحساب بمسوقة أو مندوبة', 'bad');
    try {
      addAccount({
        id: uid(),
        name: name.trim(),
        email: email.trim(),
        password: cloud.enabled ? '' : password,
        role,
        marketerId: role === 'merchant' ? undefined : marketerId,
      });
      setOpen(false);
      setName('');
      setEmail('');
      setPassword('123456');
      setRole('marketer');
      setMarketerId('');
      toast('تم إنشاء الحساب');
    } catch (error) {
      toast((error as Error).message, 'bad');
    }
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="المستخدمون والصلاحيات"
        subtitle="كل دور يرى ما يخصه فقط"
        action={
          <Button variant="gold" onClick={() => setOpen(true)}>
            <Plus size={16} /> حساب
          </Button>
        }
      />

      <Card className="bg-cream-2/60 text-[0.72rem] text-muted leading-relaxed">
        التاجرة ترى وتدير كل شيء. المسوقة ترى مبيعاتها وعمولاتها فقط. المندوبة ترى التحصيل والديون.
      </Card>

      {db.accounts.length === 0 ? (
        <Empty text="لا حسابات" />
      ) : (
        <div className="space-y-2.5">
          {db.accounts.map((account) => {
            const linked = db.marketers.find((marketer) => marketer.id === account.marketerId);
            return (
              <Card key={account.id} className="p-3">
                <div className="flex items-center gap-3">
                  <span className="grid place-items-center size-10 rounded-xl bg-ink text-gold shrink-0">
                    <ShieldCheck size={18} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm">
                      {account.name}
                      {account.id === session?.id ? ' (أنت)' : ''}
                    </p>
                    <p className="text-[0.68rem] text-muted truncate text-right" dir="ltr">
                      {account.email}
                    </p>
                    <p className="text-[0.66rem] text-muted mt-0.5">
                      {roleLabel[account.role]}
                      {linked ? ` · ${linked.name}` : ''}
                    </p>
                  </div>
                  {account.role !== 'merchant' ? (
                    <button
                      onClick={() => {
                        deleteAccount(account.id);
                        toast('تم حذف الحساب');
                      }}
                      className="text-muted hover:text-bad"
                      aria-label="حذف"
                    >
                      <Trash2 size={16} />
                    </button>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="حساب جديد">
        <Field label="الاسم">
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="البريد الإلكتروني">
          <Input dir="ltr" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        {cloud.enabled ? (
          <Card className="bg-cream-2/60 text-[0.72rem] text-muted leading-relaxed">
            الدخول عبر السحابة. أنشئي الحساب بنفس البريد في Supabase، ثم تدخل صاحبته بجوجل أو بكلمة مرورها هناك. لا نحفظ كلمات المرور هنا.
          </Card>
        ) : (
          <Field label="كلمة المرور">
            <Input dir="ltr" value={password} onChange={(event) => setPassword(event.target.value)} />
          </Field>
        )}
        <Field label="الدور">
          <Select value={role} onChange={(event) => setRole(event.target.value as Role)}>
            <option value="marketer">مسوقة</option>
            <option value="agent">مندوبة</option>
            <option value="merchant">تاجرة</option>
          </Select>
        </Field>
        {role !== 'merchant' ? (
          <Field label="اربط بمسوقة / مندوبة">
            <Select value={marketerId} onChange={(event) => setMarketerId(event.target.value)}>
              <option value="">اختر</option>
              {db.marketers.map((marketer) => (
                <option key={marketer.id} value={marketer.id}>
                  {marketer.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Button variant="gold" className="w-full" onClick={save}>
          إنشاء الحساب
        </Button>
      </Modal>
    </div>
  );
}
