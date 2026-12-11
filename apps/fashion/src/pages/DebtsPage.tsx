import { useState } from 'react';
import { HandCoins, MessageCircle, Pencil, Printer, Trash2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import type { Payment } from '@/lib/types';
import { money, formatDate } from '@/lib/format';
import {
  customerBalance,
  customerStatement,
  marketerDue,
  purchaseTotal,
  supplierBalance,
  totalCommissionDue,
  totalCustomerDebt,
  totalSupplierDebt,
} from '@/lib/calc';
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
  Select,
  Stat,
  cx,
  useConfirm,
  useToast,
} from '@/components/ui';
import { PaymentModal } from '@/components/PaymentModal';

type Tab = 'customers' | 'suppliers' | 'marketers';

export default function DebtsPage() {
  const { db, deletePayment, updatePayment, clearDebt } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'cash' | 'transfer'>('cash');
  const [tab, setTab] = useState<Tab>('customers');
  const [target, setTarget] = useState<{ party: 'customer' | 'supplier' | 'marketer'; id: string; name: string; amount: number } | null>(null);
  const currency = db.settings.currency;

  const customers = db.customers
    .map((customer) => ({ customer, balance: customerBalance(db, customer.id) }))
    .filter((row) => row.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const suppliers = db.suppliers
    .map((supplier) => ({ supplier, balance: supplierBalance(db, supplier.id) }))
    .filter((row) => row.balance > 0);
  const marketers = db.marketers
    .map((marketer) => ({ marketer, due: marketerDue(db, marketer.id) }))
    .filter((row) => row.due > 0);

  const printCustomerStatement = (customerId: string) => {
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) return;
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
      `<h2>كشف حساب ${customer.name}</h2><p class="muted">${customer.phone}</p>
       ${table(['التاريخ', 'البيان', 'مدين', 'دائن', 'الرصيد'], rows)}
       ${table(['البيان', 'المبلغ'], [['الرصيد المتبقي', money(customerBalance(db, customer.id), currency)]])}`,
    );
  };

  const printSupplier = (supplierId: string) => {
    const supplier = db.suppliers.find((s) => s.id === supplierId);
    if (!supplier) return;
    const rows = db.purchases
      .filter((purchase) => purchase.supplierId === supplierId)
      .map((purchase) => [
        formatDate(purchase.date),
        purchase.ref,
        String(purchase.items.reduce((sum, item) => sum + item.qty, 0)),
        money(purchaseTotal(purchase), currency),
        money(purchase.paid, currency),
        money(purchaseTotal(purchase) - purchase.paid, currency),
      ]);
    openPrint(
      `كشف حساب المورد ${supplier.name}`,
      db.settings.shopName,
      `<h2>كشف حساب المورد</h2><p class="muted">${supplier.name} · ${supplier.phone}</p>
       ${table(['التاريخ', 'الفاتورة', 'القطع', 'الإجمالي', 'المدفوع', 'المتبقي'], rows)}
       ${table(['البيان', 'المبلغ'], [['الرصيد المتبقي عليك', money(supplierBalance(db, supplier.id), currency)]])}`,
    );
  };

  const printDebts = () => {
    openPrint(
      'تقرير الديون',
      db.settings.shopName,
      `<h2>تقرير الديون</h2>
       <h3>ديون لك على العميلات</h3>
       ${table(
         ['العميلة', 'الهاتف', 'المتبقي'],
         customers.map((row) => [row.customer.name, row.customer.phone, money(row.balance, currency)]),
       )}
       <h3>ديون عليك للموردين</h3>
       ${table(
         ['المورد', 'الهاتف', 'المتبقي'],
         suppliers.map((row) => [row.supplier.name, row.supplier.phone, money(row.balance, currency)]),
       )}
       <h3>عمولات مستحقة للمسوقات</h3>
       ${table(
         ['الاسم', 'المستحق'],
         marketers.map((row) => [row.marketer.name, money(row.due, currency)]),
       )}
       ${table(
         ['الملخص', 'المبلغ'],
         [
           ['ديون لك', money(totalCustomerDebt(db), currency)],
           ['ديون عليك', money(totalSupplierDebt(db), currency)],
           ['عمولات مستحقة', money(totalCommissionDue(db), currency)],
         ],
       )}`,
    );
  };

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'customers', label: 'على العميلات', count: customers.length },
    { key: 'suppliers', label: 'للموردين', count: suppliers.length },
    { key: 'marketers', label: 'عمولات', count: marketers.length },
  ];

  return (
    <div className="space-y-4">
      <SectionTitle
        title="الديون والسداد"
        subtitle="سجّل الدفعات واطبع كشف الحساب"
        action={
          <button onClick={printDebts} className="grid place-items-center size-10 rounded-xl bg-white border border-sand" aria-label="طباعة">
            <Printer size={17} />
          </button>
        }
      />

      <div className="grid grid-cols-3 gap-2">
        <Stat label="لك" value={money(totalCustomerDebt(db), currency)} tone="ok" />
        <Stat label="عليك" value={money(totalSupplierDebt(db), currency)} tone="bad" />
        <Stat label="عمولات" value={money(totalCommissionDue(db), currency)} tone="gold" />
      </div>

      <div className="flex gap-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={cx('btn flex-1 text-xs', tab === item.key ? 'btn-primary' : 'btn-ghost bg-white')}
          >
            {item.label} ({item.count})
          </button>
        ))}
      </div>

      {tab === 'customers' ? (
        <div className="space-y-2.5">
          {customers.length === 0 ? <Empty text="لا ديون على العميلات" /> : null}
          {customers.map(({ customer, balance }) => (
            <Card key={customer.id} className="p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-sm truncate">{customer.name}</p>
                  <p className="text-[0.68rem] text-muted truncate" dir="ltr">{customer.phone}</p>
                </div>
                <p className="font-bold text-bad shrink-0">{money(balance, currency)}</p>
              </div>
              <div className="mt-2 flex gap-1.5">
                <button
                  onClick={() =>
                    setTarget({ party: 'customer', id: customer.id, name: customer.name, amount: balance })
                  }
                  className="btn btn-primary flex-1 !py-2 text-xs whitespace-nowrap"
                >
                  <HandCoins size={14} /> سداد
                </button>
                <button
                  onClick={() => printCustomerStatement(customer.id)}
                  className="grid place-items-center size-9 rounded-xl bg-cream-2 border border-sand"
                  aria-label="كشف حساب"
                >
                  <Printer size={15} />
                </button>
                <button
                  onClick={() =>
                    window.open(
                      whatsAppLink(
                        customer.phone,
                        reminderText(db.settings.shopName, customer.name, balance, currency),
                        db.settings.countryCode,
                      ),
                      '_blank',
                    )
                  }
                  className="grid place-items-center size-9 rounded-xl bg-[#e7f6ec] text-ok border border-[#c6e3d5]"
                  aria-label="تذكير واتساب"
                >
                  <MessageCircle size={15} />
                </button>
                <button
                  onClick={async () => {
                    const sales = db.sales.filter((sale) => sale.customerId === customer.id).length;
                    const returns = db.returns.filter((doc) => doc.customerId === customer.id).length;
                    const payments = db.payments.filter(
                      (row) => row.party === 'customer' && row.partyId === customer.id,
                    ).length;
                    const ok = await confirm({
                      title: `حذف دين ${customer.name}`,
                      message: `سيُحذف كل ما يخص هذه العميلة: ${sales} فاتورة، ${returns} مرتجع، ${payments} دفعة. تعود القطع إلى المخزون ويصبح الرصيد صفراً.`,
                      okLabel: 'نعم، احذف الدين',
                    });
                    if (!ok) return;
                    clearDebt('customer', customer.id);
                    toast('حذفنا دين العميلة وعدّلنا المخزون');
                  }}
                  className="grid place-items-center size-9 rounded-xl bg-[#fbeae6] text-bad border border-bad/30"
                  aria-label="حذف الدين"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      {tab === 'suppliers' ? (
        <div className="space-y-2.5">
          {suppliers.length === 0 ? <Empty text="لا ديون للموردين" /> : null}
          {suppliers.map(({ supplier, balance }) => (
            <Card key={supplier.id} className="p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-sm truncate">{supplier.name}</p>
                  <p className="text-[0.68rem] text-muted truncate" dir="ltr">{supplier.phone}</p>
                </div>
                <p className="font-bold text-bad shrink-0">{money(balance, currency)}</p>
              </div>
              <div className="mt-2 flex gap-1.5">
                <button
                  onClick={() =>
                    setTarget({ party: 'supplier', id: supplier.id, name: supplier.name, amount: balance })
                  }
                  className="btn btn-primary flex-1 !py-2 text-xs"
                >
                  <HandCoins size={14} /> سداد
                </button>
                <button
                  onClick={() => printSupplier(supplier.id)}
                  className="grid place-items-center size-9 rounded-xl bg-cream-2 border border-sand"
                  aria-label="كشف حساب"
                >
                  <Printer size={15} />
                </button>
                <button
                  onClick={async () => {
                    const purchases = db.purchases.filter(
                      (purchase) => purchase.supplierId === supplier.id,
                    ).length;
                    const payments = db.payments.filter(
                      (row) => row.party === 'supplier' && row.partyId === supplier.id,
                    ).length;
                    const ok = await confirm({
                      title: `حذف دين المورد ${supplier.name}`,
                      message: `سيُحذف كل ما يخص هذا المورد: ${purchases} فاتورة شراء، ${payments} دفعة. تنقص كمياتها من المخزون ويصبح الرصيد صفراً.`,
                      okLabel: 'نعم، احذف الدين',
                    });
                    if (!ok) return;
                    clearDebt('supplier', supplier.id);
                    toast('حذفنا دين المورد وعدّلنا المخزون');
                  }}
                  className="grid place-items-center size-9 rounded-xl bg-[#fbeae6] text-bad border border-bad/30"
                  aria-label="حذف الدين"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      {tab === 'marketers' ? (
        <div className="space-y-2.5">
          {marketers.length === 0 ? <Empty text="لا عمولات مستحقة" /> : null}
          {marketers.map(({ marketer, due }) => (
            <Card key={marketer.id} className="p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-sm truncate">{marketer.name}</p>
                  <p className="text-[0.68rem] text-muted">
                    {marketer.kind === 'marketer' ? 'مسوقة' : 'مندوبة'}
                  </p>
                </div>
                <p className="font-bold text-gold-deep shrink-0">{money(due, currency)}</p>
              </div>
              <button
                onClick={() =>
                  setTarget({ party: 'marketer', id: marketer.id, name: marketer.name, amount: due })
                }
                className="btn btn-gold w-full mt-2 !py-2 text-xs"
              >
                <HandCoins size={14} /> دفع العمولة
              </button>
            </Card>
          ))}
        </div>
      ) : null}

      {db.payments.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-bold">الدفعات المسجلة</p>
          {[...db.payments]
            .sort((a, b) => (a.date < b.date ? 1 : -1))
            .slice(0, 30)
            .map((payment) => {
              const name =
                payment.party === 'customer'
                  ? db.customers.find((row) => row.id === payment.partyId)?.name
                  : payment.party === 'supplier'
                    ? db.suppliers.find((row) => row.id === payment.partyId)?.name
                    : db.marketers.find((row) => row.id === payment.partyId)?.name;
              const kind =
                payment.party === 'customer'
                  ? 'من عميلة'
                  : payment.party === 'supplier'
                    ? 'لمورد'
                    : 'عمولة مندوبة';
              return (
                <Card key={payment.id} className="flex items-center gap-2 p-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{name ?? 'محذوف'}</p>
                    <p className="text-[0.66rem] text-muted">
                      {kind} · {formatDate(payment.date)} · {payment.method === 'cash' ? 'نقداً' : 'تحويل'}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-ok">
                    {money(payment.amount, currency)}
                  </span>
                  <button
                    onClick={() => {
                      setEditingPayment(payment);
                      setPayAmount(payment.amount);
                      setPayMethod(payment.method);
                    }}
                    className="grid size-8 shrink-0 place-items-center rounded-lg bg-cream-2 border border-sand"
                    aria-label="تعديل الدفعة"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'حذف الدفعة',
                        message: 'يرجع مبلغ الدفعة إلى الدين من جديد. هل تريد الحذف؟',
                      });
                      if (!ok) return;
                      deletePayment(payment.id);
                      toast('حذفنا الدفعة ورجع المبلغ إلى الدين');
                    }}
                    className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#fbeae6] text-bad border border-bad/30"
                    aria-label="حذف الدفعة"
                  >
                    <Trash2 size={14} />
                  </button>
                </Card>
              );
            })}
        </div>
      ) : null}

      <p className="text-[0.65rem] text-muted text-center">
        ملاحظة: الدفعات تُسجَّل بتاريخ اليوم وتظهر في كشف الحساب فوراً.
      </p>

      <Modal
        open={!!editingPayment}
        onClose={() => setEditingPayment(null)}
        title="تعديل الدفعة"
      >
        {editingPayment ? (
          <>
            <p className="text-sm text-muted">
              {formatDate(editingPayment.date)} ·{' '}
              {editingPayment.party === 'customer'
                ? 'من عميلة'
                : editingPayment.party === 'supplier'
                  ? 'لمورد'
                  : 'عمولة مندوبة'}
            </p>
            <Field label={`المبلغ (${currency})`}>
              <Input
                type="number"
                inputMode="decimal"
                value={payAmount || ''}
                onChange={(event) => setPayAmount(Number(event.target.value))}
              />
            </Field>
            <Field label="طريقة الدفع">
              <Select
                value={payMethod}
                onChange={(event) => setPayMethod(event.target.value as 'cash' | 'transfer')}
              >
                <option value="cash">نقداً</option>
                <option value="transfer">تحويل</option>
              </Select>
            </Field>
            <Button
              variant="gold"
              className="w-full"
              onClick={() => {
                try {
                  updatePayment(editingPayment.id, {
                    party: editingPayment.party,
                    partyId: editingPayment.partyId,
                    amount: payAmount,
                    method: payMethod,
                    note: editingPayment.note,
                  });
                  setEditingPayment(null);
                  toast('تم تعديل الدفعة');
                } catch (error) {
                  toast((error as Error).message, 'bad');
                }
              }}
            >
              حفظ التعديل
            </Button>
          </>
        ) : null}
      </Modal>

      <PaymentModal
        open={!!target}
        onClose={() => setTarget(null)}
        party={target?.party ?? 'customer'}
        partyId={target?.id ?? ''}
        name={target?.name ?? ''}
        suggested={target?.amount ?? 0}
      />
    </div>
  );
}
