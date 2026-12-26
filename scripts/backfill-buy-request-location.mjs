#!/usr/bin/env node
/**
 * backfill:buy-request-location (۲۷-۱۲ — خواستهٔ مالک): «درخواستهای خرید چرا
 * استان و شهر ثبت نشده… شهر بصورت پیشفرض همان شهر خریدار هست؛ اگرم به هر
 * دلیل ثبت نشده همان رو بهش بده.»
 *
 * رکوردهای BuyRequest بدون provinceId/cityId را از مکان پروفایل خودِ خریدار
 * (User.provinceId/cityId — فقط وقتی هر دو ناقص‌نباشند) پر می‌کند تا:
 *   • کارت خریدار در پنل فروشنده (/panel/buyers) و صفحهٔ عمومی شهر را نشان دهد
 *   • فیلتر استانِ لیست درخواست‌ها و امتیاز مکانِ تطابق (محور ۱۵ امتیازی)
 *     روی دادهٔ قدیمی هم درست کار کند — نه فقط رکوردهای تازه
 * فقط ردیف‌های بی‌مکان دست می‌خورند؛ مکان صریحاً ثبت‌شده هرگز بازنویسی نمی‌شود.
 *
 * اجرا: node scripts/backfill-buy-request-location.mjs [--dry]
 */
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: join(root, '.env'), override: true });

const dry = process.argv.includes('--dry');
const p = new PrismaClient();

// خریدارهای دارای جفت کامل استان+شهر — { provinceId, cityId } به‌ازای userId
const users = await p.user.findMany({
  where: { provinceId: { not: null }, cityId: { not: null } },
  select: { id: true, provinceId: true, cityId: true },
});
const locOf = new Map(users.map((u) => [u.id, { provinceId: u.provinceId, cityId: u.cityId }]));
console.log('خریداران دارای مکان پروفایل:', locOf.size);

// درخواست‌های بی‌مکان (هر دو فیلد null — جفت ناقص را دست نمی‌زنیم)
const rows = await p.buyRequest.findMany({
  where: { provinceId: null, cityId: null },
  select: { id: true, userId: true },
});
let fixable = 0;
let noLoc = 0;
const updates = [];
for (const r of rows) {
  const loc = locOf.get(r.userId);
  if (loc) {
    fixable++;
    updates.push({ id: r.id, provinceId: loc.provinceId, cityId: loc.cityId });
  } else {
    noLoc++;
  }
}
console.log('درخواست‌های بی‌مکان:', rows.length, '| قابل پرشدن از پروفایل:', fixable, '| خریدار بی‌مکان:', noLoc);

if (dry) {
  console.log('— حالت dry؛ نمونهٔ ۱۰ ردیف نخست:');
  console.log(updates.slice(0, 10));
} else if (fixable > 0) {
  // گروهی به‌روزرسانی (id یکتاست؛ updateMany روی id معنا ندارد — یکی‌یکی)
  const CHUNK = 500;
  for (let i = 0; i < updates.length; i += CHUNK) {
    await Promise.all(
      updates.slice(i, i + CHUNK).map((u) =>
        p.buyRequest.update({
          where: { id: u.id },
          data: { provinceId: u.provinceId, cityId: u.cityId },
        }),
      ),
    );
  }
  console.log('✔ backfill انجام شد —', fixable, 'درخواست مکان گرفت');
}

const byLoc = await p.buyRequest.groupBy({
  by: ['provinceId'],
  _count: { _all: true },
  orderBy: { _count: { provinceId: 'desc' } },
  take: 8,
});
console.log('پرتعداد مکان‌ها:', JSON.stringify(byLoc.map((g) => ({ provinceId: g.provinceId, n: g._count._all }))));
await p.$disconnect();
