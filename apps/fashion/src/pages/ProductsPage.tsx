import { useMemo, useRef, useState } from 'react';
import { ImagePlus, Package, Pencil, Plus, Search } from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Product } from '@/lib/types';
import { money } from '@/lib/format';
import { lowStockProducts } from '@/lib/calc';
import { Button, Card, Empty, Field, Input, Modal, SectionTitle, cx, useToast } from '@/components/ui';

export function ProductAvatar({ product, size = 48 }: { product: Product; size?: number }) {
  return product.image ? (
    <img
      src={product.image}
      alt={product.name}
      style={{ width: size, height: size }}
      className="rounded-xl object-cover border border-sand shrink-0"
    />
  ) : (
    <span
      style={{ width: size, height: size }}
      className="grid place-items-center rounded-xl bg-gradient-to-br from-cream-2 to-sand text-gold-deep border border-sand shrink-0"
    >
      <Package size={Math.round(size * 0.42)} />
    </span>
  );
}

const blank = (): Product => ({
  id: '',
  name: '',
  size: '',
  color: '',
  cost: 0,
  price: 0,
  stock: 0,
  commission: 0,
});

export default function ProductsPage() {
  const { db, saveProduct, deleteProduct } = useStore();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const currency = db.settings.currency;

  const products = useMemo(() => {
    const low = new Set(lowStockProducts(db).map((product) => product.id));
    return db.products.filter(
      (product) =>
        (!onlyLow || low.has(product.id)) &&
        `${product.name} ${product.color} ${product.size}`.toLowerCase().includes(query.toLowerCase()),
    );
  }, [db, query, onlyLow]);

  const save = (product: Product) => {
    if (!product.name.trim()) return toast('اكتب اسم القطعة', 'bad');
    if (product.price <= 0) return toast('سعر البيع مطلوب', 'bad');
    saveProduct({ ...product, id: product.id || uid() });
    setEditing(null);
    toast('تم حفظ القطعة');
  };

  const onImage = (file?: File) => {
    if (!file || !editing) return;
    if (file.size > 900_000) return toast('الصورة كبيرة، اختر صورة أصغر من ٩٠٠ كيلوبايت', 'bad');
    const reader = new FileReader();
    reader.onload = () => setEditing({ ...editing, image: String(reader.result) });
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="القطع"
        subtitle={`${db.products.length} قطعة · ${lowStockProducts(db).length} قاربت على النفاد`}
        action={
          <Button variant="gold" onClick={() => setEditing(blank())}>
            <Plus size={16} /> إضافة
          </Button>
        }
      />

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={16} className="absolute inset-y-0 right-3 my-auto text-muted" />
          <Input
            className="input-icon-right"
            placeholder="ابحث بالاسم أو اللون"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <button
          onClick={() => setOnlyLow((value) => !value)}
          className={cx('btn', onlyLow ? 'btn-primary' : 'btn-ghost bg-white')}
        >
          النفاد
        </button>
      </div>

      {products.length === 0 ? (
        <Empty text="لا توجد قطع مطابقة" />
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {products.map((product) => {
            const low = product.stock <= db.settings.lowStock;
            return (
              <Card key={product.id} className="p-3">
                <div className="flex gap-3">
                  <ProductAvatar product={product} size={62} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-sm leading-snug">{product.name}</p>
                      <button
                        onClick={() => setEditing(product)}
                        className="text-muted hover:text-ink"
                        aria-label="تعديل"
                      >
                        <Pencil size={15} />
                      </button>
                    </div>
                    <p className="text-[0.7rem] text-muted mt-0.5">
                      {product.size} · {product.color}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="font-bold text-gold-deep text-sm">
                        {money(product.price, currency)}
                      </span>
                      <span className={cx('chip', low ? 'chip-bad' : 'chip-ok')}>
                        {product.stock} بالمخزون
                      </span>
                    </div>
                    <p className="text-[0.65rem] text-muted mt-1">
                      الشراء {money(product.cost, currency)} · العمولة{' '}
                      {money(product.commission, currency)}
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'تعديل القطعة' : 'قطعة جديدة'}>
        {editing ? (
          <>
            <div className="flex items-center gap-3">
              <ProductAvatar product={editing} size={64} />
              <div className="flex flex-col gap-1">
                <Button variant="soft" onClick={() => fileRef.current?.click()}>
                  <ImagePlus size={16} /> صورة القطعة
                </Button>
                {editing.image ? (
                  <button
                    className="text-xs text-bad"
                    onClick={() => setEditing({ ...editing, image: undefined })}
                  >
                    إزالة الصورة
                  </button>
                ) : null}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => onImage(event.target.files?.[0])}
                />
              </div>
            </div>

            <Field label="اسم القطعة">
              <Input
                value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                placeholder="فستان سهرة"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="المقاس">
                <Input
                  value={editing.size}
                  onChange={(event) => setEditing({ ...editing, size: event.target.value })}
                  placeholder="M"
                />
              </Field>
              <Field label="اللون">
                <Input
                  value={editing.color}
                  onChange={(event) => setEditing({ ...editing, color: event.target.value })}
                  placeholder="أسود"
                />
              </Field>
              <Field label={`سعر الشراء (${currency})`}>
                <Input
                  type="number"
                  inputMode="decimal"
                  value={editing.cost || ''}
                  onChange={(event) => setEditing({ ...editing, cost: Number(event.target.value) })}
                />
              </Field>
              <Field label={`سعر البيع (${currency})`}>
                <Input
                  type="number"
                  inputMode="decimal"
                  value={editing.price || ''}
                  onChange={(event) => setEditing({ ...editing, price: Number(event.target.value) })}
                />
              </Field>
              <Field label="الكمية بالمخزون">
                <Input
                  type="number"
                  inputMode="numeric"
                  value={editing.stock}
                  onChange={(event) => setEditing({ ...editing, stock: Number(event.target.value) })}
                />
              </Field>
              <Field label="عمولة القطعة" hint="تُكتب يدوياً لكل قطعة">
                <Input
                  type="number"
                  inputMode="decimal"
                  value={editing.commission || ''}
                  onChange={(event) =>
                    setEditing({ ...editing, commission: Number(event.target.value) })
                  }
                />
              </Field>
            </div>

            <div className="flex gap-2">
              {editing.id ? (
                <Button
                  variant="danger"
                  onClick={() => {
                    try {
                      deleteProduct(editing.id);
                      setEditing(null);
                      toast('تم حذف القطعة');
                    } catch (error) {
                      toast((error as Error).message, 'bad');
                    }
                  }}
                >
                  حذف
                </Button>
              ) : null}
              <Button variant="gold" className="flex-1" onClick={() => save(editing)}>
                حفظ القطعة
              </Button>
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
