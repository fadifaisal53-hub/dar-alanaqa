import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Printer, Trash2, Truck } from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Product, Purchase } from '@/lib/types';
import { NewItemForm, type NewItemDraft } from '@/components/NewItemForm';
import { Picker } from '@/components/Picker';
import { money, formatDate } from '@/lib/format';
import { purchaseTotal, supplierBalance } from '@/lib/calc';
import { openPrint, table } from '@/lib/print';
import {
  Button,
  Card,
  Empty,
  Field,
  Input,
  Modal,
  NumberInput,
  SectionTitle,
  useConfirm,
  useToast,
} from '@/components/ui';

type Line = { productId: string; qty: number; cost: number; sell: number };

export default function PurchasesPage() {
  const { db, addPurchase, updatePurchase, deletePurchase, saveSupplier } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [addingItem, setAddingItem] = useState(false);
  /* New pieces stay here until the invoice is saved. */
  const [pending, setPending] = useState<Product[]>([]);
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get('new') === '1');
  const [supplierId, setSupplierId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [paid, setPaid] = useState(0);
  const [invoice, setInvoice] = useState<Purchase | null>(null);
  const [editing, setEditing] = useState<Purchase | null>(null);
  /* No piece is picked for the user: the shop owner chooses it. */
  const [lines, setLines] = useState<Line[]>(() =>
    params.get('new') === '1' ? [{ productId: '', qty: 1, cost: 0, sell: 0 }] : [],
  );
  const currency = db.settings.currency;
  const products = [...db.products, ...pending];

  const total = lines.reduce((sum, line) => sum + line.qty * line.cost, 0);
  const purchases = useMemo(
    () => [...db.purchases].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [db.purchases],
  );

  const startNew = () => {
    setEditing(null);
    setSupplierId('');
    setLines([{ productId: '', qty: 1, cost: 0, sell: 0 }]);
    setPaid(0);
    setDate(new Date().toISOString().slice(0, 10));
    setOpen(true);
  };

  const startEdit = (purchase: Purchase) => {
    setEditing(purchase);
    setSupplierId(purchase.supplierId);
    setDate(purchase.date);
    setPaid(purchase.paid);
    setLines(
      purchase.items.map((item) => ({
        productId: item.productId,
        qty: item.qty,
        cost: item.cost,
        sell: db.products.find((p) => p.id === item.productId)?.price ?? 0,
      })),
    );
    setPending([]);
    setAddingItem(false);
    setOpen(true);
  };

  const close = () => {
    setEditing(null);
    setPending([]);
    setAddingItem(false);
    setOpen(false);
    params.delete('new');
    setParams(params, { replace: true });
  };

  const addNewItems = (drafts: NewItemDraft[]) => {
    const made = drafts.map((draft) => ({
      product: {
        id: uid(),
        name: draft.name,
        categoryId: draft.categoryId,
        size: draft.size,
        color: draft.color,
        stock: 0,
        price: draft.sellPrice,
        cost: draft.price,
        commission: 0,
      },
      line: { qty: draft.qty, cost: draft.price, sell: draft.sellPrice },
    }));
    setPending((prev) => [...prev, ...made.map((item) => item.product)]);
    setLines((prev) => [
      ...prev,
      ...made.map((item) => ({ productId: item.product.id, ...item.line })),
    ]);
    setAddingItem(false);
    toast('أضفنا القطع للفاتورة. تدخل المخزون عند الحفظ');
  };

  const save = () => {
    try {
      const input = {
        supplierId,
        items: lines
          .filter((line) => line.qty > 0 && line.productId)
          .map((line) => ({ productId: line.productId, qty: line.qty, cost: line.cost })),
        paid,
        date,
      };
      const sellPrices = lines
        .filter((line) => line.productId && line.sell > 0)
        .map((line) => ({ productId: line.productId, price: line.sell }));
      if (editing) updatePurchase(editing.id, input, sellPrices);
      else addPurchase(input, pending, sellPrices);
      setPending([]);
      setEditing(null);
      setOpen(false);
      params.delete('new');
      setParams(params, { replace: true });
      toast(editing ? 'تم تعديل فاتورة الشراء' : 'تم تسجيل الشراء وزيادة المخزون');
    } catch (error) {
      toast((error as Error).message, 'bad');
    }
  };

  const printPurchase = (purchase: Purchase) => {
    const supplier = db.suppliers.find((s) => s.id === purchase.supplierId);
    const rows = purchase.items.map((item) => {
      const product = db.products.find((p) => p.id === item.productId);
      return [
        product?.name ?? 'قطعة',
        `${product?.size ?? ''} / ${product?.color ?? ''}`,
        String(item.qty),
        money(item.cost, currency),
        money(item.qty * item.cost, currency),
      ];
    });
    const rest = purchaseTotal(purchase) - purchase.paid;
    openPrint(
      `فاتورة شراء ${purchase.ref}`,
      db.settings.shopName,
      `<h2>فاتورة شراء ${purchase.ref}</h2>
       <p class="muted">المورد: ${supplier?.name ?? '—'} · التاريخ: ${purchase.date}</p>
       ${table(['القطعة', 'المقاس/اللون', 'الكمية', 'سعر الشراء', 'الإجمالي'], rows)}
       ${table(
         ['البيان', 'المبلغ'],
         [
           ['إجمالي الفاتورة', money(purchaseTotal(purchase), currency)],
           ['المدفوع', money(purchase.paid, currency)],
           ['المتبقي للمورد', money(rest, currency)],
         ],
       )}`,
    );
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="المشتريات"
        subtitle={`${purchases.length} فاتورة شراء`}
        action={
          <Button variant="gold" onClick={startNew}>
            <Plus size={16} /> شراء
          </Button>
        }
      />

      <Card className="bg-ink text-cream">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gold-soft">إجمالي المتبقي للموردين</p>
            <p className="font-display text-3xl mt-1">
              {money(
                db.suppliers.reduce((sum, s) => sum + Math.max(0, supplierBalance(db, s.id)), 0),
                currency,
              )}
            </p>
          </div>
          <Truck className="text-gold" size={30} />
        </div>
      </Card>

      {purchases.length === 0 ? (
        <Empty text="لا فواتير شراء بعد. اضغط «شراء» أعلى الصفحة لتسجيل أول فاتورة." />
      ) : (
        <div className="space-y-2.5">
          {purchases.map((purchase) => {
            const supplier = db.suppliers.find((s) => s.id === purchase.supplierId);
            const rest = purchaseTotal(purchase) - purchase.paid;
            return (
              <Card key={purchase.id} className="p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-base font-bold">{supplier?.name ?? 'مورد محذوف'}</p>
                    <p className="text-[0.78rem] text-muted">
                      فاتورة {purchase.ref} · {formatDate(purchase.date)} · {purchase.items.length} قطعة
                    </p>
                  </div>
                  <div className="shrink-0 text-left">
                    <p className="text-base font-bold">
                      {money(purchaseTotal(purchase), currency)}
                    </p>
                    {rest > 0 ? (
                      <p className="text-[0.78rem] text-bad">متبقي {money(rest, currency)}</p>
                    ) : (
                      <p className="text-[0.78rem] text-ok">مدفوعة</p>
                    )}
                  </div>
                </div>

                <div className="mt-2 space-y-1.5 border-t border-sand/70 pt-2">
                  {purchase.items.map((item) => {
                    const product = db.products.find((p) => p.id === item.productId);
                    return (
                      <div key={item.productId}>
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 break-words text-[0.85rem]">
                            {product?.name ?? 'قطعة محذوفة'}
                          </span>
                          <b className="shrink-0 text-[0.85rem]">
                            {money(item.qty * item.cost, currency)}
                          </b>
                        </div>
                        <p className="text-[0.75rem] text-muted">
                          الكمية {item.qty} · سعر القطعة {money(item.cost, currency)}
                          {[product?.size, product?.color].filter(Boolean).length
                            ? ` · ${[product?.size, product?.color].filter(Boolean).join(' / ')}`
                            : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[0.78rem] text-muted">
                  المدفوع: {money(purchase.paid, currency)} ·{' '}
                  {rest > 0 ? (
                    <span>
                      المتبقي: <b className="text-bad">{money(rest, currency)}</b>
                    </span>
                  ) : (
                    <b className="text-ok">مدفوعة بالكامل</b>
                  )}
                </p>

                <div className="mt-2 flex gap-1.5">
                  <Button
                    variant="soft"
                    className="flex-1 !py-2 text-xs"
                    onClick={() => setInvoice(purchase)}
                  >
                    عرض الفاتورة
                  </Button>
                  <button
                    onClick={() => startEdit(purchase)}
                    className="grid place-items-center size-9 rounded-xl bg-cream-2 border border-sand"
                    aria-label="تعديل"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    onClick={() => printPurchase(purchase)}
                    className="grid place-items-center size-9 rounded-xl bg-cream-2 border border-sand"
                    aria-label="طباعة"
                  >
                    <Printer size={17} />
                  </button>
                  <button
                    onClick={async () => {
                      const ok = await confirm({
                        title: `حذف فاتورة الشراء ${purchase.ref}`,
                        message:
                          'تنقص كميات الفاتورة من المخزون ويُزال الدين عنها. هل تريد الحذف؟',
                      });
                      if (!ok) return;
                      deletePurchase(purchase.id);
                      toast('حذفنا فاتورة الشراء وعدّلنا المخزون');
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
        onClose={close}
        title={editing ? `تعديل فاتورة ${editing.ref}` : 'فاتورة شراء جديدة'}
        wide
        footer={
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <p className="text-[0.68rem] text-muted">الإجمالي</p>
              <p className="font-bold">{money(total, currency)}</p>
            </div>
            <Button variant="gold" size="lg" onClick={save}>
              {editing ? 'حفظ التعديل' : 'حفظ واستلام'}
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Picker
            label="المورد"
              value={supplierId}
              onChange={setSupplierId}
              placeholder="اختر مورداً"
              searchPlaceholder="ابحث باسم المورد"
              emptyText="لا موردين بهذا الاسم"
              items={db.suppliers.map((supplier) => ({
                id: supplier.id,
                name: supplier.name,
                meta: supplier.phone,
              }))}
              quickAdd={{
                label: 'مورد جديد',
                onAdd: (name, phone) => {
                  const id = uid();
                  saveSupplier({ id, name, phone });
                  return id;
                },
              }}
          />
          <Field label="التاريخ">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setLines((prev) => [...prev, { productId: '', qty: 1, cost: 0, sell: 0 }]);
                toast('أضفنا سطر قطعة جديد. اختر القطعة ثم اكتب الكمية.');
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

          {addingItem ? (
            <NewItemForm
              currency={currency}
              mode="purchase"
              categories={db.categories}
              qtyLabel="الكمية المستلمة"
              priceLabel="سعر الشراء"
              onAdd={addNewItems}
              onCancel={() => setAddingItem(false)}
            />
          ) : null}
          {lines.map((line, index) => (
            <div key={index} className="rounded-2xl border border-sand bg-white/60 p-2.5 space-y-2">
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <Picker
                    label="القطعة"
                  placeholder="اختر القطعة"
                  value={line.productId}
                  onChange={(id) =>
                    setLines((prev) =>
                      prev.map((item, i) =>
                        i === index
                          ? {
                              ...item,
                              productId: id,
                              cost: products.find((p) => p.id === id)?.cost ?? item.cost,
                              sell: products.find((p) => p.id === id)?.price ?? item.sell,
                            }
                          : item,
                      ),
                    )
                  }
                  searchPlaceholder="ابحث بالاسم أو المقاس"
                  items={products.map((product) => ({
                    id: product.id,
                    name: product.name,
                    meta: `${[product.size, product.color].filter(Boolean).join(' / ') || 'بلا مقاس'} · شراء ${money(product.cost, currency)} · بالمخزون ${product.stock}`,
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
                <Field label="الكمية المستلمة">
                  <NumberInput
                    className="!py-2"
                    min={1}
                    value={line.qty}
                    onValueChange={(qty) =>
                      setLines((prev) =>
                        prev.map((item, i) => (i === index ? { ...item, qty } : item)),
                      )
                    }
                  />
                </Field>
                <Field label="سعر الشراء للقطعة">
                  <NumberInput
                    className="!py-2"
                    value={line.cost}
                    onValueChange={(cost) =>
                      setLines((prev) =>
                        prev.map((item, i) => (i === index ? { ...item, cost } : item)),
                      )
                    }
                  />
                </Field>
                <Field label="سعر البيع للقطعة">
                  <NumberInput
                    className="!py-2"
                    value={line.sell}
                    onValueChange={(sell) =>
                      setLines((prev) =>
                        prev.map((item, i) => (i === index ? { ...item, sell } : item)),
                      )
                    }
                  />
                </Field>
              </div>
              <p className="text-[0.78rem] text-muted">
                الكمية {line.qty} · سعر القطعة {money(line.cost, currency)} · الإجمالي{' '}
                <b className="text-ink">{money(line.qty * line.cost, currency)}</b>
              </p>
            </div>
          ))}
        </div>

        <Field label="المدفوع للمورد الآن" hint="الباقي يُسجَّل ديناً عليك">
          <NumberInput value={paid} onValueChange={setPaid} placeholder="0" />
        </Field>
      </Modal>

      <Modal open={!!invoice} onClose={() => setInvoice(null)} title="فاتورة الشراء">
        {invoice ? <PurchaseBody purchase={invoice} onPrint={() => printPurchase(invoice)} /> : null}
      </Modal>
    </div>
  );
}

function PurchaseBody({ purchase, onPrint }: { purchase: Purchase; onPrint: () => void }) {
  const { db } = useStore();
  const currency = db.settings.currency;
  const supplier = db.suppliers.find((s) => s.id === purchase.supplierId);
  const rest = Math.max(0, purchaseTotal(purchase) - purchase.paid);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-ink p-4 text-cream">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-gold-soft">{purchase.ref}</span>
          <span className="text-xs text-cream/70">{formatDate(purchase.date)}</span>
        </div>
        <p className="mt-1 break-words font-display text-2xl">{supplier?.name ?? 'مورد'}</p>
        <div className="mt-3 flex items-end justify-between gap-2">
          <span className="text-xs text-cream/70">الإجمالي</span>
          <span className="font-display text-3xl text-gold">
            {money(purchaseTotal(purchase), currency)}
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {purchase.items.map((item) => {
          const product = db.products.find((p) => p.id === item.productId);
          return (
            <div key={item.productId} className="rounded-xl border border-sand/70 bg-white/60 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words text-base font-semibold">
                    {product?.name ?? 'قطعة محذوفة'}
                  </p>
                  <p className="text-[0.78rem] text-muted">
                    {[product?.size, product?.color].filter(Boolean).join(' · ') || 'بلا مقاس أو لون'}
                  </p>
                </div>
                <p className="shrink-0 text-base font-bold">
                  {money(item.qty * item.cost, currency)}
                </p>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.8rem] text-muted">
                <span>الكمية: {item.qty}</span>
                <span>سعر القطعة: {money(item.cost, currency)}</span>
                <span>الإجمالي: {money(item.qty * item.cost, currency)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-1 text-sm">
        <div className="flex justify-between">
          <span>المدفوع</span>
          <span>{money(purchase.paid, currency)}</span>
        </div>
        <div className="flex justify-between font-bold">
          <span>المتبقي</span>
          <span>{money(rest, currency)}</span>
        </div>
      </div>

      <Button variant="gold" className="w-full" onClick={onPrint}>
        <Printer size={16} /> طباعة / حفظ PDF
      </Button>
    </div>
  );
}
