import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database, Role } from './types';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/** Cloud mode is on only when both keys exist in the .env file. */
export const cloudEnabled = Boolean(url && anonKey);

/** Where Supabase sends the user back after Google login. Must be in the redirect list. */
export const authRedirect =
  (import.meta.env.VITE_APP_URL as string | undefined)?.trim().replace(/\/$/, '') ||
  window.location.origin;

export const supabase: SupabaseClient | null = cloudEnabled
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

/** Every caller checks cloudEnabled first, so the client exists here. */
const client = () => supabase as SupabaseClient;

/** Google login needs the provider switched on in the Supabase dashboard. */
export async function googleEnabled(): Promise<boolean> {
  if (!url || !anonKey) return false;
  try {
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
    if (!response.ok) return false;
    const data = (await response.json()) as { external?: { google?: boolean } };
    return Boolean(data.external?.google);
  } catch {
    return false;
  }
}

/** Sends the reset link from Supabase to the user mailbox. */
export async function sendResetEmail(email: string): Promise<string | null> {
  const { error } = await client().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: authRedirect,
  });
  return error ? arabicAuthError(error.message) : null;
}

/** Called after the reset link opens the app, while the recovery session is live. */
export async function saveNewPassword(password: string): Promise<string | null> {
  const { error } = await client().auth.updateUser({ password });
  return error ? arabicAuthError(error.message) : null;
}

export interface Membership {
  shopId: string;
  role: Role;
  marketerId: string | null;
  name: string | null;
}

export interface ShopResult {
  shopId?: string;
  code?: string;
  membership?: Membership;
  error?: string;
}

export function arabicAuthError(message: string): string {
  const text = message.toLowerCase();
  if (text.includes('invalid login credentials')) return 'البريد أو كلمة المرور غير صحيحة';
  if (text.includes('email not confirmed')) return 'البريد غير مؤكد. افتحي رسالة التأكيد في بريدك أولاً';
  if (text.includes('user already registered')) return 'هذا البريد مسجل بالفعل. سجّلي الدخول بدلاً من إنشاء حساب';
  if (text.includes('password should be at least')) return 'كلمة المرور قصيرة. استخدمي ٦ أحرف أو أكثر';
  if (text.includes('provider is not enabled')) return 'تسجيل الدخول بجوجل غير مفعّل في إعدادات Supabase';
  if (text.includes('unable to validate email') || text.includes('invalid email'))
    return 'البريد الإلكتروني غير صحيح';
  if (text.includes('rate limit') || text.includes('too many'))
    return 'محاولات كثيرة. انتظري دقيقة ثم أعيدي المحاولة';
  return message;
}

/** Cloud login is handled by Supabase, so account passwords never go to the cloud. */
export function withoutPasswords(state: Database): Database {
  return {
    ...state,
    accounts: (state.accounts ?? []).map((account) => ({ ...account, password: '' })),
  };
}

const validState = (data: unknown): Database | null => {
  const parsed = data as Database | null;
  if (parsed && parsed.version === 1 && Array.isArray(parsed.products) && Array.isArray(parsed.sales))
    return parsed;
  return null;
};

export async function getMembership(userId: string): Promise<Membership | null> {
  const { data, error } = await client()
    .from('shop_members')
    .select('shop_id, role, marketer_id, name')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    shopId: data.shop_id as string,
    role: (data.role as Role) ?? 'agent',
    marketerId: (data.marketer_id as string | null) ?? null,
    name: (data.name as string | null) ?? null,
  };
}

export interface ShopStateResult {
  state: Database | null;
  error: string | null;
}

export async function loadShopState(shopId: string): Promise<ShopStateResult> {
  const { data, error } = await client()
    .from('shop_state')
    .select('data')
    .eq('shop_id', shopId)
    .maybeSingle();
  if (error) return { state: null, error: error.message };
  if (!data) return { state: null, error: null };
  const parsed = validState(data.data);
  return {
    state: parsed,
    error: parsed ? null : 'لم نستطع قراءة بيانات المتجر من السحابة',
  };
}

export async function saveShopState(
  shopId: string,
  state: Database,
  userId: string | null,
): Promise<string | null> {
  const { error } = await client().from('shop_state').upsert({
    shop_id: shopId,
    data: withoutPasswords(state),
    updated_at: new Date().toISOString(),
    updated_by: userId,
  });
  return error ? error.message : null;
}

export async function getShopCode(shopId: string): Promise<string | null> {
  const { data } = await client().from('shops').select('code').eq('id', shopId).maybeSingle();
  return (data?.code as string | undefined) ?? null;
}

export async function createShopRemote(
  state: Database,
  name: string,
  email: string,
): Promise<ShopResult> {
  const { data, error } = await client().rpc('create_shop', {
    p_state: withoutPasswords(state),
    p_name: name,
    p_email: email,
  });
  if (error) return { error: error.message };
  const result = data as { shop_id?: string; code?: string } | null;
  if (!result?.shop_id) return { error: 'تعذر إنشاء المتجر' };
  return { shopId: result.shop_id, code: result.code };
}

export async function joinShopRemote(code: string): Promise<ShopResult> {
  const { data, error } = await client().rpc('join_shop', { p_code: code.trim() });
  if (error) return { error: error.message };
  const result = data as {
    shop_id?: string;
    role?: Role;
    marketer_id?: string | null;
    name?: string | null;
  } | null;
  if (!result?.shop_id) return { error: 'كود المتجر غير صحيح' };
  return {
    shopId: result.shop_id,
    membership: {
      shopId: result.shop_id,
      role: result.role ?? 'agent',
      marketerId: result.marketer_id ?? null,
      name: result.name ?? null,
    },
  };
}

export async function signOutCloud(): Promise<void> {
  await supabase?.auth.signOut();
}
