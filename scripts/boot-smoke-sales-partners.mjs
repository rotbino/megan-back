#!/usr/bin/env node
/**
 * بوت کامل dist + تست سرتاسری «همکار فروش» (۳۱-۱۲) — درس طلایی ۲۸-۱۲:
 * «تست‌های new-دستی DI بوت را نمی‌بینند ⇒ بوت کامل dist پیش از پوش الزامی».
 *
 * سناریوی کامل نقش سوم آیمچ روی مونگوی درون‌حافظه‌ای:
 *  ۱) پروفایل همکار قبل از ثبت‌نام → null؛ ثبت‌نام با صنف/شهر → building
 *  ۲) آستانهٔ ۱۰ عضو: ۹ ذخیره‌کننده → هنوز در لیست نیست؛ دهمین → درج می‌شود
 *  ۳) جستجوی توکنی: صنف / شهر / هر دو / بی‌ربطِ صادقانه (صفر) / حروف عربی
 *  ۴) پروفایل: اعضا (نام کسب‌وکار، بدون شماره تماس — حریم خصوصی)، عضو فعال
 *     (استعلام‌زننده)، امتیاز نظرات، سورت لیست با شبکهٔ بزرگ‌تر
 *  ۵) پیشنهاد همکاری: ارسال فروشنده، ضدتکرار (۴۰۹)، خود-پیشنهاد (۴۰۰)،
 *     بج در انتظار، قبول توسط همکار، پاسخ دوباره (۴۰۹)، پاسخ غیرمالک (۴۰۴)
 *
 * درس ۳۰-۱۲: _idهای سید باید ObjectId واقعی باشند نه رشته — فیلتر پرایسما
 * روی id هیچ‌وقت رشته را مچ نمی‌کند (گارد ۴۰۱ می‌داد).
 */
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { ObjectId } from 'mongodb';

const DB = 'boot_sales_partners';
const PORT = 4177;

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
  JWT_SECRET: 'boot-smoke-secret-123456',
  OTP_FIXED_CODE: '1234',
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

  // ─── seed خام (نام‌های مپ‌شدهٔ مونگو — عین پروداکشن) ────────────────────
  const { MongoClient } = await import('mongodb');
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(DB);
  const now = new Date();

  const userDoc = (o) => ({
    _id: o._id, // ⚠️ ObjectId واقعی — نه رشته (درس ۳۰-۱۲)
    phone: o.phone,
    password_hash: null,
    password_is_temp: false,
    user_name: o.userName,
    first_name: o.firstName,
    last_name: o.lastName,
    sex: null,
    role: 'USER',
    is_verified: !!o.isVerified,
    b_verified: false,
    mobile_verified: true,
    products_hidden: false,
    is_buyer: o.isBuyer ?? true,
    is_seller: o.isSeller ?? false,
    is_active: true,
    wallet_balance: 0,
    city_id: o.cityId ?? null,
    province_id: null,
    allow_calls: true,
    profile: o.profile ?? null,
    failed_import: false,
    active_pakage_type: 0,
    created_at: o.createdAt ?? now,
    updated_at: now,
  });

  // شهر همدان برای join نام شهر
  await db.collection('Location').insertOne({
    _id: 'city:777',
    buskool_id: 777,
    type: 'city',
    parent_id: 'province:8',
    name: 'همدان',
    en_name: null,
    latitude: null,
    longitude: null,
    is_active: true,
  });

  // مریم — همکار فروش آینده (شبکه: لوازم آرایشی، شهرها: همدان/ملایر)
  const maryamId = new ObjectId();
  await db.collection('User').insertOne(
    userDoc({
      _id: maryamId,
      phone: '09120000001',
      userName: 'maryamhmd',
      firstName: 'مریم',
      lastName: 'احمدی',
      isVerified: true,
      isSeller: true,
      isBuyer: false,
      cityId: 777,
      profile: { companyName: 'پخشیه مریم', businessCategory: 'لوازم آرایشی' },
      createdAt: new Date('2023-06-01'),
    }),
  );
  const maryamCatalogId = new ObjectId();
  await db.collection('UserCatalog').insertOne({
    _id: maryamCatalogId,
    user_id: maryamId,
    catalog_id: null,
    brand_name: null,
    brand_icon: null,
    created_at: now,
    updated_at: now,
  });

  // ۱۲ خریدار (ذخیره‌کننده‌های آینده) — اولی استعلام‌زننده، دومی نظردهنده
  const buyers = [];
  for (let i = 0; i < 12; i++) {
    const id = new ObjectId();
    await db.collection('User').insertOne(
      userDoc({
        _id: id,
        phone: `0935${String(1000000 + i)}`,
        userName: `buyer${i}`,
        firstName: `خریدار${i}`,
        lastName: 'تستی',
        cityId: 777,
        profile: i === 0 ? { companyName: 'آرایشی رز', businessCategory: 'لوازم آرایشی' } : null,
      }),
    );
    buyers.push(id);
  }
  await db.collection('CatalogInquiry').insertOne({
    _id: new ObjectId(),
    seller_id: maryamId,
    buyer_id: buyers[0],
    note: 'استعلام تست',
    status: 'new',
    thread_id: null,
    created_at: now,
    updated_at: now,
  });
  await db.collection('SellerReview').insertOne({
    _id: new ObjectId(),
    seller_id: maryamId,
    author_id: buyers[1],
    rating: 5,
    text: 'همکاری بی‌نقص.',
    status: 'approved',
    created_at: now,
    updated_at: now,
  });

  // فروشندهٔ پیشنهاددهنده
  const sellerUserId = new ObjectId();
  await db.collection('User').insertOne(
    userDoc({
      _id: sellerUserId,
      phone: '09120000099',
      userName: 'yascos',
      firstName: 'یاسر',
      lastName: 'کریمی',
      isSeller: true,
      isBuyer: false,
      cityId: 777,
      profile: { companyName: 'تولیدی یاس' },
    }),
  );

  /** عضو شدن خریدار i در شبکه — از همان API واقعی «ذخیرهٔ کاتالوگ» (تست سرتاسری
   *  با کش‌شکنی لیست همکاران — عین مسیر پروداکشن) */
  const addSaver = async (i, catalogUserName) => {
    const token = await login(`0935${String(1000000 + i)}`);
    const r = await api('catalog/toggleSave', { userName: catalogUserName }, token);
    if (r.json?.data?.saved !== true) throw new Error(`ذخیرهٔ کاتالوگ خریدار ${i} نشد: ${JSON.stringify(r.json)}`);
  };

  let pass = 0, fail = 0;
  const check = (label, ok, extra = '') => {
    console.log(`${ok ? '✓' : '✗'} ${label}${extra ? ` — ${extra}` : ''}`);
    ok ? pass++ : fail++;
  };

  const api = async (path, body, token) => {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/v1/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(30_000),
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  const login = async (phone) => {
    // آهنگ لاگین — کنترلر auth سخت‌گیر است (۱۵/min)؛ ۴.۳ث فاصله یعنی ≤۱۴/min
    await sleep(4_300);
    await api('auth/sendOtp', { phone });
    const v = await api('auth/verifyOtp', { phone, code: '1234' });
    if (!v.json?.data?.accessToken) throw new Error(`لاگین ${phone} نشد: ${JSON.stringify(v.json)}`);
    return v.json.data.accessToken;
  };

  // ─── ۱) قبل از ثبت‌نام ─────────────────────────────────────────────────
  const pre = await api('sales-partners/getProfile', { userName: 'maryamhmd' });
  check('پروفایل پیش از ثبت‌نام → null (فرانت ۴۰۴)', pre.json?.data === null);

  const maryamToken = await login('09120000001');
  check('ورود همکار با OTP', !!maryamToken);

  const my0 = await api('sales-partners/getMyProfile', {}, maryamToken);
  check('وضعیت من: ثبت‌نشده', my0.json?.data?.registered === false && my0.json?.data?.listed === false,
    `followers=${my0.json?.data?.followers}`);

  const empty = await api('sales-partners/getList', {});
  check('لیست با هیچ همکاری → خالی', (empty.json?.data?.items ?? []).length === 0);

  // ─── ۲) ثبت‌نام + آستانهٔ ۱۰ عضو ────────────────────────────────────────
  const reg = await api('sales-partners/saveMyProfile', {
    specialties: ['لوازم آرایشی', 'شوینده و بهداشتی'],
    cities: ['همدان', 'ملایر'],
    description: 'شبکهٔ خرده‌فروشان لوازم آرایشی همدان؛ سه سال سابقه پخش.',
  }, maryamToken);
  check('ثبت‌نام همکار فروش → building', reg.json?.data?.registered === true && reg.json?.data?.listed === false,
    `followers=${reg.json?.data?.followers}`);

  for (let i = 0; i < 9; i++) await addSaver(i, 'maryamhmd');
  const l9 = await api('sales-partners/getList', {});
  check('۹ عضو → هنوز در لیست نیست (آستانهٔ ۱۰)', (l9.json?.data?.items ?? []).length === 0,
    `total=${l9.json?.data?.total}`);

  await addSaver(9, 'maryamhmd');
  const l10 = await api('sales-partners/getList', {});
  const l10items = l10.json?.data?.items ?? [];
  check('۱۰ عضو → در لیست ظاهر شد', l10items.length === 1 && l10items[0].userName === 'maryamhmd',
    `total=${l10.json?.data?.total}, followers=${l10items[0]?.followers}`);

  // ─── ۳) جستجوی توکنی ────────────────────────────────────────────────────
  const s1 = await api('sales-partners/getList', { q: 'لوازم آرایشی' });
  check('جستجوی صنف «لوازم آرایشی»', (s1.json?.data?.items ?? []).some((i) => i.userName === 'maryamhmd'));
  const s2 = await api('sales-partners/getList', { q: 'همدان' });
  check('جستجوی شهر «همدان»', (s2.json?.data?.items ?? []).some((i) => i.userName === 'maryamhmd'));
  const s3 = await api('sales-partners/getList', { q: 'ملایر آرایشی' });
  check('جستجوی ترکیبی «ملایر آرایشی» (AND)', (s3.json?.data?.items ?? []).some((i) => i.userName === 'maryamhmd'));
  const s4 = await api('sales-partners/getList', { q: 'قطعات یدکی' });
  check('بی‌ربطِ صادقانه → صفر', (s4.json?.data?.items ?? []).length === 0);
  const s5 = await api('sales-partners/getList', { q: 'لوازم آرايشي' });
  check('حروف عربی در جستجو (ي/ك)', (s5.json?.data?.items ?? []).some((i) => i.userName === 'maryamhmd'));

  // ─── ۴) پروفایل + حریم خصوصی ───────────────────────────────────────────
  const prof = await api('sales-partners/getProfile', { userName: 'maryamhmd' });
  const p = prof.json?.data;
  check('پروفایل: شبکهٔ ۱۰ عضو + ۱ عضو فعال',
    p?.network?.followers === 10 && p?.network?.activeMembers === 1,
    `followers=${p?.network?.followers}, active=${p?.network?.activeMembers}`);
  check('پروفایل: listed=true + آستانه در پاسخ', p?.network?.listed === true && p?.network?.minToList === 10);
  check('پروفایل: عضو با نام کسب‌وکار + صنف + شهر',
    (p?.network?.members ?? []).some((m) =>
      m.displayName === 'آرایشی رز' && m.businessCategory === 'لوازم آرایشی' && m.cityName === 'همدان'),
    `members=${p?.network?.members?.length}`);
  const memberKeys = Object.keys(p?.network?.members?.[0] ?? {});
  check('حریم خصوصی: هیچ فیلد تماس در اعضا نیست',
    !memberKeys.some((k) => /phone|contact|chat|token/i.test(k)), memberKeys.join(','));
  check('پروفایل: امتیاز نظرات', p?.review?.avg === 5 && p?.review?.count === 1);
  check('پروفایل: نام کسب‌وکار و سابقه', p?.companyName === 'پخشیه مریم' && p?.memberSinceDays > 900,
    `days=${p?.memberSinceDays}`);

  // ─── ۵) پیشنهادهای همکاری ───────────────────────────────────────────────
  const sellerToken = await login('09120000099');
  const badSelf = await api('sales-partners/sendProposal', { partnerUserName: 'maryamhmd', message: 'سلام پیشنهاد همکاری دارم' }, maryamToken);
  check('خود-پیشنهاد → ۴۰۰', badSelf.status === 400, `status=${badSelf.status}`);

  const send1 = await api('sales-partners/sendProposal', {
    partnerUserName: 'maryamhmd',
    subject: 'لوازم آرایشی',
    commission: 8,
    message: 'پورسانت ۸ درصد برای عرضهٔ محصولات ما به شبکهٔ شما؛ ارسال از تهران.',
  }, sellerToken);
  check('ارسال پیشنهاد فروشنده → ok', send1.json?.status === true);

  const send2 = await api('sales-partners/sendProposal', {
    partnerUserName: 'maryamhmd',
    message: 'پیشنهاد دیگری هم دارم برای شما حتماً',
  }, sellerToken);
  check('پیشنهاد تکراری در انتظار → ۴۰۹', send2.status === 409, `status=${send2.status}`);

  const inboxBadge = await api('sales-partners/getMyProfile', {}, maryamToken);
  check('بج پیشنهاد در انتظار = ۱', inboxBadge.json?.data?.pendingProposals === 1,
    `pending=${inboxBadge.json?.data?.pendingProposals}`);

  const inbox = await api('sales-partners/getMyProposals', {}, maryamToken);
  const rec = inbox.json?.data?.received ?? [];
  check('دریافتی‌های همکار: ۱ ردیف با پورسانت و موضوع',
    rec.length === 1 && rec[0].commission === 8 && rec[0].subject === 'لوازم آرایشی' && rec[0].status === 'sent',
    `from=${rec[0]?.other?.userName}`);
  check('دریافتی: فروشنده با نام کسب‌وکار', rec[0]?.other?.companyName === 'تولیدی یاس' && rec[0]?.other?.cityName === 'همدان');

  const badAction = await api('sales-partners/respondProposal', { id: rec[0].id, action: 'maybe' }, maryamToken);
  check('پاسخ نامعتبر → ۴۰۰', badAction.status === 400);

  const bySeller = await api('sales-partners/respondProposal', { id: rec[0].id, action: 'accept' }, sellerToken);
  check('پاسخ توسط غیرمالک → ۴۰۴', bySeller.status === 404, `status=${bySeller.status}`);

  const resp = await api('sales-partners/respondProposal', { id: rec[0].id, action: 'accept' }, maryamToken);
  check('قبول پیشنهاد توسط همکار', resp.json?.data?.status === 'accepted');

  const resp2 = await api('sales-partners/respondProposal', { id: rec[0].id, action: 'reject' }, maryamToken);
  check('پاسخ دوباره → ۴۰۹', resp2.status === 409);

  const prof2 = await api('sales-partners/getProfile', { userName: 'maryamhmd' });
  check('همکاری‌های پذیرفته‌شده روی پروفایل = ۱', prof2.json?.data?.acceptedProposals === 1);

  const sent = await api('sales-partners/getMyProposals', {}, sellerToken);
  check('ارسالی‌های فروشنده: ۱ ردیف accepted', (sent.json?.data?.sent ?? []).length === 1 && sent.json?.data?.sent[0].status === 'accepted');

  // ─── ۶) همکار دوم با شبکهٔ بزرگ‌تر → سورت و تفکیک جستجو ────────────────
  const aliId = new ObjectId();
  await db.collection('User').insertOne(
    userDoc({ _id: aliId, phone: '09120000055', userName: 'alibiz', firstName: 'علی', lastName: 'رضایی', isSeller: true, cityId: 777, profile: { companyName: 'پخش علی' } }),
  );
  const aliCatalog = new ObjectId();
  await db.collection('UserCatalog').insertOne({ _id: aliCatalog, user_id: aliId, catalog_id: null, brand_name: null, brand_icon: null, created_at: now, updated_at: now });
  // ۱۲ ذخیره‌کنندهٔ علی — خام (مسیر کش برای مریم تست شد؛ اینجا سرعت مهم است)
  for (let i = 0; i < 12; i++) {
    await db.collection('SavedCatalog').insertOne({ _id: new ObjectId(), user_id: buyers[i], catalog_id: aliCatalog, created_at: now });
  }
  const aliToken = await login('09120000055');
  await api('sales-partners/saveMyProfile', {
    specialties: ['مواد غذایی'],
    cities: ['همدان'],
    description: 'شبکهٔ سوپرمارکت‌های همدان.',
  }, aliToken);

  const lAll = await api('sales-partners/getList', {});
  const allItems = lAll.json?.data?.items ?? [];
  check('دو همکار؛ شبکهٔ بزرگ‌تر اول', allItems.length === 2 && allItems[0].userName === 'alibiz' && allItems[1].userName === 'maryamhmd',
    `order=${allItems.map((i) => `${i.userName}:${i.followers}`).join(' | ')}`);
  check('کارت لیست: عضو فعال مریم = ۱', allItems[1]?.activeMembers === 1, `active=${allItems[1]?.activeMembers}`);

  const sFood = await api('sales-partners/getList', { q: 'مواد غذایی' });
  check('جستجوی «مواد غذایی» فقط علی', (sFood.json?.data?.items ?? []).length === 1 && sFood.json?.data?.items[0].userName === 'alibiz');

  const sBoth = await api('sales-partners/getList', { q: 'همدان' });
  check('جستجوی «همدان» → هر دو', (sBoth.json?.data?.items ?? []).length === 2);

  console.log(`\n${fail === 0 ? '✅ ALL PASS' : '❌ FAILURES'} — ${pass} passed, ${fail} failed`);
  await client.close();
  child.kill('SIGKILL');
  await mongo.stop();
  process.exit(fail === 0 ? 0 : 1);
} catch (err) {
  console.error('✗ خطای دود:', err.message);
  console.error(log.slice(-3000));
  child.kill('SIGKILL');
  await mongo.stop();
  process.exit(1);
}
