#!/usr/bin/env node
/**
 * بازتولید خطای price-sync: Failed to convert 'JSON' to 'BSON'
 * تست تک‌به‌تکِ اجزای دستور خام آپدیت قیمت روی Prisma 6.19.3 + مونگوی درون‌حافظه‌ای.
 */
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { PrismaClient } from '@prisma/client';

const DB = 'repro_jsonbson';

console.log('▪ بوت مونگوی درون‌حافظه‌ای…');
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, dbName: DB } });
const uri = mongo.getUri(DB);
process.env.DATABASE_URL = uri;

const prisma = new PrismaClient({ log: ['error'] });

// یک محصول نمونه با _id عددی (Int32) مثل آگهی‌های ایمپورت‌شده
await prisma.$runCommandRaw({
  insert: 'Product',
  documents: [
    {
      _id: { $numberInt: '900001' },
      product_name: 'نمونه',
      slug: 'nemoone-900001',
      description: '',
      category_id: { $numberInt: '45' },
      sub_category_id: { $numberInt: '44' },
      unit: 'کیلوگرم',
      stock: { $numberInt: '100' },
      min_sale_price: { $numberInt: '150000' },
      min_sale_amount: { $numberInt: '10' },
    },
  ],
});
console.log('  ✓ محصول نمونه درج شد');

const nowIso = new Date().toISOString();
const priceAt = '2026-12-30T08:00:00.000Z';

const cases = [
  ['A. دقیقاً شکل price-sync (numberInt کوچک + date ISO)', {
    update: 'Product',
    updates: [{
      q: { _id: 900001 },
      u: { $set: {
        stock: { $numberInt: '95' },
        min_sale_price: { $numberInt: '140000' },
        min_sale_amount: { $numberInt: '10' },
        price_updated_at: { $date: priceAt },
        updated_at: { $date: nowIso },
      } },
    }],
    ordered: false,
  }],
  ['B. numberInt خارج از بازهٔ Int32 (مثلاً قیمت ۳ میلیارد)', {
    update: 'Product',
    updates: [{
      q: { _id: 900001 },
      u: { $set: { min_sale_price: { $numberInt: '3000000000' } } },
    }],
    ordered: false,
  }],
  ['C. numberInt خیلی بزرگ (stock ۱۲ رقمی)', {
    update: 'Product',
    updates: [{
      q: { _id: 900001 },
      u: { $set: { stock: { $numberInt: '999999999999' } } },
    }],
    ordered: false,
  }],
  ['D. numberInt منفی', {
    update: 'Product',
    updates: [{
      q: { _id: 900001 },
      u: { $set: { stock: { $numberInt: '-5' } } },
    }],
    ordered: false,
  }],
  ['E. date با رشتهٔ خراب', {
    update: 'Product',
    updates: [{
      q: { _id: 900001 },
      u: { $set: { price_updated_at: { $date: '2026-13-45 99:99:99' } } },
    }],
    ordered: false,
  }],
  ['F. date با null (bkDate خراب)', {
    update: 'Product',
    updates: [{
      q: { _id: 900001 },
      u: { $set: { price_updated_at: { $date: null } } },
    }],
    ordered: false,
  }],
  ['G. عدد لخت (بدون numberInt)', {
    update: 'Product',
    updates: [{
      q: { _id: 900001 },
      u: { $set: { stock: 90 } },
    }],
    ordered: false,
  }],
];

for (const [label, cmd] of cases) {
  try {
    const res = await prisma.$runCommandRaw(cmd);
    console.log(`✓ ${label} → OK`, JSON.stringify(res).slice(0, 120));
  } catch (err) {
    console.log(`✗ ${label}\n    ${(String(err.message || err)).split('\n').slice(0, 3).join(' | ').slice(0, 300)}`);
  }
}

await prisma.$disconnect();
await mongo.stop();
console.log('▪ تمام.');
