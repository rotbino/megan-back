#!/usr/bin/env node
/**
 * بوت کامل dist + تست سرتاسری جستجو (۳۱-۱۲) — درس طلایی ۲۸-۱۲:
 * «تست‌های new-دستی DI بوت را نمی‌بینند ⇒ بوت کامل dist پیش از پوش الزامی».
 * بک‌اند واقعی با مونگوی درون‌حافظه‌ای بالا می‌آید، یک آگهی با عنوان باگِ مالک
 * seed می‌شود و همان عبارتی که روی پروداکشن صفر می‌داد از HTTP زده می‌شود.
 */
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const DB = 'boot_search';
const PORT = 4173;

console.log('▪ مونگوی درون‌حافظه‌ای…');
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, dbName: DB } });
const uri = mongo.getUri(DB);

const env = {
  ...process.env,
  DATABASE_URL: uri,
  PORT: String(PORT),
  HOST: '127.0.0.1',
  STORAGE_DRIVER: 'local',
  STORAGE_DUAL_ARVAN: 'false',
  APP_PROFILE: '',
  JWT_SECRET: 'boot-smoke-secret',
  NODE_ENV: 'production',
};
const child = spawn(process.execPath, ['dist/main.js'], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
  cwd: process.cwd(),
});
let log = '';
child.stdout.on('data', (d) => (log += d));
child.stderr.on('data', (d) => (log += d));

try {
  // انتظار برای بالا آمدن
  let up = false;
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/api/v1/health`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) { up = true; break; }
    } catch { /* هنوز بالا نیامده */ }
    if (child.exitCode != null) break;
  }
  if (!up) throw new Error('بک‌آند بالا نیامد:\n' + log.slice(-2000));

  // seed با همان _id عددی و فیلدهای خام پروداکشن
  const { MongoClient } = await import('mongodb');
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(DB);
  await db.collection('Product').insertOne({
    _id: 341850,
    product_name: 'کابل 3در 6 مفتولی افق البرز',
    slug: 'kabel-341850',
    description: '',
    category_id: 922,
    sub_category_id: 982,
    unit: 'عدد',
    stock: 330,
    min_sale_price: 850000,
    min_sale_amount: 330,
    status: 'confirmed',
    owner_paused: false,
    is_ladder: false,
    is_elevated: false,
    price_validity_days: 15,
    price_updated_at: new Date(),
    view_count: 0,
    user_id: '507f1f77bcf86cd799439011',
    created_at: new Date(),
    updated_at: new Date(),
  });
  await db.collection('Category').insertOne({
    _id: 982,
    category_name: 'کابل',
    slug: 'cable',
    unit: 'عدد',
    min: 1,
    parent_id: 922,
    score: 0,
  });
  await client.close();

  let pass = 0, fail = 0;
  const check = (label, ok, extra = '') => {
    console.log(`${ok ? '✓' : '✗'} ${label}${extra ? ` — ${extra}` : ''}`);
    ok ? pass++ : fail++;
  };

  const api = async (path, body) => {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/v1/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    return r.json();
  };

  // ۱) باگ مالک از HTTP واقعی
  const res1 = await api('catalog/v2/getList', { search: 'قیمت کابل 3در 6 مفتولی افق البرز', page: 1, perPage: 24 });
  const items1 = res1?.data?.items ?? [];
  check('عبارت باگ مالک از HTTP → همان آگهی', items1.length === 1 && items1[0].id === 341850,
    `total=${res1?.data?.total}`);

  // ۲) رقم فارسی
  const res2 = await api('catalog/v2/getList', { search: 'کابل ۳در 6', page: 1, perPage: 24 });
  check('رقم فارسی از HTTP', (res2?.data?.items ?? []).some((i) => i.id === 341850),
    `total=${res2?.data?.total}`);

  // ۳) توکن پراکنده
  const res3 = await api('catalog/v2/getList', { search: 'کابل افق البرز', page: 1, perPage: 24 });
  check('توکن پراکنده از HTTP', (res3?.data?.items ?? []).some((i) => i.id === 341850),
    `total=${res3?.data?.total}`);

  // ۴) بی‌ربط → صفر صادقانه (بدون خطا)
  const res4 = await api('catalog/v2/getList', { search: 'پسته اکبری محلات', page: 1, perPage: 24 });
  check('بی‌ربط → صفر بدون خطا', res4?.data?.total === 0, `total=${res4?.data?.total}`);

  // ۵) L2 دسته‌ای: فقط «کابل» (توکن دیگرش در هیچ نامی نیست) → دستهٔ کابل می‌آید
  const res5 = await api('catalog/v2/getList', { search: 'کابل زگزاگ مهندسی', page: 1, perPage: 24 });
  check('L2 گسترده (کابل + واژهٔ غایب) → آگهیِ دستهٔ کابل', (res5?.data?.items ?? []).some((i) => i.id === 341850),
    `total=${res5?.data?.total}`);

  // ۶) پیشنهادها — همان چیزی که هدر کاربر نشان می‌دهد
  const res6 = await api('products/searchSuggestions', { typedText: 'کابل 3در' });
  check('پیشنهادها آگهی را پیشنهاد می‌دهند', Array.isArray(res6?.data) && res6.data.some((s) => String(s).includes('کابل 3در 6 مفتولی')),
    JSON.stringify(res6?.data));

  // ۷) پیشنهاد پیشنهاد-شونده باید خودش قابل جستجو باشد (باگ اصلی)
  const sug = (res6?.data ?? []).find((s) => String(s).includes('قیمت'));
  if (sug) {
    const res7 = await api('catalog/v2/getList', { search: sug, page: 1, perPage: 24 });
    check('جستجوی خودِ پیشنهاد → نتیجه دارد', (res7?.data?.items ?? []).length > 0, `«${sug}» total=${res7?.data?.total}`);
  } else {
    console.log('— پیشنهاد «قیمت …» ساخته نشد؛ سنجهٔ ۷ رد شد');
    check('جستجوی خودِ پیشنهاد → نتیجه دارد', false);
  }

  console.log(`\n════ نتیجه: ${pass} PASS / ${fail} FAIL ════`);
  process.exitCode = fail > 0 ? 1 : 0;
} catch (e) {
  console.error('✗ خطا:', e.message);
  process.exitCode = 1;
} finally {
  child.kill('SIGKILL');
  await sleep(500);
  await mongo.stop().catch(() => {});
  process.exit(process.exitCode ?? 0);
}
