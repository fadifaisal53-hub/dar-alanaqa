import type { Database, Sale } from './types';
import { money, normalizePhone } from './format';
import { customerBalance, saleTotal, saleAfterReturn } from './calc';

export function saleWhatsAppText(db: Database, sale: Sale) {
  const customer = db.customers.find((c) => c.id === sale.customerId);
  const marketer = db.marketers.find((m) => m.id === sale.marketerId);
  const currency = db.settings.currency;
  const remainingDue = customer ? Math.max(0, customerBalance(db, customer.id)) : 0;
  const lines: string[] = [];
  lines.push(`*${db.settings.shopName}*`);
  lines.push(`فاتورة رقم: ${sale.invoiceNo}`);
  lines.push(`التاريخ: ${sale.date}`);
  if (customer) lines.push(`العميلة: ${customer.name}`);
  if (marketer) lines.push(`المسوقة: ${marketer.name}`);
  lines.push('');
  for (const item of sale.items) {
    const product = db.products.find((p) => p.id === item.productId);
    lines.push(
      `• ${product?.name ?? 'قطعة'} ${product ? `(${product.size}/${product.color})` : ''} × ${item.qty} = ${money(
        item.qty * item.price,
        currency,
      )}`,
    );
  }
  if (sale.discount > 0) lines.push(`الخصم: ${money(sale.discount, currency)}`);
  lines.push('');
  lines.push(`الإجمالي: ${money(saleTotal(sale), currency)}`);
  lines.push(`المدفوع: ${money(sale.paid, currency)}`);
  if (saleAfterReturn(db, sale) - sale.paid > 0) {
    lines.push(`المتبقي على هذه الفاتورة: ${money(saleAfterReturn(db, sale) - sale.paid, currency)}`);
  }
  lines.push(`إجمالي الرصيد المتبقي: ${money(remainingDue, currency)}`);
  if (sale.note) lines.push(`ملاحظة: ${sale.note}`);
  lines.push('');
  lines.push('شكراً لثقتك بنا 🤍');
  return lines.join('\n');
}

export function whatsAppLink(phone: string, text: string, countryCode: string) {
  const target = normalizePhone(phone, countryCode);
  return `https://wa.me/${target}?text=${encodeURIComponent(text)}`;
}

export function reminderText(
  shopName: string,
  customerName: string,
  amount: number,
  currency: string,
) {
  return [
    `مرحباً ${customerName} 🤍`,
    `من ${shopName}`,
    `نذكّرك برصيد متبقٍ قدره: ${money(amount, currency)}`,
    'يسعدنا خدمتك في أي وقت.',
  ].join('\n');
}
