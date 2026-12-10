import type { Database } from './types';
import { daysAgo, today } from './calc';

export function seedDatabase(): Database {
  const p1 = 'p1';
  const p2 = 'p2';
  const p3 = 'p3';
  const p4 = 'p4';
  const p5 = 'p5';
  const p6 = 'p6';
  const m1 = 'm1';
  const m2 = 'm2';
  const m3 = 'm3';
  const c1 = 'c1';
  const c2 = 'c2';
  const c3 = 'c3';
  const c4 = 'c4';
  const s1 = 's1';
  const s2 = 's2';

  return {
    version: 1,
    settings: {
      shopName: 'دار الأناقة',
      currency: 'ر.س',
      countryCode: '966',
      lowStock: 3,
    },
    accounts: [
      { id: 'a1', name: 'التاجرة', email: 'owner@dar.com', password: '123456', role: 'merchant' },
      {
        id: 'a2',
        name: 'سارة',
        email: 'sara@dar.com',
        password: '123456',
        role: 'marketer',
        marketerId: m1,
      },
      {
        id: 'a3',
        name: 'ريم',
        email: 'reem@dar.com',
        password: '123456',
        role: 'agent',
        marketerId: m3,
      },
    ],
    products: [
      {
        id: p1,
        name: 'فستان سهرة مخملي',
        size: 'M',
        color: 'أسود',
        cost: 4500,
        price: 8900,
        stock: 6,
        commission: 500,
      },
      {
        id: p2,
        name: 'عباية كلاسيك مطرزة',
        size: 'L',
        color: 'كريمي',
        cost: 3800,
        price: 7200,
        stock: 9,
        commission: 450,
      },
      {
        id: p3,
        name: 'طقم كاجوال',
        size: 'S',
        color: 'بيج',
        cost: 2600,
        price: 4900,
        stock: 3,
        commission: 300,
      },
      {
        id: p4,
        name: 'حجاب حرير',
        size: 'مقاس واحد',
        color: 'ذهبي',
        cost: 450,
        price: 1100,
        stock: 24,
        commission: 80,
      },
      {
        id: p5,
        name: 'بلوزة ساتان',
        size: 'M',
        color: 'زيتي',
        cost: 1800,
        price: 3600,
        stock: 2,
        commission: 250,
      },
      {
        id: p6,
        name: 'جاكيت جلد',
        size: 'L',
        color: 'بني',
        cost: 5200,
        price: 9800,
        stock: 4,
        commission: 600,
      },
    ],
    marketers: [
      { id: m1, name: 'سارة الحربي', phone: '0551234567', kind: 'marketer', tier: 'silver' },
      { id: m2, name: 'نور العتيبي', phone: '0549876543', kind: 'marketer', tier: 'bronze' },
      { id: m3, name: 'ريم القحطاني', phone: '0501112233', kind: 'agent', tier: 'gold' },
    ],
    customers: [
      { id: c1, name: 'أم خالد', phone: '0557778899', note: 'تفضل التغليف الفاخر' },
      { id: c2, name: 'هدى الشمري', phone: '0533334444' },
      { id: c3, name: 'لمى العنزي', phone: '0566667777' },
      { id: c4, name: 'سلمى الدوسري', phone: '0592221111' },
    ],
    suppliers: [
      { id: s1, name: 'بيت الحرير', phone: '0112223344' },
      { id: s2, name: 'مورد الأناقة', phone: '0123334455' },
    ],
    purchases: [
      {
        id: 'pu1',
        ref: 'PUR-2001',
        date: daysAgo(20),
        supplierId: s1,
        items: [
          { productId: p1, qty: 8, cost: 4500 },
          { productId: p2, qty: 10, cost: 3800 },
          { productId: p4, qty: 30, cost: 450 },
        ],
        paid: 60000,
      },
      {
        id: 'pu2',
        ref: 'PUR-2002',
        date: daysAgo(6),
        supplierId: s2,
        items: [
          { productId: p3, qty: 5, cost: 2600 },
          { productId: p5, qty: 4, cost: 1800 },
          { productId: p6, qty: 5, cost: 5200 },
        ],
        paid: 20000,
      },
    ],
    sales: [
      {
        id: 'sa1',
        invoiceNo: 'INV-1001',
        date: daysAgo(35),
        customerId: c1,
        marketerId: m1,
        items: [{ productId: p1, qty: 1, price: 8900, cost: 4500, commission: 500 }],
        discount: 0,
        paid: 8900,
        commissionTotal: 500,
        costTotal: 4500,
        tierBonus: 0,
      },
      {
        id: 'sa2',
        invoiceNo: 'INV-1002',
        date: daysAgo(14),
        customerId: c2,
        marketerId: m1,
        items: [
          { productId: p2, qty: 1, price: 7200, cost: 3800, commission: 450 },
          { productId: p4, qty: 2, price: 1100, cost: 450, commission: 80 },
        ],
        discount: 200,
        paid: 4000,
        commissionTotal: 640,
        costTotal: 4700,
        tierBonus: 0,
      },
      {
        id: 'sa3',
        invoiceNo: 'INV-1003',
        date: daysAgo(7),
        customerId: c3,
        marketerId: m2,
        items: [{ productId: p3, qty: 1, price: 4900, cost: 2600, commission: 300 }],
        discount: 0,
        paid: 4900,
        commissionTotal: 300,
        costTotal: 2600,
        tierBonus: 0,
      },
      {
        id: 'sa4',
        invoiceNo: 'INV-1004',
        date: daysAgo(3),
        customerId: c4,
        marketerId: m1,
        items: [
          { productId: p4, qty: 3, price: 1100, cost: 450, commission: 80 },
          { productId: p5, qty: 1, price: 3600, cost: 1800, commission: 250 },
        ],
        discount: 100,
        paid: 0,
        commissionTotal: 520,
        costTotal: 3150,
        tierBonus: 0,
      },
      {
        id: 'sa5',
        invoiceNo: 'INV-1005',
        date: daysAgo(1),
        customerId: c1,
        marketerId: m3,
        items: [{ productId: p6, qty: 1, price: 9800, cost: 5200, commission: 600 }],
        discount: 300,
        paid: 9500,
        commissionTotal: 660,
        costTotal: 5200,
        tierBonus: 0,
      },
      {
        id: 'sa6',
        invoiceNo: 'INV-1006',
        date: today(),
        customerId: c2,
        marketerId: m1,
        items: [{ productId: p2, qty: 1, price: 7200, cost: 3800, commission: 450 }],
        discount: 0,
        paid: 7200,
        commissionTotal: 450,
        costTotal: 3800,
        tierBonus: 0,
      },
    ],
    returns: [
      {
        id: 're1',
        ref: 'RET-3001',
        date: daysAgo(2),
        saleId: 'sa3',
        customerId: c3,
        marketerId: m2,
        items: [{ productId: p3, qty: 1, price: 4900, commission: 300, cost: 2600 }],
        refund: 'credit',
        note: 'المقاس صغير',
      },
    ],
    payments: [
      {
        id: 'pay1',
        date: daysAgo(10),
        party: 'customer',
        partyId: c2,
        amount: 3000,
        method: 'cash',
      },
      { id: 'pay2', date: daysAgo(5), party: 'marketer', partyId: m1, amount: 1200, method: 'cash' },
      { id: 'pay3', date: daysAgo(9), party: 'supplier', partyId: s1, amount: 10000, method: 'transfer' },
    ],
  };
}
