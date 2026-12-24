#!/usr/bin/env node
/**
 * بک‌فیل ۲۴-۱۲ — خواستهٔ مالک: «اگر کاربر تعداد روز اعتبار قیمت را مشخص
 * نکرده، حداکثر ۱۵ روز می‌تواند به‌روز باشد؛ بعد از آن برچسب "ممکن است
 * به روز نباشد" بخورد».
 *
 * ایمپورتر پاسکال/دیمت/اطلس تا امروز priceValidityDays=3650 (۱۰ سال)
 * می‌نوشت — قیمت‌های کهنهٔ یک‌ساله هم «قیمت به روز» می‌ماندند و برچسب
 * منقضی هرگز نمی‌خورد. این اسکریپت همهٔ مقدارهای ۳۶۵۰ (و هر مقدار > 15)
 * را به ۱۵ برمی‌گرداند تا با سقف جدید هم‌خوان شود.
 *
 * اجرا: node scripts/backfill-price-validity.mjs
 */
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';

dotenv.config({ override: true });

const prisma = new PrismaClient();
const CAP = 15;

async function main() {
  // همهٔ رکوردهایی که اعتبارشان از سقف جدید بیشتر است — شامل ۳۶۵۰های
  // ایمپورتی و هر مقدار دستی قدیمی؛ مقدارهای ≤ 15 دست‌نخورده می‌مانند.
  const r = await prisma.$runCommandRaw({
    update: 'Product',
    updates: [
      {
        q: { price_validity_days: { $gt: CAP } },
        u: { $set: { price_validity_days: CAP } },
        multi: true,
      },
    ],
  });
  console.log('Product.price_validity_days → cap 15:', JSON.stringify(r));

  const still = await prisma.product.count({ where: { priceValidityDays: { gt: CAP } } });
  console.log('remaining over-cap:', still);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
