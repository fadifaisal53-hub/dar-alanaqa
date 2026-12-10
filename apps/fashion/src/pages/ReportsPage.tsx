import { useState } from 'react';
import { FileText, Printer } from 'lucide-react';
import { useStore } from '@/lib/store';
import { money, formatDate } from '@/lib/format';
import {
  TIER_LABEL,
  customerBalance,
  daysAgo,
  lowStockProducts,
  marketerEarned,
  marketerLevel,
  marketerSales,
  monthStart,
  periodSales,
  purchaseTotal,
  returnCommission,
  returnTotal,
  saleProfit,
  saleTotal,
  supplierBalance,
  today,
  totalCommissionDue,
  totalCustomerDebt,
  totalProfit,
  totalSupplierDebt,
} from '@/lib/calc';
import { openPrint, table } from '@/lib/print';
import { Button, Card, Field, Input, SectionTitle, Stat, useToast } from '@/components/ui';

export default function ReportsPage() {
  const { db } = useStore();
  const toast = useToast();
  const currency = db.settings.currency;
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());

  const inRange = (date: string) => date >= from && date <= to;
  const sales = db.sales.filter((sale) => inRange(sale.date));
  const purchases = db.purchases.filter((purchase) => inRange(purchase.date));
  const returns = db.returns.filter((doc) => inRange(doc.date));
  const payments = db.payments.filter((payment) => inRange(payment.date));
  const salesTotal = periodSales(db, from, to);
  const profit = totalProfit(db, from, to);

  const header = `<p class="muted">الفترة: ${formatDate(from)} — ${formatDate(to)}</p>`;

  const reportSales = () => {
    /* One row for each piece, so the sheet shows the quantity and the unit price. */
    const rows = sales.flatMap((sale) => {
      const customer = db.customers.find((c) => c.id === sale.customerId);
      return sale.items.map((item) => {
        const product = db.products.find((p) => p.id === item.productId);
        return [
          formatDate(sale.date),
          sale.invoiceNo,
          customer?.name ?? '—',
          `${product?.name ?? 'قطعة'} ${product?.size ? `(${product.size}/${product.color})` : ''}`.trim(),
          String(item.qty),
          money(item.price, currency),
          money(item.qty * item.price, currency),
        ];
      });
    });
    openPrint(
      'تقرير المبيعات',
      db.settings.shopName,
      `<h2>تقرير المبيعات</h2>${header}
       ${table(['التاريخ', 'رقم الفاتورة', 'العميلة', 'الصنف', 'الكمية', 'السعر', 'إجمالي السعر'], rows)}
       ${table(
         ['البيان', 'المبلغ'],
         [
           ['عدد الفواتير', String(sales.length)],
           [
             'عدد القطع',
             String(sales.reduce((sum, sale) => sum + sale.items.reduce((n, item) => n + item.qty, 0), 0)),
           ],
           ['إجمالي المبيعات', money(sales.reduce((sum, sale) => sum + saleTotal(sale), 0), currency)],
           ['إجمالي المدفوع', money(sales.reduce((sum, sale) => sum + sale.paid, 0), currency)],
           ['إجمالي المتبقي', money(sales.reduce((sum, sale) => sum + saleTotal(sale) - sale.paid, 0), currency)],
           ['إجمالي العمولات', money(sales.reduce((sum, sale) => sum + sale.commissionTotal, 0), currency)],
         ],
       )}`,
    );
  };

  const reportPurchases = () => {
    const rows = purchases.flatMap((purchase) => {
      const supplier = db.suppliers.find((s) => s.id === purchase.supplierId);
      return purchase.items.map((item) => {
        const product = db.products.find((p) => p.id === item.productId);
        return [
          formatDate(purchase.date),
          purchase.ref,
          supplier?.name ?? '—',
          `${product?.name ?? 'قطعة'} ${product?.size ? `(${product.size}/${product.color})` : ''}`.trim(),
          String(item.qty),
          money(item.cost, currency),
          money(item.qty * item.cost, currency),
        ];
      });
    });
    openPrint(
      'تقرير المشتريات',
      db.settings.shopName,
      `<h2>تقرير المشتريات</h2>${header}
       ${table(['التاريخ', 'رقم الفاتورة', 'المورد', 'الصنف', 'الكمية', 'السعر', 'إجمالي السعر'], rows)}
       ${table(
         ['البيان', 'المبلغ'],
         [
           ['عدد الفواتير', String(purchases.length)],
           ['إجمالي المشتريات', money(purchases.reduce((sum, p) => sum + purchaseTotal(p), 0), currency)],
           ['إجمالي المدفوع', money(purchases.reduce((sum, p) => sum + p.paid, 0), currency)],
           [
             'إجمالي المتبقي',
             money(purchases.reduce((sum, p) => sum + purchaseTotal(p) - p.paid, 0), currency),
           ],
         ],
       )}`,
    );
  };

  const reportReturns = () => {
    const rows = returns.map((doc) => {
      const customer = db.customers.find((c) => c.id === doc.customerId);
      return [
        formatDate(doc.date),
        doc.ref,
        customer?.name ?? '—',
        String(doc.items.reduce((sum, item) => sum + item.qty, 0)),
        doc.refund === 'cash' ? 'نقدي' : 'من الرصيد',
        money(returnTotal(doc), currency),
        money(returnCommission(doc), currency),
      ];
    });
    openPrint(
      'تقرير المرتجعات',
      db.settings.shopName,
      `<h2>تقرير المرتجعات</h2>${header}
       ${table(['التاريخ', 'السند', 'العميلة', 'القطع', 'التسوية', 'القيمة', 'العمولة المعكوسة'], rows)}
       ${table(['البيان', 'المبلغ'], [['إجمالي المرتجعات', money(returns.reduce((sum, doc) => sum + returnTotal(doc), 0), currency)]])}`,
    );
  };

  const reportCommissions = () => {
    const rows = db.marketers.map((marketer) => {
      const level = marketerLevel(db, marketer);
      return [
        marketer.name,
        TIER_LABEL[level.tier],
        money(marketerSales(db, marketer.id), currency),
        money(marketerEarned(db, marketer.id), currency),
      ];
    });
    openPrint(
      'تقرير العمولات',
      db.settings.shopName,
      `<h2>تقرير العمولات</h2>${header}
       ${table(['الاسم', 'المستوى', 'المبيعات', 'العمولات'], rows)}
       ${table(['البيان', 'المبلغ'], [['إجمالي العمولات المستحقة', money(totalCommissionDue(db), currency)]])}`,
    );
  };

  const reportPayments = () => {
    const rows = payments.map((payment) => {
      const name =
        payment.party === 'customer'
          ? db.customers.find((c) => c.id === payment.partyId)?.name
          : payment.party === 'supplier'
            ? db.suppliers.find((s) => s.id === payment.partyId)?.name
            : db.marketers.find((m) => m.id === payment.partyId)?.name;
      return [
        formatDate(payment.date),
        payment.party === 'customer' ? 'من عميلة' : payment.party === 'supplier' ? 'لمورد' : 'عمولة مسوقة',
        name ?? '—',
        payment.method === 'cash' ? 'نقداً' : 'تحويل',
        money(payment.amount, currency),
      ];
    });
    openPrint(
      'تقرير السدادات',
      db.settings.shopName,
      `<h2>تقرير السدادات والدفعات</h2>${header}
       ${table(['التاريخ', 'النوع', 'الاسم', 'الطريقة', 'المبلغ'], rows)}
       ${table(['البيان', 'المبلغ'], [['إجمالي المدفوع', money(payments.reduce((sum, p) => sum + p.amount, 0), currency)]])}`,
    );
  };

  const reportSummary = () => {
    const salesSum = sales.reduce((sum, sale) => sum + saleTotal(sale), 0);
    const cost = sales.reduce((sum, sale) => sum + sale.costTotal, 0);
    const commission = sales.reduce((sum, sale) => sum + sale.commissionTotal, 0);
    const returnsSum = returns.reduce((sum, doc) => sum + returnTotal(doc), 0);
    openPrint(
      'تقرير الأرباح والملخص',
      db.settings.shopName,
      `<h2>الملخص المالي</h2>${header}
       ${table(
         ['البيان', 'المبلغ'],
         [
           ['إجمالي المبيعات', money(salesSum, currency)],
           ['تكلفة القطع المباعة', money(cost, currency)],
           ['عمولات المسوقات', money(commission, currency)],
           ['صافي المبيعات بعد المرتجعات', money(salesSum - returnsSum, currency)],
           ['إجمالي المرتجعات', money(returnsSum, currency)],
           ['صافي الربح', money(profit, currency)],
           ['مبيعات الفترة بعد المرتجعات', money(salesTotal, currency)],
         ],
       )}
       <h3>الالتزامات الحالية</h3>
       ${table(
         ['البيان', 'المبلغ'],
         [
           ['ديون لك على العميلات', money(totalCustomerDebt(db), currency)],
           ['ديون عليك للموردين', money(totalSupplierDebt(db), currency)],
           ['عمولات غير مدفوعة', money(totalCommissionDue(db), currency)],
         ],
       )}`,
    );
  };

  const reportDebts = () => {
    const rows = db.customers
      .filter((customer) => customerBalance(db, customer.id) > 0)
      .map((customer) => [customer.name, customer.phone, money(customerBalance(db, customer.id), currency)]);
    openPrint(
      'تقرير الديون',
      db.settings.shopName,
      `<h2>تقرير الديون</h2>
       <h3>على العميلات</h3>
       ${table(['العميلة', 'الهاتف', 'المتبقي'], rows)}
       <h3>للموردين</h3>
       ${table(
         ['المورد', 'الهاتف', 'المتبقي'],
         db.suppliers.map((supplier) => [
           supplier.name,
           supplier.phone,
           money(supplierBalance(db, supplier.id), currency),
         ]),
       )}`,
    );
  };

  const reportStock = () => {
    openPrint(
      'تقرير المخزون',
      db.settings.shopName,
      `<h2>تقرير المخزون</h2>
       ${table(
         ['القطعة', 'المقاس', 'اللون', 'المخزون', 'سعر الشراء', 'سعر البيع', 'العمولة'],
         db.products.map((product) => [
           product.name,
           product.size,
           product.color,
           String(product.stock),
           money(product.cost, currency),
           money(product.price, currency),
           money(product.commission, currency),
         ]),
       )}
       <h3>قاربت على النفاد</h3>
       ${table(
         ['القطعة', 'المتبقي'],
         lowStockProducts(db).map((product) => [product.name, String(product.stock)]),
       )}`,
    );
  };

  const reports: { title: string; description: string; run: () => void }[] = [
    { title: 'المبيعات', description: 'كل الفواتير والعمولات', run: reportSales },
    { title: 'المشتريات', description: 'مشتريات الموردين والمتبقي', run: reportPurchases },
    { title: 'المرتجعات', description: 'المرتجعات والعمولات المعكوسة', run: reportReturns },
    { title: 'العمولات', description: 'مستحقات المسوقات', run: reportCommissions },
    { title: 'السدادات', description: 'كل الدفعات في الفترة', run: reportPayments },
    { title: 'الأرباح والملخص', description: 'الربح والالتزامات', run: reportSummary },
    { title: 'الديون', description: 'لك وعليك', run: reportDebts },
    { title: 'المخزون', description: 'الكميات والقيمة', run: reportStock },
  ];

  return (
    <div className="space-y-4">
      <SectionTitle title="التقارير والطباعة" subtitle="اختر الفترة ثم اطبع أو احفظ PDF" />

      <Card className="grid grid-cols-2 gap-3">
        <Field label="من تاريخ">
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="إلى تاريخ">
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
        <div className="col-span-2 flex gap-2">
          <Button variant="soft" className="flex-1" onClick={() => { setFrom(today()); setTo(today()); }}>
            اليوم
          </Button>
          <Button variant="soft" className="flex-1" onClick={() => { setFrom(daysAgo(7)); setTo(today()); }}>
            ٧ أيام
          </Button>
          <Button variant="soft" className="flex-1" onClick={() => { setFrom(monthStart()); setTo(today()); }}>
            الشهر
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="مبيعات الفترة" value={money(salesTotal, currency)} tone="gold" />
        <Stat label="أرباح الفترة" value={money(profit, currency)} tone="ok" />
        <Stat label="فواتير" value={`${sales.length}`} hint={`${returns.length} مرتجع`} />
        <Stat label="مشتريات" value={money(purchases.reduce((sum, p) => sum + purchaseTotal(p), 0), currency)} />
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {reports.map((report) => (
          <Card key={report.title} className="p-3 flex items-center gap-3">
            <span className="grid place-items-center size-10 rounded-xl bg-cream-2 text-gold-deep shrink-0">
              <FileText size={18} />
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm">{report.title}</p>
              <p className="text-[0.66rem] text-muted truncate">{report.description}</p>
            </div>
            <button
              onClick={() => {
                report.run();
                toast('افتح نافذة الطباعة واحفظ PDF');
              }}
              className="grid place-items-center size-9 rounded-xl bg-ink text-cream shrink-0"
              aria-label="طباعة"
            >
              <Printer size={15} />
            </button>
          </Card>
        ))}
      </div>

      <Button variant="gold" className="w-full" onClick={() => openPrint(
        'تقرير شامل',
        db.settings.shopName,
        `<h2>تقرير شامل</h2>${header}
         ${table(['البيان', 'المبلغ'], [
           ['المبيعات', money(salesTotal, currency)],
           ['الأرباح', money(profit, currency)],
           ['ديون لك', money(totalCustomerDebt(db), currency)],
           ['ديون عليك', money(totalSupplierDebt(db), currency)],
           ['عمولات مستحقة', money(totalCommissionDue(db), currency)],
         ])}`,
      )}>
        <Printer size={16} /> طباعة تقرير شامل
      </Button>

      <p className="text-[0.65rem] text-muted text-center">
        للطباعة كملف PDF: اضغط طباعة ثم اختر «حفظ كملف PDF» من نافذة الطباعة.
      </p>
    </div>
  );
}
