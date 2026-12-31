#!/usr/bin/env node
/**
 * Smoke اجرای مقاوم price-sync (۳۱-۱۲) — متد واقعیِ کامپایل‌شده:
 *   runUpdatesResilient با ۸ استیتمنت سالم + ۲ استیتمنت خراب (خارج از Int32).
 *   انتظار: خطا به بیرون نچکد؛ سالم‌ها اعمال شوند؛ خراب‌ها در failedIds بیایند.
 * + سنجهٔ toCount32 از طریق منطق حلقه (با فراخوانی متد خصوصی scan نه —
 *   پاسکال بیرونی لازم دارد؛ به‌جایش همان رفتار با repro مستقیم چک شده).
 */
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

const DB = 'smoke_pricesync';

console.log('▪ بوت مونگوی درون‌حافظه‌ای…');
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, dbName: DB } });
process.env.DATABASE_URL = mongo.getUri(DB);

const { PrismaService } = await import('../dist/common/prisma/prisma.module.js');
const { PriceUpdateService } = await import('../dist/importer/price-update.service.js');

const prisma = new PrismaService();
await prisma.$connect();

// ۱۰ محصول نمونه با _id عددی
const docs = Array.from({ length: 10 }, (_, i) => ({
  _id: { $numberInt: String(100 + i) },
  product_name: `نمونه ${i + 1}`,
  slug: `nemoone-${100 + i}`,
  description: '',
  category_id: { $numberInt: '45' },
  sub_category_id: { $numberInt: '44' },
  unit: 'کیلوگرم',
  stock: { $numberInt: '10' },
  min_sale_price: { $numberInt: '100000' },
  min_sale_amount: { $numberInt: '5' },
}));
await prisma.$runCommandRaw({ insert: 'Product', documents: docs });

const nowIso = new Date().toISOString();
const int32 = (n) => ({ $numberInt: String(Math.floor(n)) });
const stmt = (id, price) => ({
  q: { _id: id },
  u: { $set: { min_sale_price: int32(price), updated_at: { $date: nowIso } } },
});

// ۸ سالم + ۲ خراب (قیمت ۱۲رقمی — همان خطای «Failed to convert JSON to BSON»)
const statements = [
  stmt(100, 111000), stmt(101, 112000),
  stmt(102, 999999999999),          // ← خراب
  stmt(103, 113000), stmt(104, 114000), stmt(105, 115000),
  stmt(106, 8888888888),            // ← خراب
  stmt(107, 116000), stmt(108, 117000), stmt(109, 118000),
];

const svc = new PriceUpdateService(prisma);
let pass = 0, fail = 0;
const check = (label, ok, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${label}${extra ? ` — ${extra}` : ''}`);
  ok ? pass++ : fail++;
};

const out = await svc.runUpdatesResilient(statements);
check('خطا به بیرون نچکید', true);
check('۸ سالم اعمال شدند', out.modified === 8, `modified=${out.modified}`);
check('هر دو خراب ایزوله شدند', out.failedIds.length === 2 && out.failedIds.includes(102) && out.failedIds.includes(106), `failedIds=${JSON.stringify(out.failedIds)}`);

const after = await prisma.product.findMany({
  where: { id: { in: [100, 102, 106, 109] } },
  select: { id: true, minSalePrice: true },
});
const byId = new Map(after.map((p) => [p.id, p.minSalePrice]));
check('سالم ۱۰۰ آپدیت شد (111000)', byId.get(100) === 111000, `got=${byId.get(100)}`);
check('سالم ۱۰۹ آپدیت شد (118000)', byId.get(109) === 118000, `got=${byId.get(109)}`);
check('خراب ۱۰۲ دست‌نخورده ماند (100000)', byId.get(102) === 100000, `got=${byId.get(102)}`);
check('خراب ۱۰۶ دست‌نخورده ماند (100000)', byId.get(106) === 100000, `got=${byId.get(106)}`);

// حالت همه‌سالم: باید همان یک رفت‌وبرگشت بماند (failedIds خالی، modified کامل)
const out2 = await svc.runUpdatesResilient([stmt(100, 222000), stmt(101, 223000)]);
check('همهٔ سالم: بدون ردشده', out2.failedIds.length === 0 && out2.modified === 2, `modified=${out2.modified} failed=${out2.failedIds.length}`);

// آرایهٔ خالی
const out3 = await svc.runUpdatesResilient([]);
check('آرایهٔ خالی بی‌خطا', out3.modified === 0 && out3.failedIds.length === 0);

await prisma.$disconnect();
await mongo.stop();
console.log(`▪ نتیجه: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
