export type Role = 'merchant' | 'marketer' | 'agent';
export type Tier = 'bronze' | 'silver' | 'gold';

export interface Account {
  id: string;
  name: string;
  email: string;
  password: string;
  role: Role;
  marketerId?: string;
}

export interface Product {
  id: string;
  name: string;
  size: string;
  color: string;
  cost: number;
  price: number;
  stock: number;
  commission: number;
  image?: string;
}

export interface Marketer {
  id: string;
  name: string;
  phone: string;
  kind: 'marketer' | 'agent';
  tier: Tier;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  note?: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
}

export interface SaleItem {
  productId: string;
  qty: number;
  price: number;
  cost: number;
  commission: number;
}

export interface Sale {
  id: string;
  invoiceNo: string;
  date: string;
  customerId: string;
  marketerId: string;
  items: SaleItem[];
  discount: number;
  paid: number;
  commissionTotal: number;
  costTotal: number;
  tierBonus: number;
  note?: string;
}

export interface PurchaseItem {
  productId: string;
  qty: number;
  cost: number;
}

export interface Purchase {
  id: string;
  ref: string;
  date: string;
  supplierId: string;
  items: PurchaseItem[];
  paid: number;
}

export interface ReturnLine {
  productId: string;
  qty: number;
  price: number;
  commission: number;
  cost: number;
}

export interface ReturnDoc {
  id: string;
  ref: string;
  date: string;
  saleId?: string;
  customerId: string;
  marketerId: string;
  items: ReturnLine[];
  refund: 'cash' | 'credit';
  note?: string;
}

export interface Payment {
  id: string;
  date: string;
  party: 'customer' | 'supplier' | 'marketer';
  partyId: string;
  amount: number;
  method: 'cash' | 'transfer';
  note?: string;
}

export interface Settings {
  shopName: string;
  currency: string;
  countryCode: string;
  lowStock: number;
}

export interface Database {
  version: number;
  settings: Settings;
  accounts: Account[];
  products: Product[];
  marketers: Marketer[];
  customers: Customer[];
  suppliers: Supplier[];
  sales: Sale[];
  purchases: Purchase[];
  returns: ReturnDoc[];
  payments: Payment[];
}
