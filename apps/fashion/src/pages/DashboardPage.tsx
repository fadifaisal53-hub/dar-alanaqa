import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  BadgePercent,
  HandCoins,
  Plus,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { money, shortDate } from '@/lib/format';
import {
  daysAgo,
  lowStockProducts,
  marketerDue,
  marketerEarned,
  marketerLevel,
  marketerPaid,
  marketerSales,
  monthLabel,
  monthStart,
  periodSales,
  returnTotal,
  lastDays,
  TIER_LABEL,
  today,
  topProducts,
  totalCommissionDue,
  totalCustomerDebt,
  totalProfit,
  totalSupplierDebt,
  customerBalance,
} from '@/lib/calc';
import { Bars, Card, Empty, SectionTitle, Stat, cx } from '@/components/ui';

export default function DashboardPage() {
  const { db, session } = useStore();
  const currency = db.settings.currency;

  if (session?.role !== 'merchant') return <PersonalDashboard />;

  const todaySales = periodSales(db, today(), today());
  const monthSales = periodSales(db, monthStart(), today());
  const monthProfit = totalProfit(db, monthStart(), today());
  const customerDebt = totalCustomerDebt(db);
  const supplierDebt = totalSupplierDebt(db);
  const commissionDue = totalCommissionDue(db);
  const low = lowStockProducts(db);
  const week = lastDays(7).map((date) => ({
    label: shortDate(date),
    value: periodSales(db, date, date),
  }));

  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - index));
    const start = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0).toISOString().slice(0, 10);
    return { label: monthLabel(start), value: periodSales(db, start, end) };
  });

  const sellers = [...db.marketers]
    .map((marketer) => ({ marketer, sales: marketerSales(db, marketer.id) }))
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 3);
  const best = topProducts(db, 4);
  const monthList = db.sales.filter((sale) => sale.date >= monthStart());
  const monthBilled = monthList.reduce((sum, sale) => sum + sale.items.reduce((n, i) => n + i.qty * i.price, 0) - sale.discount, 0);
  const monthUnpaid = monthList.reduce(
    (sum, sale) =>
      sum + Math.max(0, sale.items.reduce((n, i) => n + i.qty * i.price, 0) - sale.discount - sale.paid),
    0,
  );
  const creditRatio = monthBilled > 0 ? Math.round((monthUnpaid / monthBilled) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-ink text-cream p-5 relative overflow-hidden">
        <div className="absolute -left-10 -top-10 size-40 rounded-full bg-gold/20 blur-3xl" />
        <div className="relative">
          <p className="text-xs text-gold-soft">مبيعات اليوم</p>
          <p className="font-display text-4xl mt-1">{money(todaySales, currency)}</p>
          <div className="mt-3 flex gap-4 text-xs text-cream/70">
            <span>هذا الشهر: {money(monthSales, currency)}</span>
            <span>أرباح الشهر: {money(monthProfit, currency)}</span>
          </div>
        </div>
        <div className="relative mt-4 grid grid-cols-3 gap-2">
          <Link to="/sales?new=1" className="btn btn-gold">
            <Plus size={16} /> بيع
          </Link>
          <Link to="/purchases?new=1" className="btn btn-ghost !text-cream !border-cream/25">
            <Truck size={16} /> شراء
          </Link>
          <Link to="/returns?new=1" className="btn btn-ghost !text-cream !border-cream/25">
            <ArrowLeftRight size={16} /> مرتجع
          </Link>
        </div>
      </div>

      <div>
        <SectionTitle title="نظرة سريعة" subtitle="كل الأرقام بالريال حسب إعداداتك" />
        <div className="grid grid-cols-2 gap-2.5">
          <Stat label="مبيعات الشهر" value={money(monthSales, currency)} tone="gold" />
          <Stat label="أرباح الشهر" value={money(monthProfit, currency)} tone="ok" />
          <Stat label="ديون لك" value={money(customerDebt, currency)} hint="على العميلات" />
          <Stat label="ديون عليك" value={money(supplierDebt, currency)} hint="للموردين" tone="bad" />
          <Stat label="عمولات غير مدفوعة" value={money(commissionDue, currency)} tone="gold" />
          <Stat label="آجل هذا الشهر" value={`${creditRatio}%`} hint="من مبيعات الشهر بلا دفع" />
        </div>
      </div>

      <Card>
        <SectionTitle title="مبيعات آخر ٧ أيام" />
        <Bars data={week} format={(value) => (value >= 1000 ? `${Math.round(value / 1000)}k` : String(value))} />
      </Card>

      <Card>
        <SectionTitle title="آخر ٦ أشهر" subtitle="إجمالي المبيعات" />
        <Bars data={months} format={(value) => (value >= 1000 ? `${Math.round(value / 1000)}k` : String(value))} />
      </Card>

      <div>
        <SectionTitle
          title="تنبيه المخزون"
          subtitle={`${low.length} قطعة وصلت للحد الأدنى`}
          action={<Link to="/products" className="text-xs text-gold-deep font-bold">إدارة المخزون</Link>}
        />
        {low.length === 0 ? (
          <Empty text="كل الأصناف بمخزون جيد" />
        ) : (
          <div className="space-y-2">
            {low.slice(0, 4).map((product) => (
              <div key={product.id} className="card p-3 flex items-center gap-3">
                <span className="grid place-items-center size-10 rounded-xl bg-[#fbeae6] text-bad">
                  <AlertTriangle size={18} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm truncate">{product.name}</p>
                  <p className="text-[0.7rem] text-muted">
                    {product.size} · {product.color}
                  </p>
                </div>
                <span className={cx('chip', product.stock === 0 ? 'chip-bad' : 'chip-gold')}>
                  متبقي {product.stock}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Card>
          <SectionTitle title="الأكثر مبيعاً" />
          <div className="space-y-3">
            {best.map((product) => (
              <div key={product.productId}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold truncate">{product.name}</span>
                  <span className="text-muted">{money(product.revenue, currency)}</span>
                </div>
                <div className="h-2 rounded-full bg-cream-2 overflow-hidden">
                  <div
                    className="h-full bg-gold"
                    style={{
                      width: `${Math.round((product.revenue / Math.max(1, best[0]?.revenue ?? 1)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
            {best.length === 0 ? <Empty text="لا مبيعات بعد" /> : null}
          </div>
        </Card>

        <Card>
          <SectionTitle title="أفضل المسوقات" />
          <div className="space-y-2">
            {sellers.map(({ marketer, sales }) => {
              const level = marketerLevel(db, marketer);
              return (
                <Link
                  key={marketer.id}
                  to={`/marketers/${marketer.id}`}
                  className="flex items-center justify-between rounded-xl border border-sand bg-white/60 px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-bold">{marketer.name}</p>
                    <p className="text-[0.68rem] text-muted">
                      {TIER_LABEL[level.tier]} · مستحق {money(marketerDue(db, marketer.id), currency)}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-gold-deep">{money(sales, currency)}</span>
                </Link>
              );
            })}
          </div>
        </Card>
      </div>

      <Card className="bg-cream-2/60">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-xl bg-ink text-gold shrink-0">
            <ShoppingBag size={18} />
          </span>
          <div className="text-xs text-muted leading-relaxed">
            كل العمليات محفوظة على هذا الجهاز. استخدم صفحة التقارير لطباعة أو حفظ PDF لأي سجل،
            وزر واتساب في الفاتورة لإرسالها للعميلة.
          </div>
        </div>
      </Card>
    </div>
  );
}

function PersonalDashboard() {
  const { db, session } = useStore();
  const currency = db.settings.currency;
  const marketer = db.marketers.find((m) => m.id === session?.marketerId);
  if (!marketer) {
    return <Empty text="لا يوجد ملف مسوقة مرتبط بحسابك. راجعي التاجرة." />;
  }
  const level = marketerLevel(db, marketer);
  const mySales = db.sales.filter((sale) => sale.marketerId === marketer.id);
  const monthSales = mySales
    .filter((sale) => sale.date >= monthStart())
    .reduce((sum, sale) => sum + sale.items.reduce((n, i) => n + i.qty * i.price, 0) - sale.discount, 0);
  const due = marketerDue(db, marketer.id);
  const earned = marketerEarned(db, marketer.id);
  const paid = marketerPaid(db, marketer.id);
  const progress = level.nextAt
    ? Math.min(100, Math.round((level.sales / level.nextAt) * 100))
    : 100;

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-ink text-cream p-5">
        <p className="text-xs text-gold-soft">عمولتك المستحقة</p>
        <p className="font-display text-4xl mt-1">{money(due, currency)}</p>
        <div className="mt-3 flex gap-4 text-[0.7rem] text-cream/70">
          <span>المكتسبة: {money(earned, currency)}</span>
          <span>المدفوعة: {money(paid, currency)}</span>
        </div>
        <div className="mt-4 h-2 rounded-full bg-cream/15 overflow-hidden">
          <div className="h-full bg-gold" style={{ width: `${progress}%` }} />
        </div>
        <p className="text-[0.7rem] text-cream/70 mt-2">
          مستواك {TIER_LABEL[level.tier]} — مبيعاتك {money(level.sales, currency)}
          {level.nextAt ? `، والمستوى القادم عند ${money(level.nextAt, currency)}` : ' (أعلى مستوى)'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="مبيعاتي هذا الشهر" value={money(monthSales, currency)} tone="gold" />
        <Stat label="عمولتي المحتسبة" value={money(earned, currency)} tone="ok" />
      </div>

      <Card>
        <SectionTitle title="مبيعاتي الأخيرة" action={<Link to="/sales" className="text-xs text-gold-deep font-bold">الكل</Link>} />
        <div className="space-y-2">
          {mySales.slice(0, 5).map((sale) => {
            const customer = db.customers.find((c) => c.id === sale.customerId);
            const total = sale.items.reduce((n, i) => n + i.qty * i.price, 0) - sale.discount;
            return (
              <div key={sale.id} className="flex items-center justify-between text-sm border-b border-sand/60 pb-2 last:border-0">
                <div>
                  <p className="font-semibold">{customer?.name ?? 'عميلة'}</p>
                  <p className="text-[0.68rem] text-muted">{sale.date} · {sale.invoiceNo}</p>
                </div>
                <span className="font-bold">{money(total, currency)}</span>
              </div>
            );
          })}
          {mySales.length === 0 ? <Empty text="لا مبيعات بعد" /> : null}
        </div>
      </Card>

      <Card className="bg-cream-2/60">
        <p className="text-xs text-muted leading-relaxed">
          المستويات: برونزي حتى ٨٠٠٠، فضي حتى ٢٠٠٠٠، ذهبي بعدها. كل مستوى يرفع العمولة بنسبة إضافية
          (فضي ٥٪، ذهبي ١٠٪).
        </p>
      </Card>
    </div>
  );
}
