import { useMemo, useRef, useState } from 'react';
import { ImagePlus, Package, Pencil, Plus, Search, Tags, Trash2 } from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Product } from '@/lib/types';
import { money } from '@/lib/format';
import { lowStockProducts } from '@/lib/calc';
import {
  Button,
  Card,
  Empty,
  Field,
  Input,
  Modal,
  NumberInput,
  SectionTitle,
  Select,
  cx,
  useConfirm,
  useToast,
} from '@/components/ui';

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

const blank = (categoryId?: string): Product => ({
  id: '',
  name: '',
  categoryId,
  size: '',
  color: '',
  cost: 0,
  price: 0,
  stock: 0,
  commission: 0,
});

export default function ProductsPage() {
  const { db, saveProduct, deleteProduct, saveCategory, deleteCategory } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const [managing, setManaging] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const currency = db.settings.currency;

  const categoryName = (id?: string) =>
    db.categories.find((category) => category.id === id)?.name ?? '';

  const products = useMemo(() => {
    const low = new Set(lowStockProducts(db).map((product) => product.id));
    const text = query.toLowerCase();
    return db.products.filter(
      (product) =>
        (!onlyLow || low.has(product.id)) &&
        (!categoryId || product.categoryId === categoryId) &&
        `${product.name} ${product.color} ${product.size} ${categoryName(product.categoryId)}`
          .toLowerCase()
          .includes(text),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, query, onlyLow, categoryId]);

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

  const addCategory = () => {
    const name = newCategory.trim();
    if (!name) return toast('اكتب اسم التصنيف', 'bad');
    if (db.categories.some((category) => category.name === name))
      return toast('هذا التصنيف موجود', 'bad');
    saveCategory({ id: uid(), name });
    setNewCategory('');
    toast('أضفنا التصنيف');
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="المخزون"
        subtitle={`${db.products.length} صنف · ${lowStockProducts(db).length} قاربت على النفاد`}
        action={
          <Button variant="gold" onClick={() => setEditing(blank(categoryId || undefined))}>
            <Plus size={16} /> إضافة
          </Button>
        }
      />

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={16} className="absolute inset-y-0 right-3 my-auto text-muted" />
          <Input
            className="input-icon-right"
            placeholder="ابحث بالاسم أو اللون أو التصنيف"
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
        <button
          onClick={() => setManaging(true)}
          className="btn btn-ghost bg-white gap-1 whitespace-nowrap"
          aria-label="التصنيفات"
        >
          <Tags size={16} /> التصنيفات
        </button>
      </div>

      {db.categories.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setCategoryId('')}
            className={cx(
              'shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold',
              !categoryId ? 'border-gold bg-gold/15 text-gold-deep' : 'border-sand bg-white/80 text-muted',
            )}
          >
            الكل ({db.products.length})
          </button>
          {db.categories.map((category) => {
            const count = db.products.filter((p) => p.categoryId === category.id).length;
            return (
              <button
                key={category.id}
                onClick={() => setCategoryId(category.id)}
                className={cx(
                  'shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold',
                  categoryId === category.id
                    ? 'border-gold bg-gold/15 text-gold-deep'
                    : 'border-sand bg-white/80 text-muted',
                )}
              >
                {category.name} ({count})
              </button>
            );
          })}
        </div>
      ) : null}

      {products.length === 0 ? (
        <Empty
          text={
            db.products.length === 0
              ? 'المخزون فارغ. أضف أول صنف بزر «إضافة» أعلى الصفحة.'
              : 'لا قطع تطابق البحث أو التصنيف. اضغط «الكل» أو امسح البحث.'
          }
        />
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
                      <p className="min-w-0 break-words text-base font-bold leading-snug">
                        {product.name}
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          onClick={() => setEditing(product)}
                          className="grid size-8 place-items-center rounded-lg border border-sand bg-cream-2 text-ink"
                          aria-label="تعديل"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={async () => {
                            const ok = await confirm({
                              title: `حذف «${product.name}»`,
                              message: 'سيُحذف الصنف من المخزون. هل تريد المتابعة؟',
                            });
                            if (!ok) return;
                            try {
                              deleteProduct(product.id);
                              toast('حذفنا الصنف من المخزون');
                            } catch (error) {
                              toast((error as Error).message, 'bad');
                            }
                          }}
                          className="grid size-8 place-items-center rounded-lg border border-bad/30 bg-[#fbeae6] text-bad"
                          aria-label="حذف"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <p className="mt-0.5 break-words text-[0.8rem] text-muted">
                      {[categoryName(product.categoryId), product.size, product.color]
                        .filter(Boolean)
                        .join(' · ') || 'بلا تصنيف أو مقاس'}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-base font-bold text-gold-deep">
                        {money(product.price, currency)}
                        <span className="text-[0.7rem] font-normal text-muted"> للقطعة</span>
                      </span>
                      <span className={cx('chip', low ? 'chip-bad' : 'chip-ok')}>
                        {product.stock} بالمخزون
                      </span>
                    </div>
                    <p className="mt-1 text-[0.78rem] text-muted">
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

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'تعديل الصنف' : 'صنف جديد'}>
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

            <Field label="اسم الصنف">
              <Input
                value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                placeholder="فستان سهرة"
              />
            </Field>

            <Field label="التصنيف" hint="مثل: فساتين أو بناطيل">
              <Select
                value={editing.categoryId ?? ''}
                onChange={(event) =>
                  setEditing({ ...editing, categoryId: event.target.value || undefined })
                }
              >
                <option value="">بلا تصنيف</option>
                {db.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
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
              <Field label={`سعر شراء القطعة (${currency})`}>
                <NumberInput
                  value={editing.cost}
                  onValueChange={(cost) => setEditing({ ...editing, cost })}
                />
              </Field>
              <Field label={`سعر بيع القطعة (${currency})`}>
                <NumberInput
                  value={editing.price}
                  onValueChange={(price) => setEditing({ ...editing, price })}
                />
              </Field>
              <Field label="الكمية بالمخزون">
                <NumberInput
                  value={editing.stock}
                  onValueChange={(stock) => setEditing({ ...editing, stock })}
                />
              </Field>
              <Field label="عمولة القطعة" hint="تُكتب يدوياً لكل قطعة">
                <NumberInput
                  value={editing.commission}
                  onValueChange={(commission) => setEditing({ ...editing, commission })}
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
                حفظ الصنف
              </Button>
            </div>
          </>
        ) : null}
      </Modal>

      <Modal
        open={managing}
        onClose={() => setManaging(false)}
        title={`التصنيفات (${db.categories.length})`}
      >
        <p className="text-[0.8rem] leading-relaxed text-muted">
          التصنيف يجمع القطع المتشابهة، مثل فساتين أو بناطيل. حذف التصنيف لا يحذف القطع، لكن
          القطعة تبقى بلا تصنيف.
        </p>

        {db.categories.length === 0 ? (
          <Empty text="لا تصنيفات بعد" />
        ) : (
          <div className="space-y-1.5">
            {db.categories.map((category) => {
              const count = db.products.filter((p) => p.categoryId === category.id).length;
              return (
                <div
                  key={category.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-sand bg-white/70 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[0.95rem] font-semibold">{category.name}</p>
                    <p className="text-[0.75rem] text-muted">
                      {count === 0 ? 'لا قطع في هذا التصنيف بعد' : `${count} قطعة`}
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      const ok = await confirm({
                        title: `حذف التصنيف «${category.name}»`,
                        message: 'القطع تبقى لكن بلا تصنيف. هل تريد الحذف؟',
                      });
                      if (!ok) return;
                      deleteCategory(category.id);
                      if (categoryId === category.id) setCategoryId('');
                      toast('حذفنا التصنيف');
                    }}
                    className="grid size-9 shrink-0 place-items-center rounded-xl border border-bad/30 bg-[#fbeae6] text-bad"
                    aria-label="حذف التصنيف"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="space-y-2 rounded-2xl border border-dashed border-gold/60 bg-cream-2/50 p-3">
          <p className="text-sm font-bold text-gold-deep">تصنيف جديد</p>
          <Input
            placeholder="فساتين، بناطيل، أطقم…"
            value={newCategory}
            onChange={(event) => setNewCategory(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addCategory();
            }}
          />
          <Button variant="gold" className="w-full" onClick={addCategory}>
            <Plus size={15} /> إضافة تصنيف
          </Button>
        </div>
      </Modal>
    </div>
  );
}
