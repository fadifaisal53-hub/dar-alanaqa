import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  Account,
  Category,
  Customer,
  Database,
  Marketer,
  Payment,
  Product,
  Purchase,
  PurchaseItem,
  ReturnDoc,
  ReturnLine,
  Sale,
  Settings,
  Supplier,
} from './types';
import { Capacitor } from '@capacitor/core';
import { normalizeDatabase, seedDatabase } from './seed';
import {
  marketerLevel,
  returnOverflow,
  returnTotal,
  round,
  saleTotal,
  today,
  TIER_BONUS,
} from './calc';
import {
  arabicAuthError,
  authRedirect,
  cloudEnabled,
  createShopRemote,
  getMembership,
  getShopCode,
  googleEnabled,
  joinShopRemote,
  loadShopState,
  saveNewPassword,
  saveShopState,
  sendResetEmail,
  signOutCloud,
  supabase,
  type Membership,
} from './cloud';

const DB_KEY = 'dar-alanaqa:db:v1';
const SESSION_KEY = 'dar-alanaqa:session:v1';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function loadDatabase(): Database {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Database;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.products))
        return normalizeDatabase(parsed);
    }
  } catch {
    /* corrupted storage falls through to a fresh seed */
  }
  return seedDatabase();
}

function loadLocalSession(db: Database): Account | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const id = JSON.parse(raw) as string;
    return db.accounts.find((account) => account.id === id) ?? null;
  } catch {
    return null;
  }
}

export interface SaleInput {
  customerId: string;
  marketerId: string;
  items: { productId: string; qty: number; price: number; commission: number }[];
  discount: number;
  paid: number;
  note?: string;
}

export interface PurchaseInput {
  supplierId: string;
  items: PurchaseItem[];
  paid: number;
  date?: string;
}

/** Sale prices typed in a purchase invoice, so the shop price follows the new cost. */
export interface SellPrice {
  productId: string;
  price: number;
}

export interface ReturnInput {
  saleId?: string;
  customerId: string;
  marketerId: string;
  items: ReturnLine[];
  refund: 'cash' | 'credit';
  note?: string;
}

export interface PaymentInput {
  party: 'customer' | 'supplier' | 'marketer';
  partyId: string;
  amount: number;
  method: 'cash' | 'transfer';
  note?: string;
}

export type CloudStatus = 'off' | 'loading' | 'ready' | 'needs-shop';

export interface EmailAuthResult {
  error: string | null;
}

export interface CloudInfo {
  enabled: boolean;
  status: CloudStatus;
  email: string | null;
  shopCode: string | null;
  syncing: 'idle' | 'saving' | 'saved' | 'error';
  error: string | null;
  /** Message from a failed cloud load. Saving stays off while it is set. */
  blocked: string | null;
  /** True right after the user opens the password reset link. */
  recovery: boolean;
  retryLoad: () => Promise<void>;
}

interface StoreValue {
  db: Database;
  session: Account | null;
  cloud: CloudInfo;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string) => Promise<string | null>;
  /** One form for both: signs in, and creates the account when the email is new. */
  emailAuth: (email: string, password: string) => Promise<EmailAuthResult>;
  signInWithGoogle: () => Promise<string | null>;
  /** Mails a reset link for a forgotten password. */
  requestReset: (email: string) => Promise<string | null>;
  /** Sets the new password while the reset link is open. */
  setNewPassword: (password: string) => Promise<string | null>;
  createShop: (name: string) => Promise<string | null>;
  joinShop: (code: string) => Promise<string | null>;
  saveProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  saveCategory: (category: Category) => void;
  deleteCategory: (id: string) => void;
  saveCustomer: (customer: Customer) => void;
  deleteCustomer: (id: string) => void;
  saveMarketer: (marketer: Marketer) => void;
  deleteMarketer: (id: string) => void;
  saveSupplier: (supplier: Supplier) => void;
  deleteSupplier: (id: string) => void;
  deletePayment: (id: string) => void;
  /** Deletes every invoice behind a party debt, so its balance becomes zero. */
  clearDebt: (party: 'customer' | 'supplier', partyId: string) => void;
  /** Clears every invoice, return and payment; items and people stay. */
  resetOperations: () => void;
  /** Empties the shop; accounts and settings stay. */
  resetAll: () => void;
  /** newProducts are created in the same update, for items typed in the invoice. */
  addSale: (input: SaleInput, newProducts?: Product[]) => Sale;
  addPurchase: (input: PurchaseInput, newProducts?: Product[], sellPrices?: SellPrice[]) => Purchase;
  updateSale: (id: string, input: SaleInput) => Sale;
  updatePurchase: (id: string, input: PurchaseInput, sellPrices?: SellPrice[]) => Purchase;
  deleteSale: (id: string) => void;
  deletePurchase: (id: string) => void;
  addReturn: (input: ReturnInput) => ReturnDoc;
  updateReturn: (id: string, input: ReturnInput) => ReturnDoc;
  deleteReturn: (id: string) => void;
  addPayment: (input: PaymentInput) => Payment;
  updatePayment: (id: string, input: PaymentInput) => void;
  addAccount: (account: Account) => void;
  deleteAccount: (id: string) => void;
  updateSettings: (settings: Settings) => void;
  replaceDatabase: (next: Database) => void;
  signOut: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Database>(loadDatabase);
  const [session, setSession] = useState<Account | null>(() =>
    cloudEnabled ? null : loadLocalSession(loadDatabase()),
  );
  const [membership, setMembership] = useState<Membership | null>(null);
  const [cloudEmail, setCloudEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>(cloudEnabled ? 'loading' : 'off');
  const [shopCode, setShopCode] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<CloudInfo['syncing']>('idle');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [recovery, setRecovery] = useState(false);
  const skipSave = useRef(true);

  /* Keep a local copy too, so the app still opens fast on the same phone. */
  useEffect(() => {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }, [db]);

  useEffect(() => {
    if (cloudEnabled) return;
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session.id));
    else localStorage.removeItem(SESSION_KEY);
  }, [session]);

  /* The color catalog is a data-theme on <html>, so every CSS variable follows it. */
  useEffect(() => {
    document.documentElement.dataset.theme = db.settings.theme ?? 'gold';
  }, [db.settings.theme]);

  /* Read the cloud copy. On any error the save stays off, so the local copy
     can never replace the cloud data. */
  const pullCloudState = async (shopId: string) => {
    const loaded = await loadShopState(shopId);
    setBlocked(loaded.error);
    setSyncing(loaded.error ? 'error' : 'saved');
    if (!loaded.error) setCloudError(null);
    if (loaded.state) {
      skipSave.current = true;
      setDb(normalizeDatabase(loaded.state));
    }
    return loaded.state;
  };

  const enterShop = async ({
    member,
    email,
    userId = null,
    code = null,
  }: {
    member: Membership;
    email: string;
    userId?: string | null;
    code?: string | null;
  }) => {
    const state = (await pullCloudState(member.shopId)) ?? db;
    const account = state.accounts.find(
      (item) => item.email.toLowerCase() === email.toLowerCase(),
    );

    setMembership(member);
    setShopCode(code ?? (await getShopCode(member.shopId)));
    setSession(
      account ?? {
        id: userId ?? email,
        name: (member.name ?? email) || 'مستخدم',
        email,
        password: '',
        role: member.role,
        marketerId: member.marketerId ?? undefined,
      },
    );
    setCloudStatus('ready');
  };

  const clearMember = (status: CloudStatus) => {
    setMembership(null);
    setSession(null);
    setShopCode(null);
    setBlocked(null);
    setCloudError(null);
    setCloudStatus(status);
  };

  const hydrate = async (user: { id: string; email: string | null } | null) => {
    if (!supabase) return;
    setUserId(user?.id ?? null);
    setCloudEmail(user?.email ?? null);
    if (!user) return clearMember('ready');

    const member = await getMembership(user.id);
    if (!member) return clearMember('needs-shop');

    await enterShop({ member, email: user.email ?? '', userId: user.id });
  };

  /* Supabase session + Google redirect handling. */
  useEffect(() => {
    if (!supabase) return;
    let alive = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      const user = data.session?.user;
      void hydrate(user ? { id: user.id, email: user.email ?? null } : null);
    });

    const { data } = supabase.auth.onAuthStateChange((event, authSession) => {
      if (!alive) return;
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      const user = authSession?.user;
      void hydrate(user ? { id: user.id, email: user.email ?? null } : null);
    });

    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Save every change to Supabase, one write after a short pause. */
  useEffect(() => {
    if (!supabase || !membership) return;
    if (blocked) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    setSyncing('saving');
    const timer = setTimeout(async () => {
      const error = await saveShopState(membership.shopId, db, userId);
      setSyncing(error ? 'error' : 'saved');
      setCloudError(error);
    }, 900);
    return () => clearTimeout(timer);
  }, [db, membership, userId, blocked]);

  const retryLoad = async () => {
    if (!membership) return;
    setSyncing('saving');
    await pullCloudState(membership.shopId);
  };

  const value = useMemo<StoreValue>(() => {
    const fail = (message: string): never => {
      throw new Error(message);
    };

    const ensureStock = (items: { productId: string; qty: number }[], products: Product[]) => {
      const seen = new Set<string>();
      for (const item of items) {
        if (!item.productId) fail('اختر القطعة');
        if (seen.has(item.productId)) fail('القطعة مكررة في الفاتورة');
        seen.add(item.productId);
        const product = products.find((p) => p.id === item.productId);
        if (!product) fail('القطعة غير موجودة');
        if (!Number.isInteger(item.qty) || item.qty < 1) fail('الكمية يجب أن تكون أكبر من صفر');
        if (item.qty > (product as Product).stock)
          fail(`الكمية المتوفرة من «${(product as Product).name}» هي ${(product as Product).stock} فقط`);
      }
    };

    /* A return can never take back more than the invoice sold. The edited
       document is left out, so it does not count against itself. */
    const checkReturn = (
      saleId: string | undefined,
      items: ReturnLine[],
      ignoreId?: string,
    ) => {
      for (const item of items) {
        if (!item.productId) fail('اختر القطعة');
        if (!Number.isInteger(item.qty) || item.qty < 1) fail('الكمية يجب أن تكون أكبر من صفر');
      }
      if (saleId && !db.sales.some((row) => row.id === saleId)) fail('الفاتورة غير موجودة');
      for (const bad of returnOverflow(db, saleId, items, ignoreId)) {
        const product = db.products.find((row) => row.id === bad.productId);
        fail(
          `لا يمكن إرجاع ${bad.asked} من «${product?.name ?? 'قطعة'}»: المباع ${bad.sold} والمُرجَع في سندات أخرى ${bad.used}`,
        );
      }
    };

    return {
      db,
      session,
      cloud: {
        enabled: cloudEnabled,
        status: cloudStatus,
        email: cloudEmail,
        shopCode,
        syncing,
        error: cloudError,
        blocked,
        recovery,
        retryLoad,
      },

      signIn: async (email, password) => {
        if (supabase) {
          const { error } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          return error ? arabicAuthError(error.message) : null;
        }
        const account = db.accounts.find(
          (item) => item.email.toLowerCase() === email.trim().toLowerCase(),
        );
        if (!account) return 'لا يوجد حساب بهذا البريد';
        if (account.password !== password) return 'كلمة المرور غير صحيحة';
        setSession(account);
        return null;
      },

      signUp: async (email, password) => {
        if (!supabase) return 'الربط السحابي غير مفعّل';
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: authRedirect },
        });
        if (error) return arabicAuthError(error.message);
        if (!data.session)
          return 'أرسلنا رسالة تأكيد إلى بريدك. افتحيها ثم سجّلي الدخول';
        return null;
      },

      emailAuth: async (email, password) => {
        const mail = email.trim();
        if (!supabase) {
          const account = db.accounts.find(
            (item) => item.email.toLowerCase() === mail.toLowerCase(),
          );
          if (account) {
            if (account.password !== password) return { error: 'كلمة المرور غير صحيحة' };
            setSession(account);
            return { error: null };
          }
          const created: Account = {
            id: uid(),
            name: mail.split('@')[0] || 'التاجرة',
            email: mail,
            password,
            role: 'merchant',
          };
          setDb((prev) => ({ ...prev, accounts: [...prev.accounts, created] }));
          setSession(created);
          return { error: null };
        }

        const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
        if (!error) return { error: null };

        // Only a missing account is worth a retry as a new account.
        if (!error.message.toLowerCase().includes('invalid login credentials'))
          return { error: arabicAuthError(error.message) };

        const { data, error: upError } = await supabase.auth.signUp({
          email: mail,
          password,
          options: { emailRedirectTo: authRedirect },
        });
        if (upError) {
          if (upError.message.toLowerCase().includes('already registered'))
            return { error: 'كلمة المرور غير صحيحة لهذا البريد. تحقّقي منها وأعيدي المحاولة' };
          return { error: arabicAuthError(upError.message) };
        }
        if (!data.session)
          return { error: 'تأكيد البريد مفعّل في Supabase. أوقفيه من Authentication ثم Email' };
        return { error: null };
      },

      requestReset: async (email) => {
        if (!supabase) return 'الربط السحابي غير مفعّل';
        return sendResetEmail(email);
      },

      setNewPassword: async (password) => {
        if (!supabase) return 'الربط السحابي غير مفعّل';
        const error = await saveNewPassword(password);
        if (!error) setRecovery(false);
        return error;
      },

      signInWithGoogle: async () => {
        if (!supabase) return 'الربط السحابي غير مفعّل بعد';
        if (Capacitor.isNativePlatform())
          return 'الدخول بجوجل يعمل في نسخة المتصفح. في التطبيق استخدمي البريد وكلمة المرور';
        if (!(await googleEnabled()))
          return 'الدخول بجوجل غير مفعّل في إعدادات Supabase. الخطوة ٤ في دليل الإعداد';
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: authRedirect },
        });
        return error ? arabicAuthError(error.message) : null;
      },

      createShop: async (name) => {
        if (!supabase) return 'الربط السحابي غير مفعّل';
        if (!cloudEmail) return 'سجّلي الدخول أولاً';
        const result = await createShopRemote(db, name.trim() || db.settings.shopName, cloudEmail);
        if (result.error || !result.shopId) return result.error ?? 'تعذر إنشاء المتجر';
        await enterShop({
          member: {
            shopId: result.shopId,
            role: 'merchant',
            marketerId: null,
            name: name.trim() || null,
          },
          email: cloudEmail,
          userId,
          code: result.code ?? null,
        });
        return null;
      },

      joinShop: async (code) => {
        if (!supabase) return 'الربط السحابي غير مفعّل';
        if (!code.trim()) return 'اكتبي كود المتجر';
        const result = await joinShopRemote(code);
        if (result.error || !result.shopId || !result.membership)
          return result.error ?? 'تعذر الانضمام';
        await enterShop({
          member: result.membership,
          email: cloudEmail ?? '',
          userId,
          code: code.trim().toUpperCase(),
        });
        return null;
      },

      signOut: () => {
        setSession(null);
        setMembership(null);
        setShopCode(null);
        setSyncing('idle');
        setBlocked(null);
        setCloudError(null);
        if (supabase) void signOutCloud();
      },

      saveProduct: (product) =>
        setDb((prev) => {
          const exists = prev.products.some((p) => p.id === product.id);
          return {
            ...prev,
            products: exists
              ? prev.products.map((p) => (p.id === product.id ? product : p))
              /* A new piece goes at the end of the list, not on top. */
              : [...prev.products, { ...product, id: product.id || uid() }],
          };
        }),

      /* The check runs before setDb: a throw inside the updater broke the screen. */
      deleteProduct: (id) => {
        const used = db.sales.some((sale) => sale.items.some((item) => item.productId === id));
        if (used) fail('لا يمكن حذف قطعة لها حركات بيع. عدّل الكمية بدلاً من الحذف.');
        setDb((prev) => ({ ...prev, products: prev.products.filter((p) => p.id !== id) }));
      },


      saveCategory: (category) =>
        setDb((prev) => {
          const exists = prev.categories.some((c) => c.id === category.id);
          return {
            ...prev,
            categories: exists
              ? prev.categories.map((c) => (c.id === category.id ? category : c))
              : [...prev.categories, { ...category, id: category.id || uid() }],
          };
        }),

      /* Pieces stay, they only lose the group. */
      deleteCategory: (id) =>
        setDb((prev) => ({
          ...prev,
          categories: prev.categories.filter((c) => c.id !== id),
          products: prev.products.map((product) =>
            product.categoryId === id ? { ...product, categoryId: undefined } : product,
          ),
        })),

      saveCustomer: (customer) =>
        setDb((prev) => {
          const exists = prev.customers.some((c) => c.id === customer.id);
          return {
            ...prev,
            customers: exists
              ? prev.customers.map((c) => (c.id === customer.id ? customer : c))
              : [{ ...customer, id: customer.id || uid() }, ...prev.customers],
          };
        }),

      /* Invoices stay as history; the name only stops showing. */
      deleteCustomer: (id) =>
        setDb((prev) => ({
          ...prev,
          customers: prev.customers.filter((c) => c.id !== id),
        })),

      saveMarketer: (marketer) =>
        setDb((prev) => {
          const exists = prev.marketers.some((m) => m.id === marketer.id);
          return {
            ...prev,
            marketers: exists
              ? prev.marketers.map((m) => (m.id === marketer.id ? marketer : m))
              : [{ ...marketer, id: marketer.id || uid() }, ...prev.marketers],
          };
        }),

      deleteMarketer: (id) =>
        setDb((prev) => ({
          ...prev,
          marketers: prev.marketers.filter((m) => m.id !== id),
        })),

      saveSupplier: (supplier) =>
        setDb((prev) => {
          const exists = prev.suppliers.some((s) => s.id === supplier.id);
          return {
            ...prev,
            suppliers: exists
              ? prev.suppliers.map((s) => (s.id === supplier.id ? supplier : s))
              : [{ ...supplier, id: supplier.id || uid() }, ...prev.suppliers],
          };
        }),

      deleteSupplier: (id) =>
        setDb((prev) => ({
          ...prev,
          suppliers: prev.suppliers.filter((s) => s.id !== id),
        })),

      deletePayment: (id) =>
        setDb((prev) => ({
          ...prev,
          payments: prev.payments.filter((payment) => payment.id !== id),
        })),

      /* Wipes the documents behind a debt. The stock follows them, so it stays true. */
      clearDebt: (party, partyId) =>
        setDb((prev) => {
          if (party === 'customer') {
            const sales = prev.sales.filter((sale) => sale.customerId === partyId);
            const returns = prev.returns.filter((doc) => doc.customerId === partyId);
            const net = new Map<string, number>();
            for (const sale of sales)
              for (const item of sale.items)
                net.set(item.productId, (net.get(item.productId) ?? 0) + item.qty);
            for (const doc of returns)
              for (const item of doc.items)
                net.set(item.productId, (net.get(item.productId) ?? 0) - item.qty);
            return {
              ...prev,
              sales: prev.sales.filter((sale) => sale.customerId !== partyId),
              returns: prev.returns.filter((doc) => doc.customerId !== partyId),
              payments: prev.payments.filter(
                (p) => !(p.party === 'customer' && p.partyId === partyId),
              ),
              products: prev.products.map((product) => {
                const back = net.get(product.id) ?? 0;
                return back ? { ...product, stock: product.stock + back } : product;
              }),
            };
          }
          if (party === 'supplier') {
            const purchases = prev.purchases.filter((p) => p.supplierId === partyId);
            const out = new Map<string, number>();
            for (const purchase of purchases)
              for (const item of purchase.items)
                out.set(item.productId, (out.get(item.productId) ?? 0) + item.qty);
            return {
              ...prev,
              purchases: prev.purchases.filter((p) => p.supplierId !== partyId),
              payments: prev.payments.filter(
                (p) => !(p.party === 'supplier' && p.partyId === partyId),
              ),
              products: prev.products.map((product) => {
                const qty = out.get(product.id) ?? 0;
                return qty ? { ...product, stock: product.stock - qty } : product;
              }),
            };
          }
          return prev;
        }),

      resetOperations: () =>
        setDb((prev) => ({ ...prev, sales: [], purchases: [], returns: [], payments: [] })),

      resetAll: () =>
        setDb((prev) => ({
          ...prev,
          products: [],
          categories: [],
          customers: [],
          suppliers: [],
          marketers: [],
          sales: [],
          purchases: [],
          returns: [],
          payments: [],
        })),

      addSale: (input, newProducts = []) => {
        if (!input.customerId) fail('اختر العميلة');
        if (!input.marketerId) fail('اختر المسوقة');
        if (input.items.length === 0) fail('أضف قطعة واحدة على الأقل');
        const allProducts = [...db.products, ...newProducts];
        ensureStock(input.items, allProducts);

        const marketer =
          db.marketers.find((m) => m.id === input.marketerId) ?? fail('المسوقة غير موجودة');

        const items = input.items.map((line) => {
          const product = allProducts.find((p) => p.id === line.productId) as Product;
          return {
            productId: line.productId,
            qty: line.qty,
            price: line.price,
            cost: product.cost,
            commission: line.commission,
          };
        });

        const gross = items.reduce((sum, item) => sum + item.qty * item.price, 0);
        const discount = Math.min(Math.max(0, input.discount), gross);
        const base = items.reduce((sum, item) => sum + item.qty * item.commission, 0);
        const tier = marketerLevel(db, marketer).tier;
        const bonusRate = TIER_BONUS[tier];
        const bonus = round(base * bonusRate);

        const sale: Sale = {
          id: uid(),
          invoiceNo: `INV-${1000 + db.sales.length + 1}`,
          date: today(),
          customerId: input.customerId,
          marketerId: input.marketerId,
          items,
          discount,
          paid: Math.min(Math.max(0, input.paid), gross - discount),
          commissionTotal: round(base + bonus),
          costTotal: items.reduce((sum, item) => sum + item.qty * item.cost, 0),
          tierBonus: bonus,
          note: input.note,
        };

        const soldStock = (list: Product[]) =>
          list.map((product) => {
            const sold = items
              .filter((item) => item.productId === product.id)
              .reduce((sum, item) => sum + item.qty, 0);
            return sold ? { ...product, stock: product.stock - sold } : product;
          });

        setDb((prev) => ({
          ...prev,
          sales: [sale, ...prev.sales],
          products: [...soldStock(prev.products), ...soldStock(newProducts)],
        }));
        return sale;
      },

      addPurchase: (input, newProducts = [], sellPrices = []) => {
        if (!input.supplierId) fail('اختر المورد');
        if (input.items.length === 0) fail('أضف قطعة واحدة على الأقل');
        const allProducts = [...db.products, ...newProducts];
        const seenP = new Set<string>();
        for (const item of input.items) {
          if (!item.productId) fail('اختر القطعة');
          if (seenP.has(item.productId)) fail('القطعة مكررة في الفاتورة');
          seenP.add(item.productId);
          if (!allProducts.some((p) => p.id === item.productId)) fail('القطعة غير موجودة');
          if (!Number.isInteger(item.qty) || item.qty < 1) fail('الكمية يجب أن تكون أكبر من صفر');
        }
        const total = input.items.reduce((sum, item) => sum + item.qty * item.cost, 0);
        const purchase: Purchase = {
          id: uid(),
          ref: `PUR-${2000 + db.purchases.length + 1}`,
          date: input.date ?? today(),
          supplierId: input.supplierId,
          items: input.items,
          paid: Math.min(Math.max(0, input.paid), total),
        };
        const withPrice = (product: Product) => {
          const next = sellPrices.find((row) => row.productId === product.id);
          return next && next.price > 0 ? { ...product, price: next.price } : product;
        };
        const boughtStock = (list: Product[]) =>
          list.map((product) => {
            const bought = input.items
              .filter((item) => item.productId === product.id)
              .reduce((sum, item) => sum + item.qty, 0);
            return bought ? withPrice({ ...product, stock: product.stock + bought }) : product;
          });

        setDb((prev) => ({
          ...prev,
          purchases: [purchase, ...prev.purchases],
          products: [...boughtStock(prev.products), ...boughtStock(newProducts)],
        }));
        return purchase;
      },

      updateSale: (id, input) => {
        const existing = db.sales.find((sale) => sale.id === id) ?? fail('الفاتورة غير موجودة');
        if (!input.customerId) fail('اختر العميلة');
        if (!input.marketerId) fail('اختر المسوقة');
        if (input.items.length === 0) fail('أضف قطعة واحدة على الأقل');
        const seenS = new Set<string>();
        for (const line of input.items) {
          if (!line.productId) fail('اختر القطعة');
          if (seenS.has(line.productId)) fail('القطعة مكررة في الفاتورة');
          seenS.add(line.productId);
          if (!db.products.some((p) => p.id === line.productId)) fail('القطعة غير موجودة');
          if (!Number.isInteger(line.qty) || line.qty < 1) fail('الكمية يجب أن تكون أكبر من صفر');
        }

        const items = input.items.map((line) => {
          const product = db.products.find((p) => p.id === line.productId) ?? fail('القطعة غير موجودة');
          const before = existing.items
            .filter((item) => item.productId === line.productId)
            .reduce((sum, item) => sum + item.qty, 0);
          if (product.stock + before < line.qty) fail(`المخزون لا يكفي في ${product.name}`);
          return {
            productId: line.productId,
            qty: line.qty,
            price: line.price,
            cost: product.cost,
            commission: line.commission,
          };
        });

        const marketer = db.marketers.find((m) => m.id === input.marketerId) ?? fail('المسوقة غير موجودة');
        const gross = items.reduce((sum, item) => sum + item.qty * item.price, 0);
        const discount = Math.min(Math.max(0, input.discount), gross);
        const base = items.reduce((sum, item) => sum + item.qty * item.commission, 0);
        const bonus = round(base * TIER_BONUS[marketerLevel(db, marketer).tier]);
        const sale: Sale = {
          ...existing,
          customerId: input.customerId,
          marketerId: input.marketerId,
          items,
          discount,
          paid: Math.min(Math.max(0, input.paid), gross - discount),
          commissionTotal: round(base + bonus),
          costTotal: items.reduce((sum, item) => sum + item.qty * item.cost, 0),
          tierBonus: bonus,
          note: input.note,
        };

        setDb((prev) => ({
          ...prev,
          sales: prev.sales.map((row) => (row.id === id ? sale : row)),
          products: prev.products.map((product) => {
            const before = existing.items
              .filter((item) => item.productId === product.id)
              .reduce((sum, item) => sum + item.qty, 0);
            const after = items
              .filter((item) => item.productId === product.id)
              .reduce((sum, item) => sum + item.qty, 0);
            return before === after ? product : { ...product, stock: product.stock + before - after };
          }),
        }));
        return sale;
      },

      updatePurchase: (id, input, sellPrices = []) => {
        const existing =
          db.purchases.find((purchase) => purchase.id === id) ?? fail('الفاتورة غير موجودة');
        if (!input.supplierId) fail('اختر المورد');
        if (input.items.length === 0) fail('أضف قطعة واحدة على الأقل');
        const seenU = new Set<string>();
        for (const item of input.items) {
          if (!item.productId) fail('اختر القطعة');
          if (seenU.has(item.productId)) fail('القطعة مكررة في الفاتورة');
          seenU.add(item.productId);
          if (!db.products.some((p) => p.id === item.productId)) fail('القطعة غير موجودة');
          if (!Number.isInteger(item.qty) || item.qty < 1) fail('الكمية يجب أن تكون أكبر من صفر');
        }
        const total = input.items.reduce((sum, item) => sum + item.qty * item.cost, 0);
        const purchase: Purchase = {
          ...existing,
          date: input.date ?? existing.date,
          supplierId: input.supplierId,
          items: input.items,
          paid: Math.min(Math.max(0, input.paid), total),
        };

        setDb((prev) => ({
          ...prev,
          purchases: prev.purchases.map((row) => (row.id === id ? purchase : row)),
          products: prev.products.map((product) => {
            const before = existing.items
              .filter((item) => item.productId === product.id)
              .reduce((sum, item) => sum + item.qty, 0);
            const after = input.items
              .filter((item) => item.productId === product.id)
              .reduce((sum, item) => sum + item.qty, 0);
            const next = sellPrices.find((row) => row.productId === product.id);
            const priced = next && next.price > 0 ? { ...product, price: next.price } : product;
            return before === after && priced === product
              ? product
              : { ...priced, stock: product.stock - before + after };
          }),
        }));
        return purchase;
      },

      deleteSale: (id) =>
        setDb((prev) => {
          const sale = prev.sales.find((row) => row.id === id);
          if (!sale) return prev;
          return {
            ...prev,
            sales: prev.sales.filter((row) => row.id !== id),
            products: prev.products.map((product) => {
              const back = sale.items
                .filter((item) => item.productId === product.id)
                .reduce((sum, item) => sum + item.qty, 0);
              return back ? { ...product, stock: product.stock + back } : product;
            }),
          };
        }),

      deletePurchase: (id) =>
        setDb((prev) => {
          const purchase = prev.purchases.find((row) => row.id === id);
          if (!purchase) return prev;
          return {
            ...prev,
            purchases: prev.purchases.filter((row) => row.id !== id),
            products: prev.products.map((product) => {
              const out = purchase.items
                .filter((item) => item.productId === product.id)
                .reduce((sum, item) => sum + item.qty, 0);
              return out ? { ...product, stock: product.stock - out } : product;
            }),
          };
        }),

      addReturn: (input) => {
        if (input.items.length === 0) fail('أضف قطعة واحدة على الأقل');
        if (!input.customerId) fail('اختر العميلة');
        checkReturn(input.saleId, input.items);
        const doc: ReturnDoc = {
          id: uid(),
          ref: `RET-${3000 + db.returns.length + 1}`,
          date: today(),
          saleId: input.saleId,
          customerId: input.customerId,
          marketerId: input.marketerId,
          items: input.items,
          refund: input.refund,
          note: input.note,
        };
        setDb((prev) => ({
          ...prev,
          returns: [doc, ...prev.returns],
          products: prev.products.map((product) => {
            const back = input.items
              .filter((item) => item.productId === product.id)
              .reduce((sum, item) => sum + item.qty, 0);
            return back ? { ...product, stock: product.stock + back } : product;
          }),
        }));
        return doc;
      },

      updateReturn: (id, input) => {
        const existing = db.returns.find((doc) => doc.id === id) ?? fail('المرتجع غير موجود');
        if (input.items.length === 0) fail('أضف قطعة واحدة على الأقل');
        if (!input.customerId) fail('اختر العميلة');
        checkReturn(input.saleId ?? existing.saleId, input.items, id);
        const doc: ReturnDoc = {
          ...existing,
          saleId: input.saleId ?? existing.saleId,
          customerId: input.customerId,
          marketerId: input.marketerId,
          items: input.items,
          refund: input.refund,
          note: input.note,
        };
        setDb((prev) => {
          const before = prev.returns.find((row) => row.id === id) ?? existing;
          return {
            ...prev,
            returns: prev.returns.map((row) => (row.id === id ? doc : row)),
            /* Only the difference moves: the stock already holds the old qty. */
            products: prev.products.map((product) => {
              const was = before.items
                .filter((item) => item.productId === product.id)
                .reduce((sum, item) => sum + item.qty, 0);
              const now = input.items
                .filter((item) => item.productId === product.id)
                .reduce((sum, item) => sum + item.qty, 0);
              return was === now ? product : { ...product, stock: product.stock - was + now };
            }),
          };
        });
        return doc;
      },

      /* Deleting a return takes its pieces back out of the stock. */
      deleteReturn: (id) =>
        setDb((prev) => {
          const doc = prev.returns.find((row) => row.id === id);
          if (!doc) return prev;
          return {
            ...prev,
            returns: prev.returns.filter((row) => row.id !== id),
            products: prev.products.map((product) => {
              const back = doc.items
                .filter((item) => item.productId === product.id)
                .reduce((sum, item) => sum + item.qty, 0);
              return back ? { ...product, stock: product.stock - back } : product;
            }),
          };
        }),

      addPayment: (input) => {
        if (input.amount <= 0) fail('المبلغ يجب أن يكون أكبر من صفر');
        const payment: Payment = { id: uid(), date: today(), ...input };
        setDb((prev) => ({ ...prev, payments: [payment, ...prev.payments] }));
        return payment;
      },

      updatePayment: (id, input) => {
        if (input.amount <= 0) fail('المبلغ يجب أن يكون أكبر من صفر');
        setDb((prev) => ({
          ...prev,
          payments: prev.payments.map((payment) =>
            payment.id === id ? { ...payment, ...input } : payment,
          ),
        }));
      },

      addAccount: (account) => {
        if (db.accounts.some((a) => a.email.toLowerCase() === account.email.toLowerCase()))
          fail('هذا البريد مستخدم بالفعل');
        setDb((prev) => ({
          ...prev,
          accounts: [...prev.accounts, { ...account, id: account.id || uid() }],
        }));
      },

      deleteAccount: (id) =>
        setDb((prev) => ({
          ...prev,
          accounts: prev.accounts.filter((account) => account.id !== id || account.role === 'merchant'),
        })),

      updateSettings: (settings) => setDb((prev) => ({ ...prev, settings })),

      replaceDatabase: (next) => setDb(next),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    db,
    session,
    cloudStatus,
    cloudEmail,
    shopCode,
    syncing,
    cloudError,
    membership,
    userId,
    blocked,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) throw new Error('useStore must be used inside StoreProvider');
  return context;
}

/** Convenience for pages that only need the data and its money helpers. */
export function useSaleSum(sale: Sale) {
  return saleTotal(sale);
}

export function useReturnSum(doc: ReturnDoc) {
  return returnTotal(doc);
}
