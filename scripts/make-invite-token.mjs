#!/usr/bin/env node
/**
 * ساخت توکن دعوت برای تست E2E محلی (۱-۱۲): توکن فشردهٔ جدید برای
 * کاربرِ داده‌شده (پیش‌فرض: ادمین 09196421264) + لینک کوتاه محلی.
 *   node scripts/make-invite-token.mjs [phone]
 */
import { readFileSync } from 'node:fs';

const PHONE = process.argv[2] ?? '09196421264';
const envText = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const DB_URL = envText.match(/^DATABASE_URL="?(.+?)"?$/m)?.[1];
process.env.JWT_SECRET = envText.match(/^JWT_SECRET="?(.+?)"?$/m)?.[1] ?? 'dev-secret';

const { MongoClient } = await import('mongodb');
const { signInviteToken } = await import('../dist/common/invite-token.js');

const client = new MongoClient(DB_URL, { serverSelectionTimeoutMS: 20000 });
await client.connect();
const user = await client.db().collection('User').findOne({ phone: PHONE });
if (!user) {
  console.error(`کاربر ${PHONE} پیدا نشد`);
  process.exit(1);
}
// معرف برای تست: کد رفرال یکی از کاربرانِ دارای کد (اگر باشد)
const withCode = await client.db().collection('User').findOne({ referral_code: { $exists: true, $ne: null } }, { projection: { referral_code: 1 } });
await client.close();

const token = signInviteToken({ sub: String(user._id), ref: withCode?.referral_code ?? null });
console.log(JSON.stringify({ phone: PHONE, ref: withCode?.referral_code ?? null, token, length: token.length }, null, 2));
