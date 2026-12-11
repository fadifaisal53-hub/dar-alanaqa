import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MessageCircle, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Product, Sale } from '@/lib/types';
import { NewItemForm, type NewItemDraft } from '@/components/NewItemForm';
import { Picker } from '@/components/Picker';
import { money, formatDate } from '@/lib/format';
import { daysAgo, saleAfterReturn, saleTotal, today } from '@/lib/calc';
import { openPrint, table } from '@/lib/print';
import { saleWhatsAppText, whatsAppLink } from '@/lib/whatsapp';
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

type Line = { productId: string; qty: number; price: number; commission: number };
type Filter = 'today' | 'week' | 'all';

export default function SalesPage() {
  const { db, session, addSale, updateSale, deleteSale, saveCustomer } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [addingItem, setAddingItem] = useState(false);
  /* New pieces stay here until the invoice is saved. */
  const [pending, setPending] = useState<Product[]>([]);
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState(params.get('new') === '1');
  const [editing, setEditing] = useState<Sale | null>(null);
  const [invoice, setInvoice] = useState<Sale | null>(null);
  const [customerId, setCustomerId] = useState(() =>
    params.get('new') === '1' ? (db.customers[0]?.id ?? '') : '',
  );
  const [marketerId, setMarketerId] = useState(
    session?.role === 'merchant' ? '' : (session?.marketerId ?? ''),
  );
  const [lines, setLines] = useState<Line[]>(() =>
    params.get('new') === '1' && db.products[0]
      ? [
          {
            productId: db.products[0].id,
            qty: 1,
            price: db.products[0].price,
            commission: db.products[0].commission,
          },
        ]
      : [],
  );
  const [discount, setDiscount] = useState(0);
  const [paid, setPaid] = useState(0);
  const [note, setNote] = useState('');
  const currency = db.settings.currency;
  const products = [...db.products, ...pending];

  const sales = useMemo(() => {
    const from = filter === 'today' ? today() : filter === 'week' ? daysAgo(7) : '';
    return db.sales
      .filter((sale) => session?.role === 'merchant' || sale.marketerId === session?.marketerId)
      .filter((sale) => !from || sale.date >= from)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [db.sales, filter, session]);

  const subtotal = lines.reduce((sum, line) => sum + line.qty * line.price, 0);
  const total = Math.max(0, subtotal - discount);

  const openNew = () => {
    setEditing(null);
    setCustomerId(db.customers[0]?.id ?? '');
    setMarketerId(session?.role === 'merchant' ? (db.marketers[0]?.id ?? '') : (session?.marketerId ?? ''));
    setLines(
      db.products[0]
        ? [{ productId: db.products[0].id, qty: 1, price: db.products[0].price, commission: db.products[0].commission }]
        : [],
    );
    setDiscount(0);
    setPaid(0);
    setNote('');
    setOpen(true);
  };

  const startNew = () => {
    openNew();
    params.set('new', '1');
    setParams(params, { replace: true });
  };

  const startEdit = (sale: Sale) => {
    setEditing(sale);
    setCustomerId(sale.customerId);
    setMarketerId(sale.marketerId);
    setLines(
      sale.items.map((item) => ({
        productId: item.productId,
        qty: item.qty,
        price: item.price,
        commission: item.commission,
      })),
    );
    setDiscount(sale.discount);
    setPaid(sale.paid);
    setNote(sale.note ?? '');
    setPending([]);
    setAddingItem(false);
    setOpen(true);
  };

  const closeNew = () => {
    setEditing(null);
    setPending([]);
    setAddingItem(false);
    setOpen(false);
    params.delete('new');
    setParams(params, { replace: true });
  };

  const setLine = (index: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));

  const pickProduct = (index: number, productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    setLine(index, {
      productId,
      price: product.price,
      commission: product.commission,
      qty: 1,
    });
  };

  const addNewItems = (drafts: NewItemDraft[]) => {
    const made = drafts.map((draft) => ({
      product: {
        id: uid(),
        name: draft.name,
        categoryId: draft.categoryId,
        size: draft.size,
        color: draft.color,
        stock: draft.qty,
        price: draft.price,
        cost: draft.cost,
        commission: 0,
      },
      line: { qty: 1, price: draft.price, commission: 0 },
    }));
    setPending((prev) => [...prev, ...made.map((item) => item.product)]);
    setLines((prev) => [
      ...prev,
      ...made.map((item) => ({ productId: item.product.id, ...item.line })),
    ]);
    setAddingItem(false);
    toast('أضفنا القطع للفاتورة. تُسجّل في المخزون عند حفظ البيع');
  };

  const save = () => {
    try {
      const input = {
        customerId,
        marketerId,
        items: lines.filter((line) => line.productId && line.qty > 0),
        discount,
        paid: paid || 0,
        note,
      };
      const sale = editing ? updateSale(editing.id, input) : addSale(input, pending);
      setPending([]);
      setEditing(null);
      setOpen(false);
      params.delete('new');
      setParams(params, { replace: true });
      setInvoice(sale);
      toast(editing ? 'تم تعديل الفاتورة' : 'تم تسجيل البيع وتحديث المخزون');
    } catch (error) {
      toast((error as Error).message, 'bad');
    }
  };

  const printSale = (sale: Sale) => {
    const customer = db.customers.find((c) => c.id === sale.customerId);
    const rows = sale.items.map((item) => {
      const product = db.products.find((p) => p.id === item.productId);
      return [
        product?.name ?? 'قطعة',
        `${product?.size ?? ''} / ${product?.color ?? ''}`,
        String(item.qty),
        money(item.price, currency),
        money(item.qty * item.price, currency),
      ];
    });
    const body = `
      <h2>فاتورة بيع ${sale.invoiceNo}</h2>
      <p class="muted">التاريخ: ${sale.date} · العميلة: ${customer?.name ?? '—'}</p>
      ${table(['القطعة', 'المقاس/اللون', 'الكمية', 'السعر', 'الإجمالي'], rows)}
      ${table(
        ['البيان', 'المبلغ'],
        [
          ['الإجمالي قبل الخصم', money(subtotal, currency)],
          ['الخصم', money(sale.discount, currency)],
          ['الإجمالي', money(saleTotal(sale), currency)],
          ['المدفوع', money(sale.paid, currency)],
          ['المتبقي', money(Math.max(0, saleAfterReturn(db, sale) - sale.paid), currency)],
        ],
      )}`;
    openPrint(`فاتورة ${sale.invoiceNo}`, db.settings.shopName, body);
  };

  const sendWhatsApp = (sale: Sale) => {
    const customer = db.customers.find((c) => c.id === sale.customerId);
    if (!customer?.phone) return toast('أضف رقم هاتف العميلة أولاً', 'bad');
    window.open(
      whatsAppLink(customer.phone, saleWhatsAppText(db, sale), db.settings.countryCode),
      '_blank',
    );
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="المبيعات"
        subtitle={`${sales.length} فاتورة`}
        action={
          <Button variant="gold" onClick={startNew}>
            <Plus size={16} /> بيع جديد
          </Button>
        }
      />

      <div className="flex gap-2">
        {(
          [
            ['today', 'اليوم'],
            ['week', 'الأسبوع'],
            ['all', 'الكل'],
          ] as [Filter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={cx('btn flex-1', filter === key ? 'btn-primary' : 'btn-ghost bg-white')}
          >
            {label}
          </button>
        ))}
      </div>

      {sales.length === 0 ? (
        <Empty text="لا مبيعات في هذه الفترة" />
      ) : (
        <div className="space-y-2.5">
          {sales.map((sale) => {
            const customer = db.customers.find((c) => c.id === sale.customerId);
            const marketer = db.marketers.find((m) => m.id === sale.marketerId);
            const due = Math.max(0, saleAfterReturn(db, sale) - sale.paid);
            return (
              <Card key={sale.id} className="p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm">{customer?.name ?? 'عميلة'}</p>
                    <p className="text-[0.68rem] text-muted">
                      {sale.invoiceNo} · {formatDate(sale.date)} · {marketer?.name ?? '—'}
                    </p>
                    <p className="text-[0.68rem] text-muted mt-0.5 truncate">
                      {sale.items.length} قطعة ·{' '}
                      {sale.items
                        .map((item) => db.products.find((p) => p.id === item.productId)?.name)
                        .filter(Boolean)
                        .join('، ')}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <p className="font-bold">{money(saleTotal(sale), currency)}</p>
                    <span className={cx('chip mt-1', due > 0 ? 'chip-bad' : 'chip-ok')}>
                      {due > 0 ? `متبقي ${money(due, currency)}` : 'مدفوعة'}
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 flex gap-1.5">
                  <Button variant="soft" className="flex-1 !py-2 text-xs" onClick={() => setInvoice(sale)}>
                    عرض الفاتورة
                  </Button>
                  <button
                    onClick={() => sendWhatsApp(sale)}
                    className="grid place-items-center size-9 rounded-xl bg-[#e7f6ec] text-ok border border-[#c6e3d5]"
                    aria-label="واتساب"
                  >
                    <MessageCircle size={17} />
                  </button>
                  <button
                    onClick={() => startEdit(sale)}
                    className="grid place-items-center size-9 rounded-xl bg-cream-2 border border-sand"
                    aria-label="تعديل"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    onClick={() => printSale(sale)}
                    className="grid place-items-center size-9 rounded-xl bg-cream-2 border border-sand"
                    aria-label="طباعة"
                  >
                    <Printer size={17} />
                  </button>
                  <button
                    onClick={async () => {
                      if (db.returns.some((doc) => doc.saleId === sale.id)) {
                        toast('هذه الفاتورة لها مرتجع. احذفي المرتجع أولاً', 'bad');
                        return;
                      }
                      const ok = await confirm({
                        title: `حذف الفاتورة ${sale.invoiceNo}`,
                        message:
                          'ترجع قطع الفاتورة إلى المخزون ويُزال الدين عنها. هل تريد الحذف؟',
                      });
                      if (!ok) return;
                      deleteSale(sale.id);
                      toast('حذفنا الفاتورة وأعدنا القطع إلى المخزون');
                    }}
                    className="grid place-items-center size-9 rounded-xl bg-[#fbeae6] text-bad border border-bad/30"
                    aria-label="حذف"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={open}
        onClose={closeNew}
        title={editing ? `تعديل الفاتورة ${editing.invoiceNo}` : 'بيع جديد'}
        wide
        footer={
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <p className="text-[0.68rem] text-muted">الإجمالي</p>
              <p className="font-bold">{money(total, currency)}</p>
            </div>
            <Button variant="gold" size="lg" onClick={save}>
              {editing ? 'حفظ التعديل' : 'تسجيل البيع'}
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Picker
            label="العميلة"
              value={customerId}
              onChange={setCustomerId}
              placeholder="اختر عميلة"
              searchPlaceholder="ابحث بالاسم أو الهاتف"
              emptyText="لا عميلات بهذا الاسم"
              items={db.customers.map((customer) => ({
                id: customer.id,
                name: customer.name,
                meta: customer.phone,
              }))}
              quickAdd={{
                label: 'عميلة جديدة',
                onAdd: (name, phone) => {
                  const id = uid();
                  saveCustomer({ id, name, phone });
                  return id;
                },
              }}
          />
          <Field label="المسوقة / المندوبة">
            <Select
              value={marketerId}
              onChange={(event) => setMarketerId(event.target.value)}
              disabled={session?.role !== 'merchant'}
            >
              <option value="">اختر</option>
              {db.marketers.map((marketer) => (
                <option key={marketer.id} value={marketer.id}>
                  {marketer.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">القطع</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  const first = db.products[0];
                  if (first)
                    setLines((prev) => [
                      ...prev,
                      { productId: first.id, qty: 1, price: first.price, commission: first.commission },
                    ]);
                }}
                className="text-xs font-bold text-gold-deep flex items-center gap-1"
              >
                <Plus size={14} /> إضافة قطعة
              </button>
              <button
                onClick={() => setAddingItem(true)}
                className="text-xs font-bold text-gold-deep flex items-center gap-1"
              >
                <Plus size={14} /> صنف جديد
              </button>
            </div>
          </div>

          {addingItem ? (
            <NewItemForm
              currency={currency}
              mode="sale"
              categories={db.categories}
              qtyLabel="الكمية في المخزون"
              priceLabel="سعر البيع"
              onAdd={addNewItems}
              onCancel={() => setAddingItem(false)}
            />
          ) : null}

          {lines.map((line, index) => {
            const product = products.find((p) => p.id === line.productId);
            return (
              <div key={index} className="rounded-2xl border border-sand bg-white/60 p-2.5 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <Picker
                      label="القطعة"
                      value={line.productId}
                      onChange={(id) => pickProduct(index, id)}
                      searchPlaceholder="ابحث بالاسم أو المقاس"
                      items={products.map((item) => ({
                        id: item.id,
                        name: item.name,
                        meta: `${item.size} / ${item.color} · متبقي ${item.stock}`,
                      }))}
                      footerAction={{ label: 'صنف جديد', onClick: () => setAddingItem(true) }}
                    />
                  </div>
                  <button
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                    className="text-muted hover:text-bad"
                    aria-label="حذف"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="الكمية">
                    <Input
                      className="!py-2"
                      type="number"
                      min={1}
                      max={product?.stock ?? 1}
                      value={line.qty}
                      onChange={(event) => setLine(index, { qty: Number(event.target.value) })}
                    />
                  </Field>
                  <Field label="السعر">
                    <Input
                      className="!py-2"
                      type="number"
                      value={line.price}
                      onChange={(event) => setLine(index, { price: Number(event.target.value) })}
                    />
                  </Field>
                  <Field label="العمولة">
                    <Input
                      className="!py-2"
                      type="number"
                      value={line.commission}
                      onChange={(event) => setLine(index, { commission: Number(event.target.value) })}
                    />
                  </Field>
                </div>
                <p className="text-[0.65rem] text-muted text-left">
                  {money(line.qty * line.price, currency)}
                </p>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={`الخصم (${currency})`}>
            <Input
              type="number"
              value={discount || ''}
              onChange={(event) => setDiscount(Number(event.target.value))}
            />
          </Field>
          <Field label="المدفوع الآن" hint="اتركه صفراً للبيع الآجل">
            <Input
              type="number"
              value={paid || ''}
              placeholder="0"
              onChange={(event) => setPaid(Number(event.target.value))}
            />
          </Field>
        </div>
        <button onClick={() => setPaid(total)} className="text-xs font-bold text-gold-deep">
          دفع المبلغ كاملاً ({money(total, currency)})
        </button>
        <Field label="ملاحظة">
          <Input value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </Modal>

      <Modal open={!!invoice} onClose={() => setInvoice(null)} title="الفاتورة">
        {invoice ? <InvoiceBody sale={invoice} onWhatsApp={sendWhatsApp} onPrint={printSale} /> : null}
      </Modal>
    </div>
  );
}

function InvoiceBody({
  sale,
  onWhatsApp,
  onPrint,
}: {
  sale: Sale;
  onWhatsApp: (sale: Sale) => void;
  onPrint: (sale: Sale) => void;
}) {
  const { db } = useStore();
  const currency = db.settings.currency;
  const customer = db.customers.find((c) => c.id === sale.customerId);
  const marketer = db.marketers.find((m) => m.id === sale.marketerId);
  const due = Math.max(0, saleAfterReturn(db, sale) - sale.paid);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-ink text-cream p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-gold-soft">{sale.invoiceNo}</span>
          <span className="text-xs text-cream/70">{formatDate(sale.date)}</span>
        </div>
        <p className="font-display text-2xl mt-1">{customer?.name}</p>
        <p className="text-[0.7rem] text-cream/70">المسوقة: {marketer?.name}</p>
        <div className="mt-3 flex items-end justify-between">
          <span className="text-xs text-cream/70">المبلغ</span>
          <span className="font-display text-3xl text-gold">{money(saleTotal(sale), currency)}</span>
        </div>
      </div>

      <div className="space-y-2">
        {sale.items.map((item) => {
          const product = db.products.find((p) => p.id === item.productId);
          return (
            <div key={item.productId} className="rounded-xl border border-sand/70 bg-white/60 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{product?.name ?? 'قطعة'}</p>
                  <p className="text-[0.64rem] text-muted">
                    {product?.size} · {product?.color}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-bold">
                  {money(item.qty * item.price, currency)}
                </p>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.66rem] text-muted">
                <span>الكمية: {item.qty}</span>
                <span>السعر: {money(item.price, currency)}</span>
                <span>الإجمالي: {money(item.qty * item.price, currency)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="text-sm space-y-1">
        <Row label="الخصم" value={money(sale.discount, currency)} />
        <Row label="المدفوع" value={money(sale.paid, currency)} />
        <Row label="المتبقي" value={money(due, currency)} strong />
        <Row label="عمولة المسوقة" value={money(sale.commissionTotal, currency)} muted />
      </div>

      <div className="flex gap-2">
        <Button variant="gold" className="flex-1" onClick={() => onWhatsApp(sale)}>
          <MessageCircle size={16} /> إرسال واتساب
        </Button>
        <Button variant="soft" className="flex-1" onClick={() => onPrint(sale)}>
          <Printer size={16} /> طباعة / PDF
        </Button>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  muted,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div className={cx('flex justify-between', muted && 'text-muted text-xs', strong && 'font-bold')}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
