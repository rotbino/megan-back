#!/usr/bin/env node
/**
 * Smoke موتور جستجو روی مونگوی واقعی (۳۱-۱۲) — planهای واقعی dist را با
 * پرایسما روی مونگوی درون‌حافظه‌ای اجرا می‌کند تا ساختار AND/OR/contains
 * که سرویس‌ها می‌سازند واقعاً معتبر و نتیجه‌ده باشد.
 */
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

const DB = 'smoke_search';

console.log('▪ بوت مونگوی درون‌حافظه‌ای…');
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, dbName: DB } });
process.env.DATABASE_URL = mongo.getUri(DB);

const { PrismaService } = await import('../dist/common/prisma/prisma.module.js');
const { buildSearchPlan } = await import('../dist/common/search-fa.js');

const prisma = new PrismaService();
await prisma.$connect();

const int = (n) => ({ $numberInt: String(n) });
const base = (id, name, extra = {}) => ({
  _id: int(id),
  product_name: name,
  slug: `s-${id}`,
  description: '',
  category_id: int(922),
  sub_category_id: int(982),
  unit: 'عدد',
  stock: int(10),
  min_sale_price: int(1000),
  min_sale_amount: int(1),
  status: 'confirmed',
  owner_paused: false,
  is_ladder: false,
  is_elevated: false,
  price_validity_days: int(15),
  ...extra,
});

const docs = [
  base(341850, 'کابل 3در 6 مفتولی افق البرز'),
  base(341851, 'سیب قرمز ارومیه'),
  base(341852, 'لوازم\u200cآرایشی برند اورجینال'),       // نیم‌فاصله واقعی
  base(341853, 'کابل ۳در ۶ مفتولی تهرانکار'),              // ارقام فارسی در نام
  base(341854, 'كابل مفتولي صنعتی', { status: 'pending' }), // عربی-حرف + غیرتأیید (نباید بیاید)
  base(341855, 'سیب سبز ستاره‌ای'),
];
await prisma.$runCommandRaw({ insert: 'Product', documents: docs });

let pass = 0, fail = 0;
const check = (label, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${label}${extra ? ` — ${extra}` : ''}`);
  ok ? pass++ : fail++;
};

const GUARDS = [{ status: 'confirmed' }, { ownerPaused: false }];

async function searchIds(q, guards = GUARDS) {
  const plan = buildSearchPlan(q);
  if (!plan.whereAll) return [];
  const rows = await prisma.product.findMany({
    where: { AND: [...guards, plan.whereAll] },
    select: { id: true },
  });
  return rows.map((r) => r.id).sort((a, b) => a - b);
}

// ۱) باگ اصلی مالک — عبارت پیشنهادی خود سایت
check('«قیمت کابل 3در 6 مفتولی افق البرز» → همان آگهی',
  JSON.stringify(await searchIds('قیمت کابل 3در 6 مفتولی افق البرز')) === '[341850]',
  JSON.stringify(await searchIds('قیمت کابل 3در 6 مفتولی افق البرز')));

// ۲) رقم فارسی در پرس‌وجو → نام با رقم لاتین
check('«کابل ۳در ۶ افق البرز» → رقم فارسی پرس‌وجو می‌خورد',
  (await searchIds('کابل ۳در ۶ افق البرز')).includes(341850));

// ۳) رقم لاتین در پرس‌وجو → نام با رقم فارسی (۳۴۱۸۵۳)
check('«کابل 3در 6 تهرانکار» → رقم لاتین به نام فارسی‌رقم می‌خورد',
  (await searchIds('کابل 3در 6 تهرانکار')).includes(341853));

// ۴) نیم‌فاصله در پرس‌وجو
check('«لوازم آرایشی» → نام با نیم‌فاصله می‌خورد',
  (await searchIds('لوازم آرایشی')).includes(341852));

// ۵) توکن پراکنده
check('«سیب ستاره‌ای» → توکن‌های پراکنده',
  JSON.stringify(await searchIds('سیب ستاره ای')) === '[341855]');

// ۶) گارد status واقعاً فیلتر می‌کند
check('آگهی pending کنار است',
  !(await searchIds('كابل مفتولي صنعتی')).includes(341854));

// ۷) count با شرط L1
const plan = buildSearchPlan('قیمت سیب');
const cnt = await prisma.product.count({ where: { AND: [...GUARDS, plan.whereAll] } });
check('count با L1 کار می‌کند', cnt === 2, `cnt=${cnt}`);

// ۸) L2 (OR فرم‌ها) معتبر است
const anyRows = await prisma.product.findMany({
  where: { AND: [...GUARDS, plan.whereAny] },
  select: { id: true },
});
check('whereAny معتبر و نتیجه‌ده', anyRows.length >= 2);

// ۹) پرس‌وجوی فقط-توقفی (فالبک)
const fb = await searchIds('قیمت');
check('کل-توقفی فالبک بدون خطا', Array.isArray(fb) && fb.length >= 0, `n=${fb.length}`);

// ۱۰) دسته‌شاخه L2 (شبیه‌سازی broad) — idهای دسته + OR
const broad = {
  OR: [
    plan.whereAny,
    { subCategoryId: { in: [982] } },
    { categoryId: { in: [922] } },
  ],
};
const broadRows = await prisma.product.findMany({
  where: { AND: [...GUARDS, broad] },
  select: { id: true },
});
check('L2 گسترده (OR + دسته) معتبر', broadRows.length >= 1, `n=${broadRows.length}`);

console.log(`\n════ نتیجه: ${pass} PASS / ${fail} FAIL ════`);
await prisma.$disconnect();
await mongo.stop();
process.exit(fail > 0 ? 1 : 0);
