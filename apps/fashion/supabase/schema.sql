-- =====================================================================
--  دار الأناقة — جداول Supabase
--  طريقة التنفيذ: Supabase > SQL Editor > New query > الصقي الملف > Run
--  الملف آمن للتشغيل أكثر من مرة.
-- =====================================================================

create extension if not exists pgcrypto;

-- 1) المتاجر: صف واحد لكل متجر، وفيه كود الانضمام
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'متجري',
  code text not null unique
    default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_at timestamptz not null default now()
);

-- 2) أعضاء المتجر: يربط حساب الدخول بالمتجر والدور
create table if not exists public.shop_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  email text,
  role text not null default 'agent' check (role in ('merchant', 'marketer', 'agent')),
  marketer_id text,
  name text,
  created_at timestamptz not null default now()
);

create index if not exists shop_members_shop_idx on public.shop_members (shop_id);

-- 3) بيانات المتجر كاملة (قطع، مبيعات، مشتريات، مرتجعات، ديون، حسابات)
create table if not exists public.shop_state (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- 4) دالة مساعدة تمنع تكرار الصلاحيات
create or replace function public.is_shop_member(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.shop_members
    where user_id = auth.uid() and shop_id = target
  );
$$;

-- 5) الصلاحيات (RLS): كل عضو يرى متجره فقط
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.shop_state enable row level security;

drop policy if exists "shops read for members" on public.shops;
create policy "shops read for members" on public.shops
  for select to authenticated using (public.is_shop_member(id));

drop policy if exists "members read own shop" on public.shop_members;
create policy "members read own shop" on public.shop_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_shop_member(shop_id));

drop policy if exists "state read for members" on public.shop_state;
create policy "state read for members" on public.shop_state
  for select to authenticated using (public.is_shop_member(shop_id));

drop policy if exists "state insert for members" on public.shop_state;
create policy "state insert for members" on public.shop_state
  for insert to authenticated with check (public.is_shop_member(shop_id));

drop policy if exists "state update for members" on public.shop_state;
create policy "state update for members" on public.shop_state
  for update to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

-- 6) إنشاء متجر جديد: أول دخول. يرفع بيانات الجهاز الحالية ويجعل صاحب الحساب تاجرة
create or replace function public.create_shop(p_state jsonb, p_name text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_shop uuid;
  v_code text;
  v_accounts jsonb;
  v_shop_name text := coalesce(nullif(trim(p_name), ''), 'متجري');
  v_email text := lower(coalesce(nullif(trim(p_email), ''), auth.jwt() ->> 'email', ''));
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  if exists (select 1 from public.shop_members where user_id = v_uid) then
    raise exception 'هذا الحساب مرتبط بمتجر بالفعل';
  end if;

  v_accounts := coalesce(p_state -> 'accounts', '[]'::jsonb);

  if exists (
    select 1 from jsonb_array_elements(v_accounts) as a
    where lower(a ->> 'email') = v_email
  ) then
    v_accounts := (
      select jsonb_agg(
        case
          when lower(a ->> 'email') = v_email then a || jsonb_build_object('role', 'merchant')
          else a
        end
        order by ordinality
      )
      from jsonb_array_elements(v_accounts) with ordinality as t(a, ordinality)
    );
  else
    v_accounts := v_accounts || jsonb_build_object(
      'id', replace(v_uid::text, '-', ''),
      'name', v_shop_name,
      'email', v_email,
      'password', '',
      'role', 'merchant'
    );
  end if;

  insert into public.shops (name) values (v_shop_name)
  returning id, code into v_shop, v_code;

  insert into public.shop_state (shop_id, data, updated_by)
  values (v_shop, p_state || jsonb_build_object('accounts', v_accounts), v_uid);

  insert into public.shop_members (user_id, shop_id, email, role, name)
  values (v_uid, v_shop, v_email, 'merchant', v_shop_name);

  return jsonb_build_object('shop_id', v_shop, 'code', v_code);
end;
$$;

-- 7) الانضمام بكود المتجر. الدور يُقرأ من قائمة الحسابات داخل بيانات المتجر
create or replace function public.join_shop(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_shop_id uuid;
  v_account jsonb;
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  if exists (select 1 from public.shop_members where user_id = v_uid) then
    raise exception 'هذا الحساب مرتبط بمتجر بالفعل';
  end if;

  select id into v_shop_id from public.shops where code = upper(trim(p_code));
  if v_shop_id is null then
    raise exception 'كود المتجر غير صحيح';
  end if;

  select a into v_account
  from public.shop_state s,
       jsonb_array_elements(s.data -> 'accounts') as a
  where s.shop_id = v_shop_id
    and lower(a ->> 'email') = v_email
  limit 1;

  if v_account is null then
    raise exception 'هذا البريد غير مضاف في حسابات المتجر. اطلبي من التاجرة إضافته في صفحة المستخدمين';
  end if;

  insert into public.shop_members (user_id, shop_id, email, role, marketer_id, name)
  values (
    v_uid,
    v_shop_id,
    v_email,
    coalesce(v_account ->> 'role', 'agent'),
    nullif(v_account ->> 'marketerId', ''),
    v_account ->> 'name'
  );

  return jsonb_build_object(
    'shop_id', v_shop_id,
    'role', coalesce(v_account ->> 'role', 'agent'),
    'marketer_id', nullif(v_account ->> 'marketerId', ''),
    'name', v_account ->> 'name'
  );
end;
$$;

grant select, insert, update on public.shops, public.shop_members, public.shop_state to authenticated;
revoke all on function public.create_shop(jsonb, text, text) from public;
revoke all on function public.join_shop(text) from public;
grant execute on function public.create_shop(jsonb, text, text) to authenticated;
grant execute on function public.join_shop(text) to authenticated;
