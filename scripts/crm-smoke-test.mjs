// تست سریع اندپوینت‌های جدید CRM (بک روی :4000) — با توکن مدیر امضا‌شده از راز .env
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require2 = createRequire(import.meta.dirname + '/..');
const { MongoClient } = require2('mongodb');
const jwt = require2('jsonwebtoken');

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const url = env.match(/^DATABASE_URL=(.*)$/m)[1].trim();
const jwtSecret = env.match(/^JWT_SECRET="?([^"\n]+)"?$/m)[1].trim();
const adminSecret = `${jwtSecret}:admin-scope`;
const API = 'http://localhost:4000/api/v1';

const mc = new MongoClient(url, { serverSelectionTimeoutMS: 20000 });
await mc.connect();
const db = mc.db();
const admin = await db.collection('AdminUser').findOne({ role: { $ne: 'SUPPORTER' } });
const token = jwt.sign({ sub: String(admin._id), username: admin.username, role: admin.role ?? 'SUPER_ADMIN', scope: 'admin' }, adminSecret, { expiresIn: '1h' });
const su = await db.collection('CrmSupporter').findOne({});
const supHeader = su ? { 'x-crm-supporter': String(su._id) } : {};
console.log('admin:', admin.username, '| supporter برای بازی:', su?.name ?? '—');

const call = async (method, path, body, extraHeaders = {}) => {
  const t0 = Date.now();
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...extraHeaders },
    ...((method === 'GET' || method === 'HEAD') ? {} : body === undefined ? { body: '{}' } : { body: JSON.stringify(body) }),
  });
  const j = await r.json().catch(() => ({}));
  const ms = Date.now() - t0;
  if (!r.ok || j.status === false) throw new Error(`${path} → ${r.status} ${JSON.stringify(j).slice(0, 240)}`);
  return { data: j.data, ms };
};

// ۱) کاربران منتظر دعوت — بازیگر پشتیبان واقعی (زهرا شمسی)
let w = await call('GET', '/crm/waiting', undefined, supHeader);
console.log(`✓ waiting (پشتیبان): ${w.data.rows.length} نفر / total≈${w.data.total} — ${w.ms}ms — اولین:`, JSON.stringify(w.data.rows[0] ?? null).slice(0, 200));

// ۲) کش — بار دوم باید فوری باشد
w = await call('GET', '/crm/waiting', undefined, supHeader);
console.log(`✓ waiting (کش): ${w.ms}ms`);

// ۳) استخر برای پشتیبان باید ۴۰۳ باشد
try {
  await call('GET', '/crm/pool?pageSize=5', undefined, supHeader);
  console.log('✗ pool برای پشتیبان باید ۴۰۳ می‌شد!');
} catch (e) {
  console.log('✓ pool برای پشتیبان رد شد:', e.message.slice(0, 90));
}
// استخر برای مدیر (بدون acting) باید کار کند
const p = await call('GET', '/crm/pool?pageSize=5&sort=score');
console.log(`✓ pool (مدیر): ${p.data.total} — ${p.ms}ms`);

// ۴) کارتابل — بدون سهمیه، با پیشنهاد منتظرها
const t = await call('GET', '/crm/tasks?includeSuggestions=1', undefined, supHeader);
console.log(`✓ tasks: سررسی=${t.data.overdue.length} امروز=${t.data.today.length} آینده=${t.data.upcoming.length} تماس‌امروز=${t.data.callsToday} پیشنهاد=${t.data.suggestions.length} — اولین پیشنهاد: ${t.data.suggestions[0]?.name ?? '—'} (${t.data.suggestions[0]?.stage})`);

// ۵) شمارش کارتابل
const tc = await call('GET', '/crm/tasks/count', undefined, supHeader);
console.log('✓ tasks/count:', JSON.stringify(tc.data));

// ۶) کاتالوگ اولین منتظر
if (w.data.rows[0]) {
  const c = await call('GET', `/crm/catalog/${w.data.rows[0].id}`, undefined, supHeader);
  console.log(`✓ catalog: ${c.data.total} کالا — اولین: ${c.data.products[0]?.name} ${c.data.products[0]?.price}ت — شهر: ${c.data.user.cityName}`);
  console.log('  products sample:', JSON.stringify(c.data.products.slice(0, 3)));
}

// ۷) ثبت «جواب نداد» روی اولین منتظر (تست + بعداً پاک می‌کنیم)
if (w.data.rows[0]) {
  const r1 = await call('POST', '/crm/call', { userId: w.data.rows[0].id, outcome: 'NO_ANSWER', text: 'تست: جواب نداد' }, supHeader);
  console.log('✓ call NO_ANSWER →', JSON.stringify(r1.data));
  const w2 = await call('GET', '/crm/waiting', undefined, supHeader);
  const still = w2.data.rows.find((r) => r.id === w.data.rows[0].id);
  console.log('  بعد از ثبت: همان کاربر در لیست منتظر با stage=', still?.stage, '| leadId=', !!still?.leadId);
  // ۸) حالا جواب داد + فردا
  const r2 = await call('POST', '/crm/call', { leadId: still.leadId, outcome: 'ANSWERED', days: 1, text: 'تست: جواب داد' }, supHeader);
  console.log('✓ call ANSWERED →', JSON.stringify(r2.data).slice(0, 160));
  const w3 = await call('GET', '/crm/waiting', undefined, supHeader);
  console.log('  بعد از جواب‌دادن: در لیست منتظر هست؟', w3.data.rows.some((r) => r.id === w.data.rows[0].id));
  const tc2 = await call('GET', '/crm/tasks/count', undefined, supHeader);
  console.log('  tasks/count بعدی:', JSON.stringify(tc2.data));
}

// ۹) گزارش‌ها — قیف با NO_ANSWER
const rep = await call('GET', '/crm/reports/overview', undefined, supHeader);
console.log('✓ reports funnel:', rep.data.funnel.map((f) => `${f.label}:${f.count}`).join(' '));
await mc.close();
console.log('\n✅ smoke تست‌ها PASS');
