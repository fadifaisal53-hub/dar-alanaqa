const url = 'https://hqxchhbbkhhnvrppsoxu.supabase.co';
const key = 'sb_publishable_dIwdupOzUcEFSqizaE0bsw_p3_Dngil';
const h = { apikey: key, Authorization: `Bearer ${key}` };

async function main() {
  // 1) REST + tables
  for (const t of ['shop_state', 'shops', 'shop_members']) {
    const r = await fetch(`${url}/rest/v1/${t}?select=*&limit=1`, { headers: h });
    const body = (await r.text()).slice(0, 160);
    console.log(t, r.status, body);
  }
  // 2) RPCs exist?
  for (const fn of ['create_shop', 'join_shop']) {
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'application/json' },
      body: JSON.stringify(fn === 'create_shop' ? { p_state: {}, p_name: 'x', p_email: 'x' } : { p_code: 'X' }),
    });
    console.log(fn, r.status, (await r.text()).slice(0, 160));
  }
  // 3) Auth reachable?
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'probe@example.com', password: 'not-a-real-password' }),
  });
  console.log('auth', r.status, (await r.text()).slice(0, 160));
}
main().catch((e) => console.log('ERR', e.message));
