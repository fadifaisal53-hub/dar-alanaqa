import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import type { ReturnDoc } from '@/lib/types';
import { money, formatDate } from '@/lib/format';
import { returnRoom, returnTotal, saleTotal } from '@/lib/calc';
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
  useConfirm,
  useToast,
} from '@/components/ui';

export default function ReturnsPage() {
  const { db, addReturn, updateReturn, deleteReturn } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get('new') === '1');
  const [editing, setEditing] = useState<ReturnDoc | null>(null);
  const [saleId, setSaleId] = useState('');
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const [refund, setRefund] = useState<'cash' | 'credit'>('credit');
  const [note, setNote] = useState('');
  const currency = db.settings.currency;

  const docs = useMemo(
    () => [...db.returns].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [db.returns],
  );
  const sale = db.sales.find((item) => item.id === saleId);

  /*
   * The edited document is left out on purpose: its pieces are already back in
   * the stock, so it must not be counted twice. What is left is the room this
   * document still has.
   */
  const room = (productId: string, soldQty: number) =>
    returnRoom(db, saleId, productId, soldQty, editing?.id);

  const close = () => {
    setOpen(false);
    setEditing(null);
    params.delete('new');
    setParams(params, { replace: true });
  };

  const startNew = () => {
    setEditing(null);
    setSaleId('');
    setQtys({});
    setRefund('credit');
    setNote('');
    setOpen(true);
  };

  const startEdit = (doc: ReturnDoc) => {
    setEditing(doc);
    setSaleId(doc.saleId ?? '');
    setQtys(Object.fromEntries(doc.items.map((item) => [item.productId, item.qty])));
    setRefund(doc.refund);
    setNote(doc.note ?? '');
    setOpen(true);
  };

  const pickSale = (id: string) => {
    setSaleId(id);
    const picked = db.sales.find((item) => item.id === id);
    setQtys(Object.fromEntries((picked?.items ?? []).map((item) => [item.productId, 0])));
  };

  const save = () => {
    if (!sale) return toast('اختر الفاتورة أولاً', 'bad');
    const items = sale.items
      .map((item) => ({
        productId: item.productId,
        qty: qtys[item.productId] ?? 0,
        price: item.price,
        commission: item.commission,
        cost: item.cost,
      }))
      .filter((item) => item.qty > 0);
    if (items.length === 0) return toast('حدّد كمية مرتجعة', 'bad');
    const input = {
      saleId: sale.id,
      customerId: sale.customerId,
      marketerId: sale.marketerId,
      items,
      refund,
      note,
    };
    try {
      if (editing) updateReturn(editing.id, input);
      else addReturn(input);
      setOpen(false);
      setEditing(null);
      params.delete('new');
      setParams(params, { replace: true });
      toast(editing ? 'تم تعديل المرتجع' : 'تم تسجيل المرتجع وإرجاع القطع للمخزون');
    } catch (error) {
      toast((error as Error).message, 'bad');
    }
  };

  const printReturn = (doc: ReturnDoc) => {
    const customer = db.customers.find((c) => c.id === doc.customerId);
    const rows = doc.items.map((item) => {
      const product = db.products.find((p) => p.id === item.productId);
      return [
        product?.name ?? 'قطعة',
        `${product?.size ?? ''} / ${product?.color ?? ''}`,
        String(item.qty),
        money(item.price, currency),
        money(item.qty * item.price, currency),
      ];
    });
    openPrint(
      `مرتجع ${doc.ref}`,
      db.settings.shopName,
      `<h2>سند مرتجع ${doc.ref}</h2>
       <p class="muted">العميلة: ${customer?.name ?? '—'} · التاريخ: ${doc.date} · ${doc.refund === 'cash' ? 'استرداد نقدي' : 'خصم من الرصيد'}</p>
       ${table(['القطعة', 'المقاس/اللون', 'الكمية', 'السعر', 'الإجمالي'], rows)}
       ${table(
         ['البيان', 'المبلغ'],
         [
           ['قيمة المرتجع', money(returnTotal(doc), currency)],
           ['عمولة مسوقة معكوسة', money(doc.items.reduce((n, i) => n + i.qty * i.commission, 0), currency)],
         ],
       )}`,
    );
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="المرتجعات"
        subtitle="القطع تعود للمخزون وتُعدَّل العمولة"
        action={
          <Button variant="gold" onClick={startNew}>
            <Plus size={16} /> مرتجع
          </Button>
        }
      />

      {docs.length === 0 ? (
        <Empty text="لا مرتجعات" />
      ) : (
        <div className="space-y-2.5">
          {docs.map((doc) => {
            const customer = db.customers.find((c) => c.id === doc.customerId);
            return (
              <Card key={doc.id} className="p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm">{customer?.name ?? 'عميلة'}</p>
                    <p className="text-[0.68rem] text-muted">
                      {doc.ref} · {formatDate(doc.date)}
                    </p>
                    <p className="text-[0.66rem] text-muted mt-0.5">
                      {doc.items.reduce((n, item) => n + item.qty, 0)} قطعة ·{' '}
                      {doc.refund === 'cash' ? 'نقدي' : 'خصم من الرصيد'}
                    </p>
                  </div>
                  <div className="shrink-0 text-left">
                    <p className="font-bold">{money(returnTotal(doc), currency)}</p>
                    <div className="mt-1 flex justify-end gap-1">
                      <button
                        onClick={() => printReturn(doc)}
                        className="grid size-8 place-items-center rounded-lg bg-cream-2 border border-sand"
                        aria-label="طباعة"
                      >
                        <Printer size={14} />
                      </button>
                      <button
                        onClick={() => startEdit(doc)}
                        className="grid size-8 place-items-center rounded-lg bg-cream-2 border border-sand"
                        aria-label="تعديل"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={async () => {
                          const ok = await confirm({
                            title: `حذف المرتجع ${doc.ref}`,
                            message:
                              'تنقص كمية المرتجع من المخزون ويعود رصيد العميلة كما كان. هل تريد المتابعة؟',
                          });
                          if (!ok) return;
                          deleteReturn(doc.id);
                          toast('حذفنا المرتجع وعدّلنا المخزون');
                        }}
                        className="grid size-8 place-items-center rounded-lg bg-[#fbeae6] text-bad border border-bad/30"
                        aria-label="حذف"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={close} title={editing ? `تعديل المرتجع ${editing.ref}` : 'مرتجع جديد'} wide footer={
        <Button variant="gold" size="lg" className="w-full" onClick={save}>
          <RotateCcw size={16} /> {editing ? 'حفظ التعديل' : 'حفظ المرتجع'}
        </Button>
      }>
        {editing ? (
          <Field label="الفاتورة الأصلية">
            <Input
              value={`${db.sales.find((item) => item.id === saleId)?.invoiceNo ?? '—'} — ${
                db.customers.find((c) => c.id === sale?.customerId)?.name ?? 'عميلة'
              }`}
              readOnly
            />
          </Field>
        ) : (
          <Field label="الفاتورة الأصلية">
            <Select value={saleId} onChange={(event) => pickSale(event.target.value)}>
              <option value="">اختر فاتورة</option>
              {db.sales.map((item) => {
                const customer = db.customers.find((c) => c.id === item.customerId);
                return (
                  <option key={item.id} value={item.id}>
                    {item.invoiceNo} — {customer?.name} — {money(saleTotal(item), currency)}
                  </option>
                );
              })}
            </Select>
          </Field>
        )}

        {sale ? (
          <>
            <div className="space-y-2">
              {sale.items.map((item) => {
                const product = db.products.find((p) => p.id === item.productId);
                const max = room(item.productId, item.qty);
                return (
                  <div
                    key={item.productId}
                    className="flex items-center gap-2 rounded-2xl border border-sand bg-white/60 p-2.5"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{product?.name}</p>
                      <p className="text-[0.66rem] text-muted">
                        مباع {item.qty} · متاح للإرجاع {Math.max(0, max)}
                      </p>
                    </div>
                    <Input
                      className="!w-24 !py-2 text-center"
                      type="number"
                      min={0}
                      max={Math.max(0, max)}
                      value={qtys[item.productId] ?? 0}
                      onChange={(event) =>
                        setQtys((prev) => ({
                          ...prev,
                          [item.productId]: Math.min(
                            Math.max(0, Number(event.target.value)),
                            Math.max(0, max),
                          ),
                        }))
                      }
                    />
                  </div>
                );
              })}
            </div>

            <Field label="طريقة التسوية">
              <div className="flex gap-2">
                {(
                  [
                    ['credit', 'خصم من رصيد العميلة'],
                    ['cash', 'استرداد نقدي'],
                  ] as ['cash' | 'credit', string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setRefund(key)}
                    className={`btn flex-1 ${refund === key ? 'btn-primary' : 'btn-ghost bg-white'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="ملاحظة">
              <Input value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
            <p className="text-xs text-muted">
              قيمة المرتجع:{' '}
              <strong>
                {money(
                  sale.items.reduce(
                    (sum, item) => sum + (qtys[item.productId] ?? 0) * item.price,
                    0,
                  ),
                  currency,
                )}
              </strong>
            </p>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
