#!/usr/bin/env node
/**
 * محیط پیش‌نمایش «همکار فروش» (۳۱-۱۲) — بوت بک‌اند dist + مونگوی
 * درون‌حافظه‌ای + seed دیتای نمایشی غنی (۴ همکار، ~۶۰ خریدار، استعلام‌ها،
 * نظرات، پیشنهادهای همکاری، چند آگهی) برای next dev/build فرانت.
 *
 * اجرای دائمی (سندباکس): setsid nohup node scripts/dev-env-sales-partners.mjs > /tmp/dev-env.log 2>&1 &
 * بستن: pkill -f dev-env-sales-partners (بچه‌ها هم می‌میرند)
 */
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { ObjectId } from 'mongodb';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const DB = 'imach_dev';
const PORT = 4000;

console.log('▪ مونگوی درون‌حافظه‌ای…');
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, dbName: DB } });
const uri = mongo.getUri(DB);

const child = spawn(process.execPath, ['dist/main.js'], {
  env: {
    ...process.env,
    DATABASE_URL: uri,
    PORT: String(PORT),
    HOST: '127.0.0.1',
    STORAGE_DRIVER: 'local',
    STORAGE_DUAL_ARVAN: 'false',
    APP_PROFILE: '',
    JWT_SECRET: 'dev-env-secret-1234567890',
    OTP_FIXED_CODE: '1234',
    NODE_ENV: 'production',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
  cwd: process.cwd(),
});
const stop = () => {
  try { child.kill('SIGKILL'); } catch {}
  try { mongo.stop(); } catch {}
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
child.on('exit', stop);

let up = false;
for (let i = 0; i < 90; i++) {
  await sleep(1000);
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/v1/health`, { signal: AbortSignal.timeout(2000) });
    if (r.ok) { up = true; break; }
  } catch {}
  if (child.exitCode != null) { console.error('بک‌آند در بوت مرد'); process.exit(1); }
}
if (!up) { console.error('بک‌آند بالا نیامد'); process.exit(1); }
console.log('▪ بک‌آند بالا آمد — seed…');

const { MongoClient } = await import('mongodb');
const client = new MongoClient(uri);
await client.connect();
const db = client.db(DB);
const now = new Date();

const userDoc = (o) => ({
  _id: o._id,
  phone: o.phone,
  password_hash: null,
  password_is_temp: false,
  user_name: o.userName,
  first_name: o.firstName,
  last_name: o.lastName,
  sex: o.sex ?? null,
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
  province_id: o.provinceId ?? null,
  allow_calls: true,
  profile: o.profile ?? null,
  failed_import: false,
  active_pakage_type: o.pakage ?? 0,
  created_at: o.createdAt ?? now,
  updated_at: now,
});

// ─── مکان‌ها — دیتاست واقعی پاسکال (۳۱ استان + ۴۷۴ شهر؛ ۰۲-۰۱ تک‌کادر
//      جستجوی شهر باید با دادهٔ واقعیِ پروداکشن تست شود) ───────────────
const DATA_DIR = join(__dirname, 'data');
const readJson = (name) => JSON.parse(readFileSync(join(DATA_DIR, name), 'utf8'));
{
  const provinces = readJson('provinces.json');
  const cities = readJson('cities.json');
  const locDocs = [
    ...provinces.map((p) => ({
      _id: `province:${p.id}`, buskool_id: p.id, type: 'province', parent_id: null,
      name: (p.province_name ?? '').trim(), en_name: p.province_en_name ?? null,
      latitude: p.latitude != null ? Number(p.latitude) : null,
      longitude: p.longitude != null ? Number(p.longitude) : null, is_active: true,
    })),
    ...cities.map((c) => ({
      _id: `city:${c.id}`, buskool_id: c.id, type: 'city', parent_id: `province:${c.province_id}`,
      name: (c.city_name ?? '').trim(), en_name: c.city_en_name ?? null,
      latitude: c.latitude != null ? Number(c.latitude) : null,
      longitude: c.longitude != null ? Number(c.longitude) : null, is_active: true,
    })),
  ];
  await db.collection('Location').insertMany(locDocs);
  console.log(`  Location: ${locDocs.length} سند واقعی (همان دیتاست پرود)`);
}

// ─── همکاران فروش ────────────────────────────────────────────────────────
const maryam = new ObjectId();
const ali = new ObjectId();
const sara = new ObjectId();
const hassan = new ObjectId();
const yaser = new ObjectId();
const choco = new ObjectId();

for (const u of [
  userDoc({ _id: maryam, phone: '09120000001', userName: 'maryamhmd', firstName: 'مریم', lastName: 'احمدی', isVerified: true, isSeller: true, isBuyer: false, cityId: 427, provinceId: 30, profile: { companyName: 'پخشیه مریم', businessCategory: 'لوازم آرایشی' }, createdAt: new Date('2023-03-15'), pakage: 2 }),
  userDoc({ _id: ali, phone: '09120000055', userName: 'alibiz', firstName: 'علی', lastName: 'رضایی', isVerified: true, isSeller: true, isBuyer: false, cityId: 87, provinceId: 8, profile: { companyName: 'پخش البرز علی', businessCategory: 'مواد غذایی' }, createdAt: new Date('2024-01-10') }),
  userDoc({ _id: sara, phone: '09120000077', userName: 'sarahm', firstName: 'سارا', lastName: 'موسوی', isVerified: false, isSeller: true, isBuyer: false, cityId: 66, provinceId: 5, profile: { companyName: 'خانهٔ پوشاک سارا', businessCategory: 'پوشاک' }, createdAt: new Date('2024-09-01') }),
  userDoc({ _id: hassan, phone: '09120000088', userName: 'hassannori', firstName: 'حسن', lastName: 'نوری', isVerified: false, isSeller: true, isBuyer: false, cityId: 427, provinceId: 30, profile: { companyName: 'یدک‌پویا', businessCategory: 'قطعات یدکی' }, createdAt: new Date('2025-06-20') }),
  // فروشندگان پیشنهاددهنده
  userDoc({ _id: yaser, phone: '09120000099', userName: 'yascos', firstName: 'یاسر', lastName: 'کریمی', isVerified: true, isSeller: true, isBuyer: false, cityId: 87, provinceId: 8, profile: { companyName: 'تولیدی یاس', businessCategory: 'لوازم آرایشی' }, createdAt: new Date('2022-11-05'), pakage: 3 }),
  userDoc({ _id: choco, phone: '09120000033', userName: 'mehrfact', firstName: 'مهدی', lastName: 'شریفی', isVerified: true, isSeller: true, isBuyer: false, cityId: 87, provinceId: 8, profile: { companyName: 'کارخانهٔ شکلات مهر', businessCategory: 'مواد غذایی' }, createdAt: new Date('2023-08-12'), pakage: 1 }),
]) {
  await db.collection('User').insertOne(u);
}

// ─── کاتالوگ‌ها (لنگر شبکه) ───────────────────────────────────────────────
const catalogOf = {};
for (const [id, name] of [[maryam, 'maryamhmd'], [ali, 'alibiz'], [sara, 'sarahm'], [hassan, 'hassannori'], [yaser, 'yascos'], [choco, 'mehrfact']]) {
  const cid = new ObjectId();
  catalogOf[id] = cid;
  await db.collection('UserCatalog').insertOne({
    _id: cid, user_id: id, catalog_id: null, brand_name: null, brand_icon: null, created_at: now, updated_at: now,
  });
}

// ─── خریداران شبکه — ۶۰ نفر با نام کسب‌وکار فارسی واقعی‌نما ────────────────
const BIZ_A = ['آرایشی', 'سوپرمارکت', 'پخشیه', 'فروشگاه', 'داخل%', 'قنادی', 'یدک', 'پوشاک', 'کافه', 'سلف', 'میوه', 'داروخانه'];
const BIZ_B = ['رز', 'افق', 'برادران محمدی', 'بهار', 'گلشن', 'پارس', 'مهر', 'نور', 'صبا', 'آرام', 'دفاع', 'شفا'];
const CATS = ['لوازم آرایشی', 'مواد غذایی', 'پوشاک', 'قطعات یدکی', 'قهوه و نوشیدنی', 'مواد شوینده'];
const buyers = [];
for (let i = 0; i < 60; i++) {
  const id = new ObjectId();
  const name = `${BIZ_A[i % BIZ_A.length].replace('%', '')} ${BIZ_B[(i * 5 + 3) % BIZ_B.length]}`;
  const cityId = i % 3 === 0 ? 427 : i % 3 === 1 ? 87 : 66;
  await db.collection('User').insertOne(
    userDoc({
      _id: id,
      phone: `0935${String(1_000_000 + i)}`,
      userName: `buyer${i}`,
      firstName: name.split(' ')[0],
      lastName: name.split(' ')[1] ?? '',
      cityId,
      profile: { companyName: name, businessCategory: CATS[i % CATS.length] },
    }),
  );
  buyers.push(id);
}

// توزیع شبکه: مریم ۴۶، علی ۳۲، سارا ۲۱، حسن ۶ (زیر آستانه)
const distribute = async (ownerId, count, startIndex, step) => {
  const cid = catalogOf[ownerId];
  for (let k = 0; k < count; k++) {
    const b = buyers[(startIndex + k * step) % buyers.length];
    await db.collection('SavedCatalog').insertOne({
      _id: new ObjectId(), user_id: b, catalog_id: cid,
      created_at: new Date(now.getTime() - (count - k) * 86_400_000 * 3),
    });
  }
};
await distribute(maryam, 46, 0, 1);
await distribute(ali, 32, 3, 2);
await distribute(sara, 21, 5, 3);
await distribute(hassan, 6, 7, 5);

// ─── استعلام‌ها (اعضای فعال) ───────────────────────────────────────────────
for (let k = 0; k < 24; k++) {
  await db.collection('CatalogInquiry').insertOne({
    _id: new ObjectId(),
    seller_id: maryam,
    buyer_id: buyers[k * 2 % buyers.length],
    note: 'استعلام قیمت عمده',
    status: k % 4 === 0 ? 'quoted' : 'new',
    thread_id: null,
    created_at: new Date(now.getTime() - k * 86_400_000),
    updated_at: now,
  });
}
for (let k = 0; k < 14; k++) {
  await db.collection('CatalogInquiry').insertOne({
    _id: new ObjectId(),
    seller_id: ali,
    buyer_id: buyers[(3 + k * 4) % buyers.length], // از اعضای خودِ علی
    note: 'استعلام شکلات و تنقلات',
    status: 'new',
    thread_id: null,
    created_at: new Date(now.getTime() - k * 86_400_000),
    updated_at: now,
  });
}

// ─── نظرات تأییدشدهٔ کاتالوگ مریم ─────────────────────────────────────────
for (let k = 0; k < 6; k++) {
  await db.collection('SellerReview').insertOne({
    _id: new ObjectId(),
    seller_id: maryam,
    author_id: buyers[k + 1],
    rating: k === 3 ? 4 : 5,
    text: 'پخش منظم و پاسخگویی خوب؛ همکاری‌مان ادامه دارد.',
    status: 'approved',
    created_at: new Date(now.getTime() - k * 7 * 86_400_000),
    updated_at: now,
  });
}

// ─── پیشنهادهای همکاری ────────────────────────────────────────────────────
// در انتظار — برای مریم (پنلش صبر بشکند)
await db.collection('SalesPartnerProposal').insertOne({
  _id: new ObjectId(),
  seller_id: yaser,
  partner_id: maryam,
  subject: 'لوازم آرایشی',
  commission: 8,
  message: 'سلام؛ تولیدی یاس هستیم، تولیدکنندهٔ لوازم آرایشی در تهران. مایلیم محصولات‌مان را با پورسانت ۸ درصد به شبکهٔ شما عرضه کنیم؛ ارسال از تهران، تسویه هفتگی.',
  status: 'sent',
  responded_at: null,
  created_at: new Date(now.getTime() - 2 * 86_400_000),
  updated_at: now,
});
// پذیرفته‌شده — برای علی (نمایش حالت سبز)
await db.collection('SalesPartnerProposal').insertOne({
  _id: new ObjectId(),
  seller_id: choco,
  partner_id: ali,
  subject: 'شکلات و تنقلات',
  commission: 6,
  message: 'کارخانهٔ شکلات مهر — پورسانت ۶ درصد برای پخش محصولات‌مان در سوپرمارکت‌های شبکهٔ شما؛ قیمت درب کارخانه.',
  status: 'accepted',
  responded_at: new Date(now.getTime() - 86_400_000),
  created_at: new Date(now.getTime() - 5 * 86_400_000),
  updated_at: now,
});
// ردشده — برای سارا
await db.collection('SalesPartnerProposal').insertOne({
  _id: new ObjectId(),
  seller_id: yaser,
  partner_id: sara,
  subject: 'لوازم آرایشی',
  commission: 5,
  message: 'پیشنهاد همکاری برای عرضهٔ لوازم آرایشی با پورسانت ۵ درصد.',
  status: 'rejected',
  responded_at: new Date(now.getTime() - 3 * 86_400_000),
  created_at: new Date(now.getTime() - 9 * 86_400_000),
  updated_at: now,
});

// ─── پروفایل‌های همکار فروش (سمت سرویس — از API ثبت می‌کنیم) ──────────────
const api = async (path, body, token) => {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/v1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body ?? {}),
  });
  return r.json();
};
const login = async (phone) => {
  await api('auth/sendOtp', { phone });
  await sleep(300);
  const v = await api('auth/verifyOtp', { phone, code: '1234' });
  return v?.data?.accessToken;
};
const register = async (phone, input) => {
  const t = await login(phone);
  const res = await api('sales-partners/saveMyProfile', input, t);
  if (res?.status !== true) throw new Error(`ثبت ${phone} ناموفق: ${JSON.stringify(res)}`);
};
await sleep(4_300);
await register('09120000001', {
  specialties: ['لوازم آرایشی', 'مواد شوینده و بهداشتی'],
  cities: ['همدان', 'ملایر'],
  description: 'سه سال سابقهٔ پخش لوازم آرایشی در همدان و حومه؛ شبکهٔ خرده‌فروشان شهر و روستاهای اطراف. پخش نقدی و اعتباری، تحویل ۴۸ ساعته.',
});
await sleep(4_300);
await register('09120000055', {
  specialties: ['مواد غذایی', 'شکلات و تنقلات'],
  cities: ['تهران'],
  description: 'شبکهٔ سوپرمارکت‌ها و خرده‌فروشان مواد غذایی تهران؛ ۱۵ سال در بازار غلات و تنقلات.',
});
await sleep(4_300);
await register('09120000077', {
  specialties: ['پوشاک'],
  cities: ['کرج', 'تهران'],
  description: 'پخش لباس مردانه و بچگانه؛ شبکهٔ فروشگاه‌های پوشاک غرب تهران و کرج.',
});
await sleep(4_300);
await register('09120000088', {
  specialties: ['قطعات یدکی'],
  cities: ['همدان'],
  description: 'در حال ساخت شبکهٔ تعمیرگاه‌ها و فروشگاه‌های لوازم یدکی همدان.',
});

// ─── چند آگهی برای کاتالوگ‌های مریم و یاسر (صفحهٔ کاتالوگ خالی نباشد) ───────
await db.collection('Category').insertMany([
  { _id: 982, category_name: 'کرم و مراقبت پوست', slug: 'skin-care', unit: 'عدد', min: 12, parent_id: 922, score: 0 },
  { _id: 983, category_name: 'شوینده', slug: 'detergents', unit: 'کارتن', min: 4, parent_id: 922, score: 0 },
  { _id: 984, category_name: 'شکلات و آبنبات', slug: 'chocolate', unit: 'کارتن', min: 6, parent_id: 923, score: 0 },
]);
let pid = 900001;
const productDoc = (owner, name, slug, catId, price, stock) => ({
  _id: pid++,
  product_name: name,
  slug,
  description: 'توضیحات نمایشی پیش‌نمایش.',
  category_id: catId === 984 ? 923 : 922,
  sub_category_id: catId,
  unit: catId === 982 ? 'عدد' : 'کارتن',
  stock,
  min_sale_price: price,
  min_sale_amount: stock >= 100 ? 12 : 4,
  status: 'confirmed',
  owner_paused: false,
  is_ladder: false,
  is_elevated: false,
  price_validity_days: 15,
  price_updated_at: now,
  view_count: 0,
  user_id: owner,
  created_at: now,
  updated_at: now,
});
await db.collection('Product').insertMany([
  productDoc(maryam, 'کرم آبرسان رز ۵۰ میل', 'cream-rose-50', 982, 148_000, 480),
  productDoc(maryam, 'مایع ظرفشویی یاس ۳۸۰۰ گرمی', 'dish-yas-3800', 983, 92_000, 260),
  productDoc(yaser, 'رژ لب مات نارون', 'lipstick-narun', 982, 96_000, 1_200),
  productDoc(yaser, 'شامپو بچهٔ گلبرگ ۴۰۰ میل', 'shampoo-golbarg', 983, 88_000, 800),
  productDoc(ali, 'شکلات تلخ مهر ۸۰ گرمی کارتن ۱۲', 'choco-mehr-80', 984, 240_000, 300),
  productDoc(choco, 'آبنبات نعنایی مهر کارتن ۲۴', 'mint-mehr-24', 984, 198_000, 150),
]);

console.log('✓ seed تمام شد — بک‌اند روی :4000 زنده است (OTP ثابت 1234)');
console.log('  همکاران: maryamhmd / alibiz / sarahm / hassannori — فروشنده‌ها: yascos / mehrfact');
console.log('  نمونهٔ ورود پنل: 09120000001 (مریم — همکار فروش با ۴۶ عضو و ۱ پیشنهاد در انتظار)');
// زنده بمان — تا وقتی کیل نشده
setInterval(() => {}, 60_000);
