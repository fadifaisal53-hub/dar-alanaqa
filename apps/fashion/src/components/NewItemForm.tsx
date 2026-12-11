import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Category } from '@/lib/types';
import { Button, Field, Input, Select, cx, useToast } from './ui';

/** Common sizes. Tapped from a scrolling row, not typed. */
const SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'مقاس واحد', '36', '38', '40', '42', '44', '46'];

export interface NewItemDraft {
  name: string;
  categoryId?: string;
  size: string;
  color: string;
  qty: number;
  price: number;
  cost: number;
  sellPrice: number;
}

type SizeRow = { size: string; qty: number };

/** Small form to create products (one per size) while writing an invoice. */
export function NewItemForm({
  currency,
  mode,
  qtyLabel,
  priceLabel,
  categories = [],
  onAdd,
  onCancel,
}: {
  currency: string;
  mode: 'sale' | 'purchase';
  qtyLabel: string;
  priceLabel: string;
  categories?: Category[];
  onAdd: (drafts: NewItemDraft[]) => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [color, setColor] = useState('');
  const [price, setPrice] = useState(0);
  const [sellPrice, setSellPrice] = useState(0);
  const [cost, setCost] = useState(0);
  const [sizes, setSizes] = useState<SizeRow[]>([{ size: '', qty: 1 }]);

  const setRow = (index: number, patch: Partial<SizeRow>) =>
    setSizes((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  /* Fill the first empty size row, or add a row for the tapped size. */
  const pickSize = (size: string) =>
    setSizes((prev) => {
      const empty = prev.findIndex((row) => !row.size.trim());
      if (empty >= 0) return prev.map((row, i) => (i === empty ? { ...row, size } : row));
      return [...prev, { size, qty: 1 }];
    });

  const qtyTotal = sizes.reduce((sum, row) => sum + row.qty, 0);
  const total = qtyTotal * price;

  const submit = () => {
    if (!name.trim()) return toast('اكتب اسم القطعة', 'bad');
    if (price < 0) return toast('السعر غير صحيح', 'bad');

    const merged = new Map<string, number>();
    for (const row of sizes) {
      if (row.qty <= 0) continue;
      const key = row.size.trim();
      merged.set(key, (merged.get(key) ?? 0) + row.qty);
    }
    if (merged.size === 0) return toast('أضف مقاساً بكمية أكبر من صفر', 'bad');

    const fixedCost = mode === 'sale' ? Math.max(0, cost) : price;
    const fixedSell = mode === 'sale' ? price : sellPrice > 0 ? sellPrice : price;

    onAdd(
      [...merged].map(([size, qty]) => ({
        name: name.trim(),
        categoryId: categoryId || undefined,
        size,
        color: color.trim(),
        qty,
        price,
        cost: fixedCost,
        sellPrice: fixedSell,
      })),
    );
  };

  return (
    <div className="rounded-2xl border border-gold/60 bg-cream-2/60 p-2.5 space-y-2">
      <p className="text-sm font-bold">صنف جديد</p>
      <Field label="اسم القطعة">
        <Input
          className="!py-2"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="مثل: فستان سهرة"
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="التصنيف">
          <Select
            className="!py-2"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">بلا تصنيف</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="اللون">
          <Input
            className="!py-2"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            placeholder="أسود"
          />
        </Field>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-muted">المقاسات والكميات</span>
          <button
            type="button"
            onClick={() => setSizes((prev) => [...prev, { size: '', qty: 1 }])}
            className="text-xs font-bold text-gold-deep flex items-center gap-1"
          >
            <Plus size={13} /> إضافة مقاس
          </button>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1.5">
          {SIZE_OPTIONS.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => pickSize(size)}
              className={cx(
                'shrink-0 rounded-full border px-2.5 py-1 text-[0.68rem] font-semibold',
                sizes.some((row) => row.size.trim() === size)
                  ? 'border-gold bg-gold/15 text-gold-deep'
                  : 'border-sand bg-white/80 text-muted',
              )}
            >
              {size}
            </button>
          ))}
        </div>

        {sizes.map((row, index) => (
          <div key={index} className="flex items-end gap-2">
            <Field label="المقاس" className="flex-1">
              <Input
                className="!py-2"
                value={row.size}
                onChange={(event) => setRow(index, { size: event.target.value })}
                placeholder="M"
              />
            </Field>
            <Field label={qtyLabel} className="flex-1">
              <Input
                className="!py-2"
                type="number"
                min={1}
                value={row.qty || ''}
                onChange={(event) => setRow(index, { qty: Number(event.target.value) })}
              />
            </Field>
            {sizes.length > 1 ? (
              <button
                type="button"
                onClick={() => setSizes((prev) => prev.filter((_, i) => i !== index))}
                className="mb-2 text-muted hover:text-bad"
                aria-label="حذف مقاس"
              >
                <Trash2 size={16} />
              </button>
            ) : null}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Field label={`${priceLabel} (${currency})`}>
          <Input
            className="!py-2"
            type="number"
            min={0}
            value={price || ''}
            onChange={(event) => setPrice(Number(event.target.value))}
          />
        </Field>
        {mode === 'sale' ? (
          <Field label={`سعر التكلفة (${currency})`} hint="للربح">
            <Input
              className="!py-2"
              type="number"
              min={0}
              value={cost || ''}
              onChange={(event) => setCost(Number(event.target.value))}
            />
          </Field>
        ) : (
          <Field label={`سعر البيع (${currency})`} hint="فارغ = سعر الشراء">
            <Input
              className="!py-2"
              type="number"
              min={0}
              value={sellPrice || ''}
              onChange={(event) => setSellPrice(Number(event.target.value))}
            />
          </Field>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 text-xs text-muted">
          {qtyTotal} قطعة · الإجمالي: <b className="text-ink">{total.toFixed(2)} {currency}</b>
        </span>
        <div className="ms-auto flex gap-1.5">
          <Button variant="ghost" className="!py-2 text-xs" onClick={onCancel}>
            إلغاء
          </Button>
          <Button variant="gold" className="!py-2 text-xs" onClick={submit}>
            إضافة للفاتورة
          </Button>
        </div>
      </div>
    </div>
  );
}
