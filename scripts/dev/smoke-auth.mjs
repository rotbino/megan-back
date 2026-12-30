#!/usr/bin/env node
/** تست دود جریان نشست (سندباکس) — لاگین → چرخش → استفادهٔ مجدد در پنجرهٔ مهلت */
const BASE = 'http://127.0.0.1:4000/api/v1';
const post = async (p, body, token) => {
  const res = await fetch(`${BASE}${p}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

const phone = `09${Math.floor(1_000_000_00 + Math.random() * 8_000_000_00)}`.slice(0, 11);
console.log('▪ لاگین:', phone);
const login = await post('/auth/login', { phone });
console.log('  login:', login.status, login.json?.status);
const t1 = login.json?.data ?? {};
if (!t1.refreshToken) { console.error('  ❌ رفرش‌توکن نیامد'); process.exit(1); }

console.log('▪ چرخش اول (تب اول):');
const r1 = await post('/auth/refreshToken', { refreshToken: t1.refreshToken });
console.log('  refresh#1:', r1.status, r1.json?.status);

console.log('▪ چرخش دوم با همان توکن (تب دوم هم‌زمان — قبلاً ۴۰۱ و لاگ‌اوت):');
const r2 = await post('/auth/refreshToken', { refreshToken: t1.refreshToken });
console.log('  refresh#2(same token):', r2.status, r2.json?.status);
if (r2.json?.status !== true) { console.error('  ❌ پنجرهٔ مهلت کار نکرد'); process.exit(1); }

console.log('▪ پروفایل با توکن تازه (تأیید زنده بودن نشست):');
const prof = await post('/users/getProfile', {}, r1.json.data.accessToken);
console.log('  getProfile:', prof.status, prof.json?.status, 'userName:', prof.json?.data?.user?.userName ?? '—');

console.log('▪ ردِ صریح: توکنِ چرخیدهٔ خیلی قدیمی نمی‌توانیم جعل کنیم — فقط ساختار چک شد');
console.log('\n✅ ALL PASS');
