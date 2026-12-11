import { useRef, useState } from 'react';
import {
  Cloud,
  CloudCheck,
  Copy,
  DatabaseBackup,
  Download,
  Fingerprint,
  LogOut,
  RefreshCw,
  Save,
  Upload,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { downloadBackup, parseBackup } from '@/lib/backup';
import {
  disableQuickUnlock,
  enableQuickUnlock,
  quickUnlockIsOn,
  quickUnlockSupported,
} from '@/lib/biometric';
import { Button, Card, Field, Input, SectionTitle, useToast } from '@/components/ui';

const syncLabel = {
  idle: 'جاهزة',
  saving: 'جارٍ الحفظ…',
  saved: 'محفوظة على الإنترنت',
  error: 'تعذر الحفظ',
} as const;

export default function SettingsPage() {
  const { db, cloud, updateSettings, replaceDatabase, resetDemo, signOut } = useStore();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [shopName, setShopName] = useState(db.settings.shopName);
  const [currency, setCurrency] = useState(db.settings.currency);
  const [countryCode, setCountryCode] = useState(db.settings.countryCode);
  const [lowStock, setLowStock] = useState(db.settings.lowStock);
  const [quickUnlock, setQuickUnlock] = useState(quickUnlockIsOn());
  const [quickBusy, setQuickBusy] = useState(false);

  return (
    <div className="space-y-4">
      <SectionTitle title="الإعدادات" subtitle="بيانات المتجر والطباعة والنسخ الاحتياطي" />

      {cloud.blocked ? (
        <Card className="space-y-2 border-bad/30">
          <p className="font-bold text-sm text-bad">الحفظ متوقف</p>
          <p className="text-[0.72rem] text-muted leading-relaxed">
            لم تُحمّل بيانات المتجر من السحابة، لذلك لا يُرفع أي تعديل من هذا الجهاز فوق بياناتها.
            تحققي من الشبكة ثم أعيدي المحاولة.
          </p>
          <p className="text-[0.7rem] text-bad break-words" dir="ltr">
            {cloud.blocked}
          </p>
          <Button variant="soft" onClick={() => void cloud.retryLoad()}>
            <RefreshCw size={16} /> إعادة تحميل بيانات السحابة
          </Button>
        </Card>
      ) : null}

      <Card className="space-y-3">
        <Field label="اسم المتجر">
          <Input value={shopName} onChange={(event) => setShopName(event.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="العملة">
            <Input value={currency} onChange={(event) => setCurrency(event.target.value)} />
          </Field>
          <Field label="مفتاح الدولة" hint="لأرقام واتساب، مثل 966">
            <Input dir="ltr" value={countryCode} onChange={(event) => setCountryCode(event.target.value)} />
          </Field>
        </div>
        <Field label="حد التنبيه للمخزون">
          <Input
            type="number"
            value={lowStock}
            onChange={(event) => setLowStock(Number(event.target.value))}
          />
        </Field>
        <Button
          variant="gold"
          className="w-full"
          onClick={() => {
            updateSettings({ shopName, currency, countryCode, lowStock });
            toast('تم حفظ الإعدادات');
          }}
        >
          <Save size={16} /> حفظ
        </Button>
      </Card>

      {cloud.enabled ? (
        <Card className="space-y-3">
          <div className="flex items-start gap-3">
            <span className="grid place-items-center size-10 rounded-xl bg-ink text-gold shrink-0">
              <CloudCheck size={18} />
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm">المزامنة السحابية</p>
              <p className="text-[0.7rem] text-muted mt-1 break-all" dir="ltr">
                {cloud.email}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[0.62rem] font-bold ${
                cloud.syncing === 'error' ? 'bg-[#fbeae6] text-bad' : 'bg-ok/10 text-ok'
              }`}
            >
              {syncLabel[cloud.syncing]}
            </span>
          </div>

          {cloud.shopCode ? (
            <div className="rounded-xl bg-cream-2 p-3">
              <p className="text-[0.68rem] text-muted">كود المتجر للانضمام من جهاز آخر</p>
              <div className="flex items-center justify-between gap-2 mt-1">
                <span className="font-bold tracking-[0.2em]" dir="ltr">
                  {cloud.shopCode}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(cloud.shopCode ?? '');
                      toast('تم نسخ الكود');
                    } catch {
                      toast('انسخي الكود يدوياً', 'bad');
                    }
                  }}
                  className="text-gold-deep flex items-center gap-1 text-xs font-bold"
                >
                  <Copy size={14} /> نسخ
                </button>
              </div>
            </div>
          ) : null}

          {cloud.error ? (
            <p className="text-[0.7rem] text-bad leading-relaxed">مشكلة في الحفظ: {cloud.error}</p>
          ) : (
            <p className="text-[0.7rem] text-muted leading-relaxed flex items-center gap-1.5">
              <RefreshCw size={13} /> كل تعديل تحفظينه يُرفع تلقائياً، ويظهر على أي هاتف تسجّلين فيه.
            </p>
          )}
        </Card>
      ) : (
        <Card className="space-y-3">
          <div className="flex items-start gap-3">
            <span className="grid place-items-center size-10 rounded-xl bg-ink text-gold shrink-0">
              <Cloud size={18} />
            </span>
            <div>
              <p className="font-bold text-sm">المزامنة السحابية غير مفعّلة</p>
              <p className="text-[0.7rem] text-muted leading-relaxed mt-1">
                البيانات محفوظة على هذا الجهاز فقط. لتشغيل السحابة وجوجل: أنشئي مشروع Supabase،
                نفّذي ملف الجداول، ثم ضعي المفتاحين في ملف <code className="font-bold">.env</code>{' '}
                وأعيدي تشغيل التطبيق. الخطوات كاملة في ملف{' '}
                <code className="font-bold">apps/fashion/SUPABASE_SETUP.md</code>.
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card className="space-y-3">
        <div className="flex items-center gap-3">
          <Fingerprint size={18} className="text-gold-deep" />
          <p className="text-sm font-bold">الدخول السريع بالبصمة</p>
          <span className="ms-auto text-[0.62rem] font-bold text-muted">
            {quickUnlock ? 'مفعّل' : 'متوقف'}
          </span>
        </div>
        <p className="text-[0.7rem] text-muted leading-relaxed">
          عندما تفتحين التطبيق على هذا الهاتف تظهر شاشة قفل، وتفتحينها ببصمة الإصبع بدل كتابة
          البريد وكلمة المرور. البيانات تبقى محفوظة في السحابة كما هي.
        </p>
        <Button
          variant={quickUnlock ? 'soft' : 'gold'}
          className="w-full"
          disabled={quickBusy}
          onClick={async () => {
            if (quickUnlock) {
              disableQuickUnlock();
              setQuickUnlock(false);
              toast('تم إيقاف الدخول السريع');
              return;
            }
            setQuickBusy(true);
            const supported = await quickUnlockSupported();
            if (!supported) {
              setQuickBusy(false);
              toast('لا توجد بصمة مسجّلة على هذا الجهاز', 'bad');
              return;
            }
            const message = await enableQuickUnlock(cloud.email ?? 'owner');
            setQuickBusy(false);
            if (message) {
              toast(message, 'bad');
              return;
            }
            setQuickUnlock(true);
            toast('تم تفعيل الدخول السريع');
          }}
        >
          <Fingerprint size={16} /> {quickUnlock ? 'إيقاف الدخول السريع' : 'تفعيل الدخول السريع'}
        </Button>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center gap-3">
          <DatabaseBackup size={18} className="text-gold-deep" />
          <p className="text-sm font-bold">النسخ الاحتياطي</p>
        </div>
        <p className="text-[0.7rem] text-muted leading-relaxed">
          صدّري كل البيانات في ملف لحفظها عندك. والاستيراد يرجّع البيانات من ملف، ويستبدل كل ما
          في التطبيق الآن.
        </p>
        <p className="rounded-xl bg-cream-2/70 p-2.5 text-[0.68rem] text-muted leading-relaxed">
          ملف التصدير يمكن رفعه إلى <b>جوجل درايف</b> أو <b>ون درايف</b> من تطبيق الملفات في
          هاتفك. وللاستعادة على جهاز جديد: سجّلي الدخول بالبريد نفسه فتصل بياناتك من السحابة، أو
          استوردي الملف من زر «استيراد».
        </p>
        <div className="flex gap-2">
          <Button
            variant="soft"
            className="flex-1"
            onClick={() => {
              downloadBackup(db);
              toast('تم تنزيل النسخة الاحتياطية');
            }}
          >
            <Download size={16} /> تصدير
          </Button>
          <Button variant="soft" className="flex-1" onClick={() => fileInput.current?.click()}>
            <Upload size={16} /> استيراد
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
              const next = parseBackup(await file.text());
              const ok = window.confirm(
                `سيُستبدل كل البيانات الحالية ببيانات الملف «${file.name}». هل تريدين المتابعة؟`,
              );
              if (!ok) return;
              replaceDatabase(next);
              toast('تم استيراد البيانات');
            } catch (error) {
              toast((error as Error).message, 'bad');
            }
          }}
        />
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center gap-3">
          <DatabaseBackup size={18} className="text-gold-deep" />
          <p className="text-sm font-bold">بيانات تجريبية</p>
        </div>
        <p className="text-[0.7rem] text-muted">
          يعيد التطبيق بيانات العرض الافتراضية ويحذف التعديلات الحالية. في وضع السحابة يُرفع هذا
          التغيير لكل الأجهزة.
        </p>
        <Button
          variant="danger"
          onClick={() => {
            if (window.confirm('هل تريد إعادة البيانات التجريبية؟')) {
              resetDemo();
              toast('تمت إعادة البيانات التجريبية');
            }
          }}
        >
          إعادة البيانات التجريبية
        </Button>
      </Card>

      <Button variant="soft" className="w-full" onClick={signOut}>
        <LogOut size={16} /> تسجيل الخروج
      </Button>

      <p className="pb-2 text-center text-[0.65rem] text-muted leading-relaxed">
        © 2026 دار الأناقة — جميع الحقوق محفوظة
      </p>
    </div>
  );
}
