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
import dotenv from 'dotenv';

// override — env سندباکس بر .env اولویت دارد؛ مثل db-push.mjs
dotenv.config({ override: true });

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
  const missing = await prisma.user.findMany({
    where: { referralCode: null },
    select: { id: true, phone: true, createdAt: true },
    take: 100_000,
  });
  console.log(`کاربران بدون کد: ${missing.length}`);

  let n = 0;
  for (const u of missing) {
    const code = await nextCode();
    await prisma.user.update({ where: { id: u.id }, data: { referralCode: code } });
    if (++n % 500 === 0) console.log(`  … ${n}`);
  }
  console.log(`✓ کد برای ${n} کاربر ساخته شد`);

  // باقی‌ماندهٔ null (نباید هیچ‌کدام باشد)
  const still = await prisma.user.count({ where: { referralCode: null } });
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
