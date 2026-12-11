import { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudCheck,
  Copy,
  DatabaseBackup,
  Download,
  Fingerprint,
  History,
  LogOut,
  Palette,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import type { ThemeId } from '@/lib/types';
import { APP_VERSION, checkForUpdate, openRelease, type UpdateCheck } from '@/lib/update';
import {
  downloadBackup,
  listSnapshots,
  parseBackup,
  readSnapshot,
  saveSnapshot,
  type SnapshotMeta,
} from '@/lib/backup';
import {
  disableQuickUnlock,
  enableQuickUnlock,
  quickUnlockIsOn,
  quickUnlockSupported,
} from '@/lib/biometric';
import {
  Button,
  Card,
  Field,
  Input,
  NumberInput,
  SectionTitle,
  useConfirm,
  useToast,
} from '@/components/ui';

/* Each catalog is a set of CSS color variables in styles/index.css. */
const THEMES: { id: ThemeId; name: string; hint: string; colors: string[] }[] = [
  { id: 'gold', name: 'ذهبي كلاسيكي', hint: 'الكريمي والذهبي', colors: ['#f7f2e7', '#c6a15b', '#14110e'] },
  { id: 'white', name: 'أبيض', hint: 'أبيض هادئ ورمادي', colors: ['#ffffff', '#e0e7f1', '#111c31'] },
  { id: 'royal', name: 'أزرق ملكي', hint: 'أزرق قوي وفخم', colors: ['#f2f6ff', '#2547b3', '#0b1f4d'] },
];

const syncLabel = {
  idle: 'جاهزة',
  saving: 'جارٍ الحفظ…',
  saved: 'محفوظة على الإنترنت',
  error: 'تعذر الحفظ',
} as const;

export default function SettingsPage() {
  const { db, cloud, updateSettings, replaceDatabase, resetOperations, resetAll, signOut } =
    useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const fileInput = useRef<HTMLInputElement>(null);
  const [shopName, setShopName] = useState(db.settings.shopName);
  const [currency, setCurrency] = useState(db.settings.currency);
  const [countryCode, setCountryCode] = useState(db.settings.countryCode);
  const [lowStock, setLowStock] = useState(db.settings.lowStock);
  const [theme, setTheme] = useState<ThemeId>(db.settings.theme ?? 'gold');
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>(() => listSnapshots());

  const when = (iso: string) => new Date(iso).toLocaleString('ar-EG-u-nu-latn');

  /*
   * A copy is taken before every step that cannot be undone. When the phone has
   * no room, the step stops instead of losing the shop.
   */
  const keepCopy = (reason: string) => {
    try {
      saveSnapshot(db, reason);
      setSnapshots(listSnapshots());
      return true;
    } catch (error) {
      toast((error as Error).message, 'bad');
      return false;
    }
  };

  const restoreCopy = async (snapshot: SnapshotMeta) => {
    const ok = await confirm({
      title: 'استعادة نسخة الأمان',
      message: `ستعود بيانات المتجر كما كانت في ${when(snapshot.at)}. أي تعديل بعد ذلك يُستبدل. هل تريد المتابعة؟`,
      okLabel: 'نعم، استعد',
    });
    if (!ok) return;
    const data = readSnapshot(snapshot.id);
    if (!data) {
      toast('النسخة غير موجودة على الهاتف', 'bad');
      return;
    }
    replaceDatabase(data);
    toast('رجعت البيانات من نسخة الأمان');
  };

  /* The update check runs by itself when this page opens, so the result shows. */
  useEffect(() => {
    let alive = true;
    void checkForUpdate().then((result) => {
      if (alive) setCheck(result);
    });
    return () => {
      alive = false;
    };
  }, []);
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
          <NumberInput value={lowStock} onValueChange={setLowStock} />
        </Field>
        <Button
          variant="gold"
          className="w-full"
          onClick={() => {
            updateSettings({ shopName, currency, countryCode, lowStock, theme });
            toast('تم حفظ الإعدادات');
          }}
        >
          <Save size={16} /> حفظ
        </Button>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center gap-3">
          <Palette size={18} className="text-gold-deep" />
          <p className="text-sm font-bold">كتالوج الألوان</p>
        </div>
        <p className="text-[0.7rem] text-muted leading-relaxed">
          اختر كتالوج ألوان التطبيق. التغيير يُحفظ فوراً ويظهر على كل أجهزة المتجر.
        </p>
        <div className="grid grid-cols-3 gap-2">
          {THEMES.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                setTheme(option.id);
                updateSettings({ shopName, currency, countryCode, lowStock, theme: option.id });
                toast(`الكتالوج الآن: ${option.name}`);
              }}
              className={`rounded-2xl border p-2 text-center ${
                theme === option.id ? 'border-gold ring-2 ring-gold/30' : 'border-sand'
              }`}
            >
              <span className="flex h-8 overflow-hidden rounded-lg">
                {option.colors.map((color) => (
                  <span key={color} className="flex-1" style={{ background: color }} />
                ))}
              </span>
              <span className="mt-1.5 block text-[0.7rem] font-bold">{option.name}</span>
              <span className="block text-[0.6rem] text-muted">{option.hint}</span>
              {theme === option.id ? (
                <span className="mt-0.5 block text-[0.6rem] font-bold text-gold-deep">مختار</span>
              ) : null}
            </button>
          ))}
        </div>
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
          <Download size={18} className="text-gold-deep" />
          <p className="text-sm font-bold">تحديث التطبيق</p>
          <span className="ms-auto text-[0.62rem] font-bold text-muted" dir="ltr">
            v{APP_VERSION}
          </span>
        </div>
        <p className="text-[0.7rem] text-muted leading-relaxed">
          يفحص التطبيق عند كل فتح إن كان هناك إصدار جديد. التثبيت الجديد يُوضع فوق القديم فتبقى
          كل بياناتك.
        </p>
        {check ? (
          <p
            className={`rounded-xl p-2.5 text-[0.7rem] leading-relaxed ${
              check.status === 'new'
                ? 'bg-gold/12 text-gold-deep'
                : check.status === 'error'
                  ? 'bg-[#fbeae6] text-bad'
                  : 'bg-cream-2 text-muted'
            }`}
          >
            {check.status === 'new'
              ? `الإصدار ${check.latest.versionName} جاهز للتنزيل.`
              : check.status === 'error'
                ? 'تعذر الوصول إلى ملف التحديث. تحققي من الشبكة ثم اضغطي «فحص التحديث» · أو لم يُنشر ملف التحديث بعد على الموقع.'
                : `أنت على أحدث إصدار${check.latest ? ` (${check.latest.versionName})` : ''}.`}
          </p>
        ) : null}
        <div className="flex gap-2">
          {check?.status === 'new' ? (
            <Button variant="gold" className="flex-1" onClick={() => openRelease(check.latest.apkUrl)}>
              <Download size={16} /> تحميل {check.latest.versionName}
            </Button>
          ) : null}
          <Button
            variant="soft"
            className="flex-1"
            disabled={checking}
            onClick={async () => {
              setChecking(true);
              setCheck(await checkForUpdate());
              setChecking(false);
            }}
          >
            <RefreshCw size={16} /> {checking ? 'جارٍ الفحص…' : 'فحص التحديث'}
          </Button>
        </div>
      </Card>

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
              const ok = await confirm({
                title: 'استيراد نسخة احتياطية',
                message: `سيُستبدل كل البيانات الحالية ببيانات الملف «${file.name}». هل تريد المتابعة؟`,
                okLabel: 'نعم، استورد',
              });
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
          <History size={18} className="text-gold-deep" />
          <p className="text-sm font-bold">نسخة الأمان على الهاتف</p>
          <span className="ms-auto text-[0.62rem] font-bold text-muted">{snapshots.length}</span>
        </div>
        <p className="text-[0.7rem] text-muted leading-relaxed">
          قبل «تصفير العمليات» و«حذف كل البيانات» يحفظ التطبيق نسخة على هذا الهاتف تلقائياً.
          ترجع بها البيانات إن ضغطت بالخطأ.
        </p>
        <Button
          variant="soft"
          className="w-full"
          onClick={() => {
            if (keepCopy('نسخة يدوية')) toast('حفظنا نسخة على الهاتف');
          }}
        >
          <History size={16} /> احفظ نسخة الآن
        </Button>
        {snapshots.length === 0 ? (
          <p className="rounded-xl border border-dashed border-sand bg-white/50 p-3 text-center text-[0.7rem] text-muted">
            لا نسخة محفوظة بعد
          </p>
        ) : (
          snapshots.map((snapshot) => (
            <div
              key={snapshot.id}
              className="flex items-center gap-2 rounded-xl border border-sand bg-white/70 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.72rem] font-semibold">{snapshot.reason}</p>
                <p className="text-[0.64rem] text-muted">
                  {when(snapshot.at)} · {snapshot.counts.sales} فاتورة · {snapshot.counts.products} صنف
                </p>
              </div>
              <Button
                variant="soft"
                className="shrink-0 !px-2 !py-1.5 text-[0.68rem]"
                onClick={() => void restoreCopy(snapshot)}
              >
                استعادة
              </Button>
            </div>
          ))
        )}
      </Card>

      <Card className="space-y-3 border-bad/30">
        <div className="flex items-center gap-3">
          <Trash2 size={18} className="text-bad" />
          <p className="text-sm font-bold">تصفير النظام</p>
        </div>
        <p className="text-[0.7rem] text-muted leading-relaxed">
          «تصفير العمليات» يحذف كل الفواتير والمشتريات والمرتجعات والدفعات. تبقى الأصناف
          والعميلات والموردون والمسوقات، ويبقى المخزون بكمياته الحالية. تُحفظ نسخة على
          الهاتف قبل التصفير.
        </p>
        <Button
          variant="soft"
          className="w-full"
          onClick={async () => {
            const ok = await confirm({
              title: 'تصفير كل العمليات',
              message:
                'ستُحذف كل الفواتير والمشتريات والمرتجعات والدفعات. تبقى الأصناف والناس كما هي، ويبقى المخزون بالكميات الحالية. هل تريد المتابعة؟',
              okLabel: 'نعم، صفّر',
            });
            if (!ok) return;
            if (!keepCopy('قبل تصفير العمليات')) return;
            resetOperations();
            toast('صفّرنا كل العمليات. النسخة محفوظة على الهاتف');
          }}
        >
          <RefreshCw size={16} /> تصفير العمليات
        </Button>
        <p className="text-[0.7rem] text-muted leading-relaxed">
          «حذف كل البيانات» يفرّغ المتجر تماماً: الأصناف والتصنيفات والعميلات والموردون
          والمسوقات وكل الحركات. يبقى حسابك والإعدادات فقط. تُحفظ نسخة على الهاتف قبل
          الحذف.
        </p>
        <Button
          variant="danger"
          className="w-full"
          onClick={async () => {
            const ok = await confirm({
              title: 'حذف كل بيانات المتجر',
              message:
                'سيُحذف كل شيء: الأصناف والتصنيفات والعميلات والموردون والمسوقات وكل الفواتير والمرتجعات والدفعات. لا يمكن الرجوع بعد الحفظ. هل تريد المتابعة؟',
              okLabel: 'نعم، احذف الكل',
            });
            if (!ok) return;
            if (!keepCopy('قبل حذف كل البيانات')) return;
            resetAll();
            toast('حذفنا كل بيانات المتجر. النسخة محفوظة على الهاتف');
          }}
        >
          <Trash2 size={16} /> حذف كل البيانات
        </Button>
      </Card>

      <Button variant="soft" className="w-full" onClick={signOut}>
        <LogOut size={16} /> تسجيل الخروج
      </Button>

      <p className="pb-2 text-center text-[0.65rem] text-muted leading-relaxed">
        © 2026 دار الأناقة — جميع الحقوق محفوظة · الإصدار {APP_VERSION}
      </p>

    </div>
  );
}
