import type { Category, Database, ThemeId } from './types';

export const DEFAULT_THEME: ThemeId = 'gold';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-dresses', name: 'فساتين' },
  { id: 'cat-pants', name: 'بناطيل' },
  { id: 'cat-sets', name: 'أطقم' },
  { id: 'cat-shoes', name: 'أحذية' },
];

export function seedDatabase(): Database {
  return {
    version: 1,
    settings: {
      shopName: 'دار الأناقة',
      currency: 'ر.س',
      countryCode: '966',
      lowStock: 3,
      theme: DEFAULT_THEME,
    },
    accounts: [],
    categories: DEFAULT_CATEGORIES,
    products: [],
    marketers: [],
    customers: [],
    suppliers: [],
    purchases: [],
    sales: [],
    returns: [],
    payments: [],
  };
}

/**
 * Fill fields that older saved data does not have, so an update never
 * breaks a shop that already has data (local, cloud or backup file).
 */
export function normalizeDatabase(input: Database): Database {
  const db: Database = { ...input };
  db.settings = { ...db.settings, theme: db.settings?.theme ?? DEFAULT_THEME };
  if (!Array.isArray(db.categories)) db.categories = DEFAULT_CATEGORIES;
  db.products = Array.isArray(db.products) ? db.products : [];
  db.accounts = Array.isArray(db.accounts) ? db.accounts : [];
  db.marketers = Array.isArray(db.marketers) ? db.marketers : [];
  db.customers = Array.isArray(db.customers) ? db.customers : [];
  db.suppliers = Array.isArray(db.suppliers) ? db.suppliers : [];
  db.purchases = Array.isArray(db.purchases) ? db.purchases : [];
  db.sales = Array.isArray(db.sales) ? db.sales : [];
  db.returns = Array.isArray(db.returns) ? db.returns : [];
  db.payments = Array.isArray(db.payments) ? db.payments : [];
  return db;
}
