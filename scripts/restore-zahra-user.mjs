#!/usr/bin/env node
/**
 * بازیابی حساب کاربریِ کارشناس فروش «زهرا شمسی» (۱-۱۲ — پیاپیِ پاک‌سازی سید):
 * پاک‌سازی ۲۱ کاربرِ بدون b_user_name، حسابِ کارت‌بانکیِ او (09189001937 —
 * ساختهٔ ensureReferralUser هنگام ثبت کارشناس، بی‌نام) را هم برد — ولی او
 * کارشناس واقعی است و CrmSupporter/کد رفرال/ورودش به آن حساب گره خورده.
 * با همان _id قبلی (6b01aae10265752f1d591cb7) دوباره درج می‌کنیم تا همهٔ
 * ارجاع‌ها (CrmSupporter.user_id و referredById دعوت‌شده‌ها) خودشان وصل شوند.
 * کد رفرال قدیمی 97809 از یاداشت‌های SMS سرنخ‌هایش خوانده شد.
 *
 *   node scripts/restore-zahra-user.mjs
 */
import { readFileSync } from 'node:fs';
import { MongoClient, ObjectId } from 'mongodb';

const envText = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const DB_URL = envText.match(/^DATABASE_URL="?(.+?)"?$/m)?.[1];

const OLD_ID = '6b01aae10265752f1d591cb7'; // _id قبلی — CrmSupporter همین را دارد
const PHONE = '09189001937';
const REF_CODE = '97809'; // از meta.code یاداشت‌های SMS

const client = new MongoClient(DB_URL, { serverSelectionTimeoutMS: 20000 });
await client.connect();
const db = client.db();

// از قبل هست؟ (idempotent)
const existing = await db.collection('User').findOne({ _id: new ObjectId(OLD_ID) });
if (existing) {
  console.log('حساب زهرا از قبل موجود است:', existing.phone, '— خروج بدون تغییر.');
  await client.close();
  process.exit(0);
}

// userName یکتا بساز
let userName = '';
for (let i = 0; i < 20; i++) {
  const cand = 'z' + Math.random().toString(36).slice(2, 8);
  if (!(await db.collection('User').findOne({ user_name: cand }))) { userName = cand; break; }
}
if (!userName) userName = 'z' + Date.now().toString(36);

// کد رفرال ۹۷۸۰۹ هم‌اکنون آزاد است؟ (باید باشد — تنها صاحبش همین حساب بود)
const codeOwner = await db.collection('User').findOne({ referral_code: REF_CODE });
if (codeOwner) {
  console.error(`کد رفرال ${REF_CODE} متعلق به کاربر دیگری است (${codeOwner.phone}) — خروج برای بررسی دستی.`);
  process.exit(1);
}

await db.collection('User').insertOne({
  _id: new ObjectId(OLD_ID),
  phone: PHONE,
  user_name: userName,
  first_name: 'زهرا',
  last_name: 'شمسی',
  role: 'USER',
  is_verified: false,
  b_verified: false,
  mobile_verified: false,
  products_hidden: false,
  is_buyer: false,
  is_seller: true,
  is_active: true,
  referral_code: REF_CODE,
  wallet_balance: 0,
  allow_calls: true,
  created_at: new Date(),
  updated_at: new Date(),
});

// صحت: CrmSupporter به همین _id اشاره می‌کند؟
const sup = await db.collection('CrmSupporter').findOne({ user_id: new ObjectId(OLD_ID) });
console.log('بازیابی انجام شد:');
console.log(`  _id: ${OLD_ID} | phone: ${PHONE} | userName: ${userName} | referral_code: ${REF_CODE}`);
console.log(`  CrmSupporter وصل: ${sup ? `بله — «${sup.name}»` : 'نه (نامعتبر!)'}`);
console.log(`  referredById های وصل‌شونده: ${await db.collection('User').countDocuments({ referred_by_id: new ObjectId(OLD_ID) })}`);

await client.close();
console.log('✅ حساب کارشناس واقعی بازیابی شد.');
