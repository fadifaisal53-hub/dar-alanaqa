import type {
  Customer,
  Database,
  Marketer,
  Purchase,
  ReturnDoc,
  ReturnLine,
  Sale,
  Tier,
} from './types';

export const TIER_BONUS: Record<Tier, number> = {
  bronze: 0,
  silver: 0.05,
  gold: 0.1,
};

export const TIER_LABEL: Record<Tier, string> = {
  bronze: 'برونزي',
  silver: 'فضي',
  gold: 'ذهبي',
};

export const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const saleSubtotal = (sale: Sale) =>
  sale.items.reduce((sum, item) => sum + item.qty * item.price, 0);

export const saleTotal = (sale: Sale) => round(saleSubtotal(sale) - sale.discount);

export const saleCost = (sale: Sale) =>
  sale.items.reduce((sum, item) => sum + item.qty * item.cost, 0);

export const baseCommission = (sale: Sale) =>
  sale.items.reduce((sum, item) => sum + item.qty * item.commission, 0);

export const returnTotal = (doc: ReturnDoc) =>
  doc.items.reduce((sum, item) => sum + item.qty * item.price, 0);

export const returnCommission = (doc: ReturnDoc) =>
  doc.items.reduce((sum, item) => sum + item.qty * item.commission, 0);

export const returnCost = (doc: ReturnDoc) =>
  doc.items.reduce((sum, item) => sum + item.qty * item.cost, 0);

export interface ReturnOverflow {
  productId: string;
  /** qty of other vouchers plus the qty asked now */
  asked: number;
  sold: number;
  used: number;
}

/**
 * Lists the pieces a return asks back twice. The document being edited is left
 * out (ignoreId), so its own quantity is never counted against itself.
 */
export function returnOverflow(
  db: Database,
  saleId: string | undefined,
  items: ReturnLine[],
  ignoreId?: string,
): ReturnOverflow[] {
  if (!saleId) return [];
  const sale = db.sales.find((row) => row.id === saleId);
  if (!sale) return [];

  const sold = new Map<string, number>();
  for (const line of sale.items)
    sold.set(line.productId, (sold.get(line.productId) ?? 0) + line.qty);

  const used = new Map<string, number>();
  for (const doc of db.returns.filter((row) => row.saleId === saleId && row.id !== ignoreId))
    for (const line of doc.items)
      used.set(line.productId, (used.get(line.productId) ?? 0) + line.qty);

  const wanted = new Map<string, number>();
  for (const item of items)
    wanted.set(item.productId, (wanted.get(item.productId) ?? 0) + item.qty);

  const bad: ReturnOverflow[] = [];
  for (const [productId, qty] of wanted) {
    const limit = sold.get(productId) ?? 0;
    const already = used.get(productId) ?? 0;
    if (already + qty > limit) bad.push({ productId, asked: already + qty, sold: limit, used: already });
  }
  return bad;
}

/** How much of an invoice line is still available to one return document. */
export function returnRoom(
  db: Database,
  saleId: string | undefined,
  productId: string,
  soldQty: number,
  ignoreId?: string,
): number {
  if (!saleId) return soldQty;
  const used = db.returns
    .filter((doc) => doc.saleId === saleId && doc.id !== ignoreId)
    .flatMap((doc) => doc.items)
    .filter((item) => item.productId === productId)
    .reduce((sum, item) => sum + item.qty, 0);
  return Math.max(0, soldQty - used);
}

export const purchaseTotal = (purchase: Purchase) =>
  purchase.items.reduce((sum, item) => sum + item.qty * item.cost, 0);

export function customerBalance(db: Database, customerId: string) {
  const credit = db.sales
    .filter((sale) => sale.customerId === customerId)
    .reduce((sum, sale) => sum + saleTotal(sale) - sale.paid, 0);
  const credited = db.returns
    .filter((doc) => doc.customerId === customerId && doc.refund === 'credit')
    .reduce((sum, doc) => sum + returnTotal(doc), 0);
  const paid = db.payments
    .filter((p) => p.party === 'customer' && p.partyId === customerId)
    .reduce((sum, p) => sum + p.amount, 0);
  return round(credit - credited - paid);
}

export function totalCustomerDebt(db: Database) {
  return round(
    db.customers.reduce((sum, customer) => sum + Math.max(0, customerBalance(db, customer.id)), 0),
  );
}

export function supplierBalance(db: Database, supplierId: string) {
  const due = db.purchases
    .filter((p) => p.supplierId === supplierId)
    .reduce((sum, p) => sum + purchaseTotal(p) - p.paid, 0);
  const paid = db.payments
    .filter((p) => p.party === 'supplier' && p.partyId === supplierId)
    .reduce((sum, p) => sum + p.amount, 0);
  return round(due - paid);
}

export function totalSupplierDebt(db: Database) {
  return round(
    db.suppliers.reduce((sum, s) => sum + Math.max(0, supplierBalance(db, s.id)), 0),
  );
}

export function marketerSales(db: Database, marketerId: string) {
  return round(
    db.sales
      .filter((sale) => sale.marketerId === marketerId)
      .reduce((sum, sale) => sum + saleTotal(sale), 0),
  );
}

export function marketerEarned(db: Database, marketerId: string) {
  const earned = db.sales
    .filter((sale) => sale.marketerId === marketerId)
    .reduce((sum, sale) => sum + sale.commissionTotal, 0);
  const reversed = db.returns
    .filter((doc) => doc.marketerId === marketerId)
    .reduce((sum, doc) => sum + returnCommission(doc), 0);
  return round(earned - reversed);
}

export function marketerPaid(db: Database, marketerId: string) {
  return round(
    db.payments
      .filter((p) => p.party === 'marketer' && p.partyId === marketerId)
      .reduce((sum, p) => sum + p.amount, 0),
  );
}

export function marketerDue(db: Database, marketerId: string) {
  return round(marketerEarned(db, marketerId) - marketerPaid(db, marketerId));
}

export function totalCommissionDue(db: Database) {
  return round(
    db.marketers.reduce((sum, m) => sum + Math.max(0, marketerDue(db, m.id)), 0),
  );
}

export function totalCommissionUnpaid(db: Database) {
  return round(db.marketers.reduce((sum, m) => sum + Math.max(0, marketerDue(db, m.id)), 0));
}

export function saleProfit(db: Database, sale: Sale) {
  return round(saleTotal(sale) - sale.costTotal - sale.commissionTotal);
}

export function returnProfit(doc: ReturnDoc) {
  return round(returnTotal(doc) - returnCost(doc) - returnCommission(doc));
}

export function totalProfit(db: Database, from?: string, to?: string) {
  const inRange = (date: string) => (!from || date >= from) && (!to || date <= to);
  const sales = db.sales.filter((s) => inRange(s.date)).reduce((sum, s) => sum + saleProfit(db, s), 0);
  const returns = db.returns
    .filter((r) => inRange(r.date))
    .reduce((sum, r) => sum + returnProfit(r), 0);
  return round(sales - returns);
}

export function periodSales(db: Database, from: string, to: string) {
  return round(
    db.sales
      .filter((sale) => sale.date >= from && sale.date <= to)
      .reduce((sum, sale) => sum + saleTotal(sale), 0) -
      db.returns
        .filter((doc) => doc.date >= from && doc.date <= to)
        .reduce((sum, doc) => sum + returnTotal(doc), 0),
  );
}

export function saleAfterReturn(db: Database, sale: Sale) {
  const returned = db.returns
    .filter((doc) => doc.saleId === sale.id)
    .reduce((sum, doc) => sum + returnTotal(doc), 0);
  return round(saleTotal(sale) - returned);
}

export const today = () => new Date().toISOString().slice(0, 10);

export const monthStart = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;

export const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
};

export function lastDays(count: number) {
  return Array.from({ length: count }, (_, index) => daysAgo(count - 1 - index));
}

export function lowStockProducts(db: Database) {
  return db.products.filter((product) => product.stock <= db.settings.lowStock);
}

export function topProducts(db: Database, limit = 5) {
  const tally = new Map<string, { qty: number; revenue: number }>();
  for (const sale of db.sales) {
    for (const item of sale.items) {
      const current = tally.get(item.productId) ?? { qty: 0, revenue: 0 };
      current.qty += item.qty;
      current.revenue += item.qty * item.price;
      tally.set(item.productId, current);
    }
  }
  for (const doc of db.returns) {
    for (const item of doc.items) {
      const current = tally.get(item.productId);
      if (!current) continue;
      current.qty = Math.max(0, current.qty - item.qty);
      current.revenue = Math.max(0, current.revenue - item.qty * item.price);
    }
  }
  return [...tally.entries()]
    .map(([productId, stats]) => ({
      productId,
      name: db.products.find((p) => p.id === productId)?.name ?? 'قطعة محذوفة',
      ...stats,
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

export function marketerLevel(db: Database, marketer: Marketer) {
  const sales = marketerSales(db, marketer.id);
  const tier: Tier = sales >= 20000 ? 'gold' : sales >= 8000 ? 'silver' : 'bronze';
  const nextAt = tier === 'gold' ? 0 : tier === 'silver' ? 20000 : 8000;
  return { sales, tier, bonus: TIER_BONUS[tier], nextAt };
}

export function customerStatement(db: Database, customer: Customer) {
  type Row = { date: string; label: string; debit: number; credit: number };
  const rows: Row[] = [];
  for (const sale of db.sales.filter((s) => s.customerId === customer.id)) {
    rows.push({
      date: sale.date,
      label: `فاتورة ${sale.invoiceNo}`,
      debit: saleTotal(sale),
      credit: sale.paid,
    });
  }
  for (const doc of db.returns.filter((r) => r.customerId === customer.id && r.refund === 'credit')) {
    rows.push({ date: doc.date, label: `مرتجع ${doc.ref}`, debit: 0, credit: returnTotal(doc) });
  }
  for (const p of db.payments.filter((p) => p.party === 'customer' && p.partyId === customer.id)) {
    rows.push({ date: p.date, label: 'سداد', debit: 0, credit: p.amount });
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function monthLabel(iso: string) {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('ar-EG-u-nu-latn', { month: 'short' });
}
