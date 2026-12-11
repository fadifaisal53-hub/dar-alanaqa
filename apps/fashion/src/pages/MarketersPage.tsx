import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Marketer } from '@/lib/types';
import { money } from '@/lib/format';
import {
  TIER_BONUS,
  TIER_LABEL,
  marketerDue,
  marketerEarned,
  marketerLevel,
  marketerPaid,
  marketerSales,
} from '@/lib/calc';
import { openPrint, table } from '@/lib/print';
import {
  Button,
  Card,
  Empty,
  Field,
  Input,
  Modal,
  SectionTitle,
  Select,
  cx,
  useConfirm,
  useToast,
} from '@/components/ui';

const blank = (): Marketer => ({ id: '', name: '', phone: '', kind: 'marketer', tier: 'bronze' });

export default function MarketersPage() {
  const { db, session, saveMarketer, deleteMarketer } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Marketer | null>(null);
  const currency = db.settings.currency;

  const list =
    session?.role === 'merchant'
      ? db.marketers
      : db.marketers.filter((marketer) => marketer.id === session?.marketerId);

  const save = () => {
    if (!editing?.name.trim()) return toast('اكتب الاسم', 'bad');
    saveMarketer({ ...editing, id: editing.id || uid() });
    setEditing(null);
    toast('تم الحفظ');
  };

  const printCommissions = () => {
    const rows = list.map((marketer) => {
      const level = marketerLevel(db, marketer);
      return [
        marketer.name,
        marketer.kind === 'marketer' ? 'مسوقة' : 'مندوبة',
        TIER_LABEL[level.tier],
        money(marketerSales(db, marketer.id), currency),
        `${Math.round(level.bonus * 100)}%`,
        money(marketerEarned(db, marketer.id), currency),
        money(marketerPaid(db, marketer.id), currency),
        money(marketerDue(db, marketer.id), currency),
      ];
    });
    openPrint(
      'تقرير العمولات',
      db.settings.shopName,
      `<h2>تقرير المسوقات والعمولات</h2>
       ${table(
         ['الاسم', 'النوع', 'المستوى', 'المبيعات', 'مكافأة المستوى', 'المكتسب', 'المدفوع', 'المستحق'],
         rows,
       )}
       ${table(
         ['البيان', 'المبلغ'],
         [['إجمالي المستحق', money(list.reduce((sum, m) => sum + Math.max(0, marketerDue(db, m.id)), 0), currency)]],
       )}`,
    );
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="المسوقات والمناديب"
        subtitle="المستويات: برونزي · فضي ٥٪ · ذهبي ١٠٪"
        action={
          session?.role === 'merchant' ? (
            <Button variant="gold" onClick={() => setEditing(blank())}>
              <Plus size={16} /> إضافة
            </Button>
          ) : undefined
        }
      />

      {list.length === 0 ? (
        <Empty text="لا يوجد سجل" />
      ) : (
        <div className="space-y-2.5">
          {list.map((marketer) => {
            const level = marketerLevel(db, marketer);
            const due = marketerDue(db, marketer.id);
            const progress = level.nextAt
              ? Math.min(100, Math.round((level.sales / level.nextAt) * 100))
              : 100;
            return (
              <Card key={marketer.id} className="p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-bold">{marketer.name}</p>
                      <span
                        className={cx(
                          'chip',
                          level.tier === 'gold'
                            ? 'chip-gold'
                            : level.tier === 'silver'
                              ? 'bg-[#f1f1f1] text-[#555] border-[#ddd]'
                              : 'bg-[#f6ece1] text-[#8b5a2b] border-[#e6d3bf]',
                        )}
                      >
                        {TIER_LABEL[level.tier]}
                      </span>
                    </div>
                    <p className="text-[0.68rem] text-muted mt-0.5" dir="ltr">
                      {marketer.phone}
                    </p>
                    <p className="text-[0.68rem] text-muted mt-1">
                      {marketer.kind === 'marketer' ? 'مسوقة' : 'مندوبة'} · مبيعات{' '}
                      {money(marketerSales(db, marketer.id), currency)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {session?.role === 'merchant' ? (
                      <>
                        <button
                          onClick={() => setEditing(marketer)}
                          className="grid size-8 place-items-center rounded-lg bg-cream-2 border border-sand"
                          aria-label="تعديل"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={async () => {
                            const ok = await confirm({
                              title: `حذف «${marketer.name}»`,
                              message:
                                'فواتيرها تبقى في السجل لكن بلا اسم مندوبة. هل تريد الحذف؟',
                            });
                            if (!ok) return;
                            deleteMarketer(marketer.id);
                            toast('حذفنا السجل');
                          }}
                          className="grid size-8 place-items-center rounded-lg bg-[#fbeae6] text-bad border border-bad/30"
                          aria-label="حذف"
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    ) : null}
                    <Link
                      to={`/marketers/${marketer.id}`}
                      className="grid place-items-center size-8 rounded-lg bg-cream-2 border border-sand"
                      aria-label="التفاصيل"
                    >
                      <ChevronLeft size={15} />
                    </Link>
                  </div>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-cream-2 overflow-hidden">
                  <div className="h-full bg-gold" style={{ width: `${progress}%` }} />
                </div>
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="text-muted">
                    مكافأة المستوى: {Math.round(TIER_BONUS[level.tier] * 100)}%
                  </span>
                  <span className={due > 0 ? 'font-bold text-gold-deep' : 'text-ok'}>
                    مستحق {money(due, currency)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Button variant="soft" className="w-full" onClick={printCommissions}>
        <Printer size={16} /> طباعة تقرير العمولات
      </Button>

      {session?.role === 'merchant' ? (
        <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'تعديل' : 'مسوقة / مندوبة جديدة'}>
          {editing ? (
            <>
              <Field label="الاسم">
                <Input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
              </Field>
              <Field label="رقم الهاتف">
                <Input
                  dir="ltr"
                  inputMode="tel"
                  value={editing.phone}
                  onChange={(event) => setEditing({ ...editing, phone: event.target.value })}
                />
              </Field>
              <Field label="النوع">
                <Select
                  value={editing.kind}
                  onChange={(event) => setEditing({ ...editing, kind: event.target.value as Marketer['kind'] })}
                >
                  <option value="marketer">مسوقة</option>
                  <option value="agent">مندوبة</option>
                </Select>
              </Field>
              <div className="flex gap-2">
                {editing.id ? (
                  <Button
                    variant="danger"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `حذف «${editing.name}»`,
                        message:
                          'فواتيرها تبقى في السجل لكن بلا اسم مندوبة. هل تريد الحذف؟',
                      });
                      if (!ok) return;
                      deleteMarketer(editing.id);
                      setEditing(null);
                      toast('حذفنا السجل');
                    }}
                  >
                    <Trash2 size={16} /> حذف
                  </Button>
                ) : null}
                <Button variant="gold" className="flex-1" onClick={save}>
                  حفظ
                </Button>
              </div>
            </>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
