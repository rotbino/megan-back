#!/usr/bin/env node
/**
 * فاز ۸b — بک‌فیل referral_code برای کاربران بدون کد (آماده‌سازی db push).
 *
 * چرا: User.referral_code یک ایندکس unique دارد؛ ثبت‌نام معمولی ایمچ کد نمی‌سازد
 * (فقط کارشناسان فروش از /marketing می‌سازند) و کاربران قدیمی/ایمپورتی
 * referral_code = null دارند. مونگو ایندکس unique را روی nullها هم می‌سازد —
 * «تنها یک null» یعنی E11000 duplicate key و کل `prisma db push` شکست
 * می‌خورد (لاگ STEP8 گام ۸).
 *
 * این اسکریپت برای همهٔ کاربرانِ بدونِ کد یک کد یکتای ۵رقمی می‌سازد
 * (عین nextReferralCode در marketing-supporters.service). اجرای مکرر ایمن است.
 *
 * اجرا: node scripts/backfill-referral-codes.mjs
 */
import { PrismaClient } from '@prisma/client';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// override — env سندباکس بر .env اولویت دارد؛ مثل backfill-buyer-book-status.mjs
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: join(root, '.env'), override: true });

const prisma = new PrismaClient();

/** کد ۵رقمی یکتا — دامنهٔ 10000..99999 (همین الگوی سرویس) */
async function nextCode() {
  for (let i = 0; i < 50; i++) {
    const code = String(10_000 + Math.floor(Math.random() * 89_999));
    const dup = await prisma.user.findFirst({ where: { referralCode: code }, select: { id: true } });
    if (!dup) return code;
  }
  throw new Error('تولید کد رفرال یکتا ناموفق بود');
}

async function main() {
  // ⚠️ فیلتر Prisma «null» سندهای «بدون فیلد» را نمی‌گیرد و ایندکس مونگو
  // همه را null می‌شمارد → step8b «۰ کاربر» دید و ایندکس شکست. با $exists
  // خام مونگو هر دو حالت را می‌گیریم (null صریح + فیلد غایب) و می‌شماریم.
  const missing = await prisma.$runCommandRaw({
    find: 'User',
    filter: { $or: [{ referral_code: null }, { referral_code: { $exists: false } }] },
    projection: { _id: 1 },
  }).then((r) => r.cursor.firstBatch || []);
  console.log(`کاربران بدون کد: ${missing.length}`);

  let n = 0;
  for (const u of missing) {
    const code = await nextCode();
    await prisma.$runCommandRaw({
      updateOne: 'User',
      filter: { _id: u._id, $or: [{ referral_code: null }, { referral_code: { $exists: false } }] },
      update: { $set: { referral_code: code } },
    });
    if (++n % 500 === 0) console.log(`  … ${n}`);
  }
  console.log(`✓ کد برای ${n} کاربر ساخته شد`);

  // باقی‌ماندهٔ null/غایب (نباید هیچ‌کدام باشد) — با همان فیلتر خام
  const still = await prisma.$runCommandRaw({
    count: 'User',
    query: { $or: [{ referral_code: null }, { referral_code: { $exists: false } }] },
  }).then((r) => r.n ?? r);
  console.log(`nullهای باقی‌مانده: ${still}`);
  const total = await prisma.user.count();
  console.log(`کل کاربران: ${total}`);
}

main()
  .catch((e) => {
    console.error('خطا:', e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
