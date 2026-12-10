import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Printer, Trash2, Truck } from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Product, Purchase } from '@/lib/types';
import { NewItemForm, type NewItemDraft } from '@/components/NewItemForm';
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
  SectionTitle,
  Select,
  useToast,
} from '@/components/ui';

type Line = { productId: string; qty: number; cost: number };

export default function PurchasesPage() {
  const { db, addPurchase, saveSupplier } = useStore();
  const toast = useToast();
  const [addingItem, setAddingItem] = useState(false);
  /* New pieces stay here until the invoice is saved. */
  const [pending, setPending] = useState<Product[]>([]);
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get('new') === '1');
  const [supplierId, setSupplierId] = useState(db.suppliers[0]?.id ?? '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [paid, setPaid] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [newSupplier, setNewSupplier] = useState('');
  const currency = db.settings.currency;
  const products = [...db.products, ...pending];

  const total = lines.reduce((sum, line) => sum + line.qty * line.cost, 0);
  const purchases = useMemo(
    () => [...db.purchases].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [db.purchases],
  );

  const startNew = () => {
    setSupplierId(db.suppliers[0]?.id ?? '');
    setLines(
      db.products[0]
        ? [{ productId: db.products[0].id, qty: 1, cost: db.products[0].cost }]
        : [],
    );
    setPaid(0);
    setDate(new Date().toISOString().slice(0, 10));
    setOpen(true);
  };

  const close = () => {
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
        size: draft.size,
        color: draft.color,
        stock: 0,
        price: draft.sellPrice,
        cost: draft.price,
        commission: 0,
      },
      line: { qty: draft.qty, cost: draft.price },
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
      addPurchase(
        { supplierId, items: lines.filter((line) => line.qty > 0), paid, date },
        pending,
      );
      setPending([]);
      setOpen(false);
      params.delete('new');
      setParams(params, { replace: true });
      toast('تم تسجيل الشراء وزيادة المخزون');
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
        <Empty text="لا فواتير شراء بعد" />
      ) : (
        <div className="space-y-2.5">
          {purchases.map((purchase) => {
            const supplier = db.suppliers.find((s) => s.id === purchase.supplierId);
            const rest = purchaseTotal(purchase) - purchase.paid;
            return (
              <Card key={purchase.id} className="p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{supplier?.name ?? 'مورد'}</p>
                    <p className="text-[0.68rem] text-muted">
                      {purchase.ref} · {formatDate(purchase.date)} · {purchase.items.length} قطعة
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <p className="font-bold">{money(purchaseTotal(purchase), currency)}</p>
                    <p className="text-[0.68rem] text-bad">
                      متبقي {money(Math.max(0, rest), currency)}
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex justify-end">
                  <button
                    onClick={() => printPurchase(purchase)}
                    className="grid place-items-center size-9 rounded-xl bg-cream-2 border border-sand"
                    aria-label="طباعة"
                  >
                    <Printer size={17} />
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
        title="فاتورة شراء جديدة"
        wide
        footer={
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <p className="text-[0.68rem] text-muted">الإجمالي</p>
              <p className="font-bold">{money(total, currency)}</p>
            </div>
            <Button variant="gold" size="lg" onClick={save}>
              حفظ واستلام
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="المورد">
            <Select value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
              <option value="">اختر</option>
              {db.suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="التاريخ">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </div>

        <div className="flex gap-2">
          <Input
            placeholder="مورد جديد؟ اكتب اسمه"
            value={newSupplier}
            onChange={(event) => setNewSupplier(event.target.value)}
          />
          <Button
            variant="soft"
            onClick={() => {
              if (!newSupplier.trim()) return;
              const id = `sup-${Date.now()}`;
              saveSupplier({ id, name: newSupplier.trim(), phone: '' });
              setSupplierId(id);
              setNewSupplier('');
              toast('تمت إضافة المورد');
            }}
          >
            إضافة
          </Button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                const first = db.products[0];
                if (first)
                  setLines((prev) => [...prev, { productId: first.id, qty: 1, cost: first.cost }]);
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
              qtyLabel="الكمية المستلمة"
              priceLabel="سعر الشراء"
              onAdd={addNewItems}
              onCancel={() => setAddingItem(false)}
            />
          ) : null}
          {lines.map((line, index) => (
            <div key={index} className="rounded-2xl border border-sand bg-white/60 p-2.5 space-y-2">
              <div className="flex gap-2">
                <Select
                  className="!py-2 text-sm"
                  value={line.productId}
                  onChange={(event) =>
                    setLines((prev) =>
                      prev.map((item, i) =>
                        i === index ? { ...item, productId: event.target.value } : item,
                      ),
                    )
                  }
                >
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} — {product.size}/{product.color}
                    </option>
                  ))}
                </Select>
                <button
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                  className="text-muted hover:text-bad"
                  aria-label="حذف"
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="الكمية المستلمة">
                  <Input
                    className="!py-2"
                    type="number"
                    min={1}
                    value={line.qty}
                    onChange={(event) =>
                      setLines((prev) =>
                        prev.map((item, i) =>
                          i === index ? { ...item, qty: Number(event.target.value) } : item,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="سعر الشراء">
                  <Input
                    className="!py-2"
                    type="number"
                    value={line.cost}
                    onChange={(event) =>
                      setLines((prev) =>
                        prev.map((item, i) =>
                          i === index ? { ...item, cost: Number(event.target.value) } : item,
                        ),
                      )
                    }
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>

        <Field label="المدفوع للمورد الآن" hint="الباقي يُسجَّل ديناً عليك">
          <Input type="number" value={paid || ''} onChange={(event) => setPaid(Number(event.target.value))} />
        </Field>
      </Modal>
    </div>
  );
}
