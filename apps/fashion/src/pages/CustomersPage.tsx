import { useMemo, useState } from 'react';
import {
  HandCoins,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
  Search,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Customer, Supplier } from '@/lib/types';
import { money, formatDate, initials } from '@/lib/format';
import { customerBalance, customerStatement, purchaseTotal, supplierBalance } from '@/lib/calc';
import { openPrint, table } from '@/lib/print';
import { reminderText, whatsAppLink } from '@/lib/whatsapp';
import {
  Button,
  Card,
  Empty,
  Field,
  Input,
  Modal,
  SectionTitle,
  cx,
  useConfirm,
  useToast,
} from '@/components/ui';
import { PaymentModal } from '@/components/PaymentModal';

type Tab = 'customers' | 'suppliers';
type Form = { kind: Tab; id: string; name: string; phone: string; note: string };

export default function CustomersPage() {
  const { db, saveCustomer, saveSupplier, deleteCustomer, deleteSupplier } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>('customers');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [statement, setStatement] = useState<Customer | null>(null);
  const [supplierDoc, setSupplierDoc] = useState<Supplier | null>(null);
  const [paying, setPaying] = useState<{
    party: 'customer' | 'supplier';
    id: string;
    name: string;
    amount: number;
  } | null>(null);
  const currency = db.settings.currency;

  const customers = useMemo(
    () =>
      db.customers
        .filter((customer) => `${customer.name} ${customer.phone}`.includes(query))
        .map((customer) => ({ customer, balance: customerBalance(db, customer.id) }))
        .sort((a, b) => b.balance - a.balance),
    [db, query],
  );

  const suppliers = useMemo(
    () =>
      db.suppliers
        .filter((supplier) => `${supplier.name} ${supplier.phone}`.includes(query))
        .map((supplier) => ({ supplier, balance: supplierBalance(db, supplier.id) }))
        .sort((a, b) => b.balance - a.balance),
    [db, query],
  );

  const save = () => {
    if (!form) return;
    if (!form.name.trim()) return toast('اكتب الاسم', 'bad');
    if (form.kind === 'customers') {
      if (!form.phone.trim()) return toast('رقم الهاتف مطلوب لواتساب', 'bad');
      saveCustomer({
        ...(form.id ? { id: form.id } : { id: uid() }),
        name: form.name.trim(),
        phone: form.phone.trim(),
        note: form.note,
      } as Customer);
      toast('تم حفظ العميلة');
    } else {
      saveSupplier({
        ...(form.id ? { id: form.id } : { id: uid() }),
        name: form.name.trim(),
        phone: form.phone.trim(),
      } as Supplier);
      toast('تم حفظ المورد');
    }
    setForm(null);
  };

  const printCustomer = (customer: Customer) => {
    let running = 0;
    const rows = customerStatement(db, customer).map((row) => {
      running += row.debit - row.credit;
      return [
        formatDate(row.date),
        row.label,
        row.debit ? money(row.debit, currency) : '—',
        row.credit ? money(row.credit, currency) : '—',
        money(running, currency),
      ];
    });
    openPrint(
      `كشف حساب ${customer.name}`,
      db.settings.shopName,
      `<h2>كشف حساب العميلة</h2>
       <p class="muted">${customer.name} · ${customer.phone}</p>
       ${table(['التاريخ', 'البيان', 'مدين', 'دائن', 'الرصيد'], rows)}
       ${table(['البيان', 'المبلغ'], [['الرصيد المتبقي', money(customerBalance(db, customer.id), currency)]])}`,
    );
  };

  const printSupplier = (supplier: Supplier) => {
    const purchases = db.purchases
      .filter((purchase) => purchase.supplierId === supplier.id)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const rows = purchases.map((purchase) => [
      formatDate(purchase.date),
      purchase.ref,
      String(purchase.items.reduce((sum, item) => sum + item.qty, 0)),
      money(purchaseTotal(purchase), currency),
      money(purchase.paid, currency),
      money(purchaseTotal(purchase) - purchase.paid, currency),
    ]);
    openPrint(
      `كشف حساب ${supplier.name}`,
      db.settings.shopName,
      `<h2>كشف حساب المورد</h2>
       <p class="muted">${supplier.name} · ${supplier.phone}</p>
       ${table(['التاريخ', 'الفاتورة', 'القطع', 'الإجمالي', 'المدفوع', 'المتبقي'], rows)}
       ${table(['البيان', 'المبلغ'], [['المتبقي للمورد', money(supplierBalance(db, supplier.id), currency)]])}`,
    );
  };

  const addLabel = tab === 'customers' ? 'عميلة جديدة' : 'مورد جديد';
  const total = tab === 'customers' ? customers.length : suppliers.length;

  return (
    <div className="space-y-4">
      <SectionTitle
        title="العميلات والموردون"
        subtitle={`${db.customers.length} عميلة · ${db.suppliers.length} مورد`}
        action={
          <Button
            variant="gold"
            onClick={() =>
              setForm({ kind: tab, id: '', name: '', phone: '', note: '' })
            }
          >
            <Plus size={16} /> إضافة
          </Button>
        }
      />

      <div className="flex gap-2">
        {(
          [
            ['customers', `العميلات (${db.customers.length})`, Store],
            ['suppliers', `الموردون (${db.suppliers.length})`, Truck],
          ] as [Tab, string, typeof Store][]
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={cx('btn flex-1 text-xs gap-1.5', tab === key ? 'btn-primary' : 'btn-ghost bg-white')}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search size={16} className="absolute inset-y-0 right-3 my-auto text-muted" />
        <Input
          className="input-icon-right"
          placeholder={tab === 'customers' ? 'ابحث بالاسم أو الهاتف' : 'ابحث باسم المورد أو الهاتف'}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <p className="text-[0.68rem] text-muted">
        {total} {tab === 'customers' ? 'عميلة' : 'مورد'} في القائمة
      </p>

      {tab === 'customers' ? (
        customers.length === 0 ? (
          <Empty text="لا عميلات مطابقات" />
        ) : (
          <div className="space-y-2.5">
            {customers.map(({ customer, balance }) => (
              <Card key={customer.id} className="p-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink font-bold text-gold">
                    {initials(customer.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{customer.name}</p>
                    <p className="flex items-center gap-1 text-[0.7rem] text-muted" dir="ltr">
                      <Phone size={11} /> {customer.phone}
                    </p>
                  </div>
                  <div className="shrink-0 text-left">
                    <p className={cx('text-sm font-bold', balance > 0 ? 'text-bad' : 'text-ok')}>
                      {money(balance, currency)}
                    </p>
                    <p className="text-[0.62rem] text-muted">الرصيد</p>
                  </div>
                </div>
                <div className="mt-2.5 flex gap-1">
                  <Button
                    variant="soft"
                    className="flex-1 !px-2 !py-2 text-[0.7rem]"
                    onClick={() => setStatement(customer)}
                  >
                    كشف حساب
                  </Button>
                  <button
                    onClick={() =>
                      setPaying({
                        party: 'customer',
                        id: customer.id,
                        name: customer.name,
                        amount: Math.max(0, balance),
                      })
                    }
                    className="grid size-8 place-items-center rounded-lg bg-ink text-cream"
                    aria-label="سداد"
                  >
                    <HandCoins size={15} />
                  </button>
                  <button
                    onClick={() =>
                      window.open(
                        whatsAppLink(
                          customer.phone,
                          reminderText(
                            db.settings.shopName,
                            customer.name,
                            Math.max(0, balance),
                            currency,
                          ),
                          db.settings.countryCode,
                        ),
                        '_blank',
                      )
                    }
                    className="grid size-8 place-items-center rounded-lg border border-[#c6e3d5] bg-[#e7f6ec] text-ok"
                    aria-label="واتساب"
                  >
                    <MessageCircle size={15} />
                  </button>
                  <button
                    onClick={() =>
                      setForm({
                        kind: 'customers',
                        id: customer.id,
                        name: customer.name,
                        phone: customer.phone,
                        note: customer.note ?? '',
                      })
                    }
                    className="grid size-8 place-items-center rounded-lg border border-sand bg-cream-2"
                    aria-label="تعديل"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={async () => {
                      const ok = await confirm({
                        title: `حذف العميلة «${customer.name}»`,
                        message:
                          'فواتيرها وكشف حسابها يبقيان في السجل بلا اسم. هل تريد الحذف؟',
                      });
                      if (!ok) return;
                      deleteCustomer(customer.id);
                      toast('حذفنا العميلة');
                    }}
                    className="grid size-8 place-items-center rounded-lg border border-bad/30 bg-[#fbeae6] text-bad"
                    aria-label="حذف"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : suppliers.length === 0 ? (
        <Empty text="لا موردين مطابقين" />
      ) : (
        <div className="space-y-2.5">
          {suppliers.map(({ supplier, balance }) => (
            <Card key={supplier.id} className="p-3">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-cream-2 text-gold-deep">
                  <Truck size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{supplier.name}</p>
                  <p className="flex items-center gap-1 text-[0.7rem] text-muted" dir="ltr">
                    <Phone size={11} /> {supplier.phone || '—'}
                  </p>
                </div>
                <div className="shrink-0 text-left">
                  <p className={cx('text-sm font-bold', balance > 0 ? 'text-bad' : 'text-ok')}>
                    {money(balance, currency)}
                  </p>
                  <p className="text-[0.62rem] text-muted">عليك</p>
                </div>
              </div>
              <div className="mt-2.5 flex gap-1">
                <Button
                  variant="soft"
                  className="flex-1 !px-2 !py-2 text-[0.7rem]"
                  onClick={() => setSupplierDoc(supplier)}
                >
                  كشف حساب
                </Button>
                <button
                  onClick={() =>
                    setPaying({
                      party: 'supplier',
                      id: supplier.id,
                      name: supplier.name,
                      amount: Math.max(0, balance),
                    })
                  }
                  className="grid size-8 place-items-center rounded-lg bg-ink text-cream"
                  aria-label="سداد"
                >
                  <HandCoins size={15} />
                </button>
                <button
                  onClick={() => printSupplier(supplier)}
                  className="grid size-8 place-items-center rounded-lg border border-sand bg-cream-2"
                  aria-label="طباعة"
                >
                  <Printer size={14} />
                </button>
                <button
                  onClick={() =>
                    setForm({
                      kind: 'suppliers',
                      id: supplier.id,
                      name: supplier.name,
                      phone: supplier.phone,
                      note: '',
                    })
                  }
                  className="grid size-8 place-items-center rounded-lg border border-sand bg-cream-2"
                  aria-label="تعديل"
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={async () => {
                    const ok = await confirm({
                      title: `حذف المورد «${supplier.name}»`,
                      message:
                        'فواتير الشراء وكشف حسابه يبقيان في السجل بلا اسم. هل تريد الحذف؟',
                    });
                    if (!ok) return;
                    deleteSupplier(supplier.id);
                    toast('حذفنا المورد');
                  }}
                  className="grid size-8 place-items-center rounded-lg border border-bad/30 bg-[#fbeae6] text-bad"
                  aria-label="حذف"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form ? (form.id ? 'تعديل' : form.kind === 'customers' ? addLabel : addLabel) : ''}
      >
        {form ? (
          <>
            <Field label="الاسم">
              <Input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </Field>
            <Field
              label="رقم الهاتف"
              hint={form.kind === 'customers' ? 'يُستخدم لإرسال الفاتورة على واتساب' : 'اختياري'}
            >
              <Input
                dir="ltr"
                inputMode="tel"
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                placeholder="05xxxxxxxx"
              />
            </Field>
            {form.kind === 'customers' ? (
              <Field label="ملاحظة">
                <Input
                  value={form.note}
                  onChange={(event) => setForm({ ...form, note: event.target.value })}
                />
              </Field>
            ) : null}
            <div className="flex gap-2">
              {form.id ? (
                <Button
                  variant="danger"
                  onClick={async () => {
                    const label = form.kind === 'customers' ? 'العميلة' : 'المورد';
                    const ok = await confirm({
                      title: `حذف ${label} «${form.name}»`,
                      message:
                        'الفواتير وكشوف الحساب تبقى في السجل لكن بلا اسم. هل تريد الحذف؟',
                    });
                    if (!ok) return;
                    if (form.kind === 'customers') deleteCustomer(form.id);
                    else deleteSupplier(form.id);
                    setForm(null);
                    toast(`حذفنا ${label}`);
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

      <Modal open={!!statement} onClose={() => setStatement(null)} title="كشف حساب" wide>
        {statement ? (
          <StatementBody customer={statement} onPrint={() => printCustomer(statement)} />
        ) : null}
      </Modal>

      <Modal
        open={!!supplierDoc}
        onClose={() => setSupplierDoc(null)}
        title="كشف حساب المورد"
        wide
      >
        {supplierDoc ? (
          <SupplierBody
            supplier={supplierDoc}
            onPrint={() => printSupplier(supplierDoc)}
            onPay={() =>
              setPaying({
                party: 'supplier',
                id: supplierDoc.id,
                name: supplierDoc.name,
                amount: Math.max(0, supplierBalance(db, supplierDoc.id)),
              })
            }
          />
        ) : null}
      </Modal>

      <PaymentModal
        open={!!paying}
        onClose={() => setPaying(null)}
        party={paying?.party ?? 'customer'}
        partyId={paying?.id ?? ''}
        name={paying?.name ?? ''}
        suggested={paying?.amount ?? 0}
      />
    </div>
  );
}

function StatementBody({ customer, onPrint }: { customer: Customer; onPrint: () => void }) {
  const { db } = useStore();
  const currency = db.settings.currency;
  const rows = customerStatement(db, customer);
  let running = 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink p-4 text-cream">
        <div className="min-w-0">
          <p className="truncate font-display text-2xl">{customer.name}</p>
          <p className="truncate text-[0.7rem] text-cream/70" dir="ltr">
            {customer.phone}
          </p>
        </div>
        <div className="shrink-0 text-left">
          <p className="text-[0.65rem] text-gold-soft">المتبقي</p>
          <p className="font-bold text-gold">{money(customerBalance(db, customer.id), currency)}</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <Empty text="لا حركات على هذه العميلة" />
      ) : (
        <div className="space-y-1 text-sm">
          {rows.map((row, index) => {
            running += row.debit - row.credit;
            return (
              <div
                key={index}
                className="flex items-start justify-between gap-3 border-b border-sand/60 py-1.5"
              >
                <div className="min-w-0">
                  <p className="break-words text-xs font-semibold">{row.label}</p>
                  <p className="text-[0.62rem] text-muted">{formatDate(row.date)}</p>
                </div>
                <div className="shrink-0 text-left text-xs">
                  {row.debit > 0 ? <p className="text-bad">+{money(row.debit, currency)}</p> : null}
                  {row.credit > 0 ? <p className="text-ok">−{money(row.credit, currency)}</p> : null}
                  <p className="text-[0.62rem] text-muted">الرصيد {money(running, currency)}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Button variant="soft" className="w-full" onClick={onPrint}>
        <Printer size={16} /> طباعة / حفظ PDF
      </Button>
    </div>
  );
}

function SupplierBody({
  supplier,
  onPrint,
  onPay,
}: {
  supplier: Supplier;
  onPrint: () => void;
  onPay: () => void;
}) {
  const { db } = useStore();
  const currency = db.settings.currency;
  const purchases = db.purchases
    .filter((purchase) => purchase.supplierId === supplier.id)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const payments = db.payments.filter(
    (payment) => payment.party === 'supplier' && payment.partyId === supplier.id,
  );
  const due = Math.max(0, supplierBalance(db, supplier.id));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink p-4 text-cream">
        <div className="min-w-0">
          <p className="truncate font-display text-2xl">{supplier.name}</p>
          <p className="truncate text-[0.7rem] text-cream/70" dir="ltr">
            {supplier.phone || '—'}
          </p>
        </div>
        <div className="shrink-0 text-left">
          <p className="text-[0.65rem] text-gold-soft">المتبقي عليك</p>
          <p className="font-bold text-gold">{money(due, currency)}</p>
        </div>
      </div>

      {purchases.length === 0 ? (
        <Empty text="لا فواتير شراء لهذا المورد" />
      ) : (
        <div className="space-y-1 text-sm">
          {purchases.map((purchase) => (
            <div
              key={purchase.id}
              className="flex items-start justify-between gap-3 border-b border-sand/60 py-1.5"
            >
              <div className="min-w-0">
                <p className="break-words text-xs font-semibold">فاتورة {purchase.ref}</p>
                <p className="text-[0.62rem] text-muted">
                  {formatDate(purchase.date)} · {purchase.items.length} قطعة
                </p>
              </div>
              <div className="shrink-0 text-left text-xs">
                <p className="font-semibold">{money(purchaseTotal(purchase), currency)}</p>
                <p className="text-[0.62rem] text-muted">
                  مدفوع {money(purchase.paid, currency)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="text-[0.7rem] text-muted">{payments.length} دفعة مسجلة لهذا المورد</p>

      <div className="flex gap-2">
        <Button variant="gold" className="flex-1" onClick={onPay}>
          <HandCoins size={16} /> سداد
        </Button>
        <Button variant="soft" className="flex-1" onClick={onPrint}>
          <Printer size={16} /> طباعة
        </Button>
      </div>
    </div>
  );
}
