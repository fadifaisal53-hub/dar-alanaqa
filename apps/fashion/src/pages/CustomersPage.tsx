import { useMemo, useState } from 'react';
import { HandCoins, MessageCircle, Pencil, Phone, Plus, Printer, Search } from 'lucide-react';
import { useStore, uid } from '@/lib/store';
import type { Customer } from '@/lib/types';
import { money, formatDate, initials } from '@/lib/format';
import { customerBalance, customerStatement } from '@/lib/calc';
import { openPrint, table } from '@/lib/print';
import { reminderText, whatsAppLink } from '@/lib/whatsapp';
import { Button, Card, Empty, Field, Input, Modal, SectionTitle, useToast } from '@/components/ui';
import { PaymentModal } from '@/components/PaymentModal';

const blank = (): Customer => ({ id: '', name: '', phone: '', note: '' });

export default function CustomersPage() {
  const { db, saveCustomer } = useStore();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Customer | null>(null);
  const [statement, setStatement] = useState<Customer | null>(null);
  const [paying, setPaying] = useState<Customer | null>(null);
  const currency = db.settings.currency;

  const customers = useMemo(
    () =>
      db.customers
        .filter((customer) => `${customer.name} ${customer.phone}`.includes(query))
        .map((customer) => ({ customer, balance: customerBalance(db, customer.id) }))
        .sort((a, b) => b.balance - a.balance),
    [db, query],
  );

  const save = () => {
    if (!editing?.name.trim()) return toast('اكتب اسم العميلة', 'bad');
    if (!editing.phone.trim()) return toast('رقم الهاتف مطلوب لواتساب', 'bad');
    saveCustomer({ ...editing, id: editing.id || uid() });
    setEditing(null);
    toast('تم حفظ العميلة');
  };

  const printStatement = (customer: Customer) => {
    const rows = customerStatement(db, customer);
    let running = 0;
    const body = rows.map((row) => {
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
       ${table(['التاريخ', 'البيان', 'مدين', 'دائن', 'الرصيد'], body)}
       ${table(['البيان', 'المبلغ'], [['الرصيد المتبقي', money(customerBalance(db, customer.id), currency)]])}`,
    );
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="العميلات"
        subtitle={`${db.customers.length} عميلة`}
        action={
          <Button variant="gold" onClick={() => setEditing(blank())}>
            <Plus size={16} /> إضافة
          </Button>
        }
      />

      <div className="relative">
        <Search size={16} className="absolute inset-y-0 right-3 my-auto text-muted" />
        <Input
          className="input-icon-right"
          placeholder="ابحث بالاسم أو الهاتف"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {customers.length === 0 ? (
        <Empty text="لا عميلات مطابقات" />
      ) : (
        <div className="space-y-2.5">
          {customers.map(({ customer, balance }) => (
            <Card key={customer.id} className="p-3">
              <div className="flex items-center gap-3">
                <span className="grid place-items-center size-11 rounded-full bg-ink text-gold font-bold shrink-0">
                  {initials(customer.name)}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm truncate">{customer.name}</p>
                  <p className="text-[0.7rem] text-muted flex items-center gap-1" dir="ltr">
                    <Phone size={11} /> {customer.phone}
                  </p>
                </div>
                <div className="text-left">
                  <p
                    className={`font-bold text-sm ${balance > 0 ? 'text-bad' : 'text-ok'}`}
                  >
                    {money(balance, currency)}
                  </p>
                  <p className="text-[0.62rem] text-muted">الرصيد</p>
                </div>
              </div>
              <div className="mt-2.5 flex gap-1.5">
                <Button variant="soft" className="flex-1 !py-2 text-xs" onClick={() => setStatement(customer)}>
                  كشف حساب
                </Button>
                <button
                  onClick={() => setPaying(customer)}
                  className="grid place-items-center size-9 rounded-xl bg-ink text-cream"
                  aria-label="سداد"
                >
                  <HandCoins size={16} />
                </button>
                <button
                  onClick={() =>
                    window.open(
                      whatsAppLink(
                        customer.phone,
                        reminderText(db.settings.shopName, customer.name, Math.max(0, balance), currency),
                        db.settings.countryCode,
                      ),
                      '_blank',
                    )
                  }
                  className="grid place-items-center size-9 rounded-xl bg-[#e7f6ec] text-ok border border-[#c6e3d5]"
                  aria-label="واتساب"
                >
                  <MessageCircle size={16} />
                </button>
                <button
                  onClick={() => setEditing(customer)}
                  className="grid place-items-center size-9 rounded-xl bg-cream-2 border border-sand"
                  aria-label="تعديل"
                >
                  <Pencil size={15} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'تعديل عميلة' : 'عميلة جديدة'}>
        {editing ? (
          <>
            <Field label="الاسم">
              <Input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </Field>
            <Field label="رقم الهاتف" hint="يُستخدم لإرسال الفاتورة على واتساب">
              <Input
                dir="ltr"
                inputMode="tel"
                value={editing.phone}
                onChange={(event) => setEditing({ ...editing, phone: event.target.value })}
                placeholder="05xxxxxxxx"
              />
            </Field>
            <Field label="ملاحظة">
              <Input value={editing.note ?? ''} onChange={(event) => setEditing({ ...editing, note: event.target.value })} />
            </Field>
            <Button variant="gold" className="w-full" onClick={save}>
              حفظ
            </Button>
          </>
        ) : null}
      </Modal>

      <Modal open={!!statement} onClose={() => setStatement(null)} title="كشف حساب" wide>
        {statement ? (
          <StatementBody customer={statement} onPrint={() => printStatement(statement)} />
        ) : null}
      </Modal>

      <PaymentModal
        open={!!paying}
        onClose={() => setPaying(null)}
        party="customer"
        partyId={paying?.id ?? ''}
        name={paying?.name ?? ''}
        suggested={paying ? Math.max(0, customerBalance(db, paying.id)) : 0}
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
      <div className="rounded-2xl bg-ink text-cream p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-2xl truncate">{customer.name}</p>
          <p className="text-[0.7rem] text-cream/70 truncate" dir="ltr">
            {customer.phone}
          </p>
        </div>
        <div className="text-left shrink-0">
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
              <div key={index} className="flex items-start justify-between gap-3 border-b border-sand/60 py-1.5">
                <div className="min-w-0">
                  <p className="font-semibold text-xs break-words">{row.label}</p>
                  <p className="text-[0.62rem] text-muted">{formatDate(row.date)}</p>
                </div>
                <div className="text-left text-xs shrink-0">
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
