import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ChevronRight, HandCoins, Printer } from 'lucide-react';
import { useStore } from '@/lib/store';
import { money, formatDate } from '@/lib/format';
import {
  TIER_LABEL,
  marketerDue,
  marketerEarned,
  marketerLevel,
  marketerPaid,
  marketerSales,
  returnCommission,
  saleTotal,
} from '@/lib/calc';
import { openPrint, table } from '@/lib/print';
import { Button, Card, Empty, SectionTitle, Stat } from '@/components/ui';
import { PaymentModal } from '@/components/PaymentModal';

export default function MarketerPage() {
  const { id } = useParams();
  const { db, session } = useStore();
  const [paying, setPaying] = useState(false);
  const currency = db.settings.currency;
  const marketer = db.marketers.find((item) => item.id === id);

  if (!marketer) return <Empty text="المسوقة غير موجودة" />;
  if (session?.role !== 'merchant' && session?.marketerId !== marketer.id)
    return <Navigate to="/" replace />;

  const level = marketerLevel(db, marketer);
  const sales = db.sales
    .filter((sale) => sale.marketerId === marketer.id)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const returns = db.returns.filter((doc) => doc.marketerId === marketer.id);
  const payments = db.payments.filter((p) => p.party === 'marketer' && p.partyId === marketer.id);
  const due = marketerDue(db, marketer.id);
  const progress = level.nextAt ? Math.min(100, Math.round((level.sales / level.nextAt) * 100)) : 100;

  const printStatement = () => {
    const rows = sales.map((sale) => {
      const customer = db.customers.find((c) => c.id === sale.customerId);
      return [
        formatDate(sale.date),
        sale.invoiceNo,
        customer?.name ?? '—',
        money(saleTotal(sale), currency),
        `${Math.round((sale.tierBonus / Math.max(1, sale.commissionTotal - sale.tierBonus)) * 100)}%`,
        money(sale.commissionTotal, currency),
      ];
    });
    openPrint(
      `كشف عمولات ${marketer.name}`,
      db.settings.shopName,
      `<h2>كشف عمولات ${marketer.name}</h2>
       <p class="muted">المستوى: ${TIER_LABEL[level.tier]} · المبيعات: ${money(level.sales, currency)}</p>
       ${table(['التاريخ', 'الفاتورة', 'العميلة', 'قيمة البيع', 'مكافأة المستوى', 'العمولة'], rows)}
       ${table(
         ['البيان', 'المبلغ'],
         [
           ['إجمالي العمولات المكتسبة', money(marketerEarned(db, marketer.id), currency)],
           ['عمولات معكوسة بالمرتجعات', money(returns.reduce((sum, doc) => sum + returnCommission(doc), 0), currency)],
           ['المدفوع', money(marketerPaid(db, marketer.id), currency)],
           ['المستحق', money(due, currency)],
         ],
       )}`,
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link to="/marketers" className="grid place-items-center size-10 rounded-xl bg-white border border-sand">
          <ChevronRight size={18} />
        </Link>
        <div className="flex-1">
          <SectionTitle title={marketer.name} subtitle={marketer.kind === 'marketer' ? 'مسوقة' : 'مندوبة'} />
        </div>
      </div>

      <div className="rounded-3xl bg-ink text-cream p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gold-soft">المستحق للدفع</p>
            <p className="font-display text-4xl mt-1">{money(due, currency)}</p>
          </div>
          <span className="chip chip-gold">{TIER_LABEL[level.tier]}</span>
        </div>
        <div className="mt-4 h-2 rounded-full bg-cream/15">
          <div className="h-full rounded-full bg-gold" style={{ width: `${progress}%` }} />
        </div>
        <p className="text-[0.7rem] text-cream/70 mt-2">
          مبيعات {money(level.sales, currency)}
          {level.nextAt ? ` · المستوى القادم عند ${money(level.nextAt, currency)}` : ' · أعلى مستوى'}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="مكتسب" value={money(marketerEarned(db, marketer.id), currency)} tone="gold" />
        <Stat label="مدفوع" value={money(marketerPaid(db, marketer.id), currency)} tone="ok" />
        <Stat label="مرتجعات" value={String(returns.length)} hint="تقلل العمولة" />
      </div>

      <div className="flex gap-2">
        <Button variant="gold" className="flex-1" onClick={() => setPaying(true)} disabled={due <= 0}>
          <HandCoins size={16} /> دفع مستحقات
        </Button>
        <Button variant="soft" onClick={printStatement}>
          <Printer size={16} /> كشف
        </Button>
      </div>

      <Card>
        <SectionTitle title="المبيعات" subtitle={`${sales.length} فاتورة`} />
        {sales.length === 0 ? (
          <Empty text="لا مبيعات" />
        ) : (
          <div className="space-y-2">
            {sales.map((sale) => {
              const customer = db.customers.find((c) => c.id === sale.customerId);
              return (
                <div key={sale.id} className="flex justify-between items-center border-b border-sand/60 pb-2 last:border-0">
                  <div>
                    <p className="text-sm font-semibold">{customer?.name}</p>
                    <p className="text-[0.66rem] text-muted">
                      {sale.invoiceNo} · {formatDate(sale.date)}
                    </p>
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-bold">{money(saleTotal(sale), currency)}</p>
                    <p className="text-[0.62rem] text-gold-deep">
                      عمولة {money(sale.commissionTotal, currency)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {payments.length > 0 ? (
        <Card>
          <SectionTitle title="الدفعات" />
          <div className="space-y-1.5">
            {payments.map((payment) => (
              <div key={payment.id} className="flex justify-between text-sm">
                <span className="text-muted">{formatDate(payment.date)}</span>
                <span className="font-semibold text-ok">{money(payment.amount, currency)}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <PaymentModal
        open={paying}
        onClose={() => setPaying(false)}
        party="marketer"
        partyId={marketer.id}
        name={marketer.name}
        suggested={due}
      />
    </div>
  );
}
