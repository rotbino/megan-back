#!/usr/bin/env node
/**
 * گزارش فقط-خواندنی — تجزیهٔ کاربران دیتابیس (۱-۱۲):
 *   node scripts/db-user-stats.mjs
 * «الان چند تا کاربر سید/تستی داریم؟» — هیچ تغییری نمی‌دهد؛ فقط aggregate.
 */
import { readFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';

const envText = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const DB_URL = envText.match(/^DATABASE_URL="?(.+?)"?$/m)?.[1];
if (!DB_URL || !DB_URL.startsWith('mongodb')) {
  console.error('DATABASE_URL معتبر در .env یافت نشد');
  process.exit(1);
}

const client = new MongoClient(DB_URL, { serverSelectionTimeoutMS: 20000 });
await client.connect();
const users = client.db().collection('User');
const since = (d) => new Date(Date.now() - d * 86400000);

const total = await users.countDocuments({});
const admins = await users.find({ role: 'ADMIN' }, { projection: { phone: 1, first_name: 1, last_name: 1 } }).toArray();
const noName = await users.countDocuments({
  $and: [
    { $or: [{ first_name: '' }, { first_name: null }] },
    { $or: [{ last_name: '' }, { last_name: null }] },
  ],
});
const noNameManual = await users.countDocuments({
  $and: [
    { $or: [{ first_name: '' }, { first_name: null }] },
    { $or: [{ last_name: '' }, { last_name: null }] },
    { b_user_name: { $exists: false } },
  ],
});
const bImport = await users.countDocuments({ b_user_name: { $exists: true } });
const tempPass = await users.countDocuments({ password_is_temp: true });
const tempPassList = await users.find({ password_is_temp: true }, { projection: { phone: 1, first_name: 1, last_name: 1, b_user_name: 1 } }).toArray();
const notActive = await users.countDocuments({ is_active: false });

console.log('─── شمار کاربران (megan_online_db) ───');
console.log(`  مجموع کاربران: ${total}`);
console.log(`  ادمین‌ها: ${admins.length}`);
console.log(`  بدون نام و نام‌خانوادگی (همه): ${noName}`);
console.log(`  بدون نام و بدون ایمپورت پاسکال (= دستی/تستی): ${noNameManual}`);
console.log(`  ایمپورت پاسکال (b_user_name): ${bImport}`);
console.log(`  رمز موقت دعوت (password_is_temp): ${tempPass}`);
console.log(`  غیرفعال: ${notActive}`);

console.log('\n─── ادمین‌ها ───');
for (const a of admins) console.log(`  ${a.phone} — «${a.first_name ?? ''} ${a.last_name ?? ''}»`);

if (tempPassList.length) {
  console.log('\n─── کاربران رمز-موقت دعوت ───');
  for (const u of tempPassList) console.log(`  ${u.phone} — «${u.first_name ?? ''} ${u.last_name ?? ''}»${u.b_user_name ? ' — پاسکال' : ''}`);
}

// کاربران بدون نامِ دستی — لیست کامل (کوچک است)
const manualNoName = await users.find({
  $and: [
    { $or: [{ first_name: '' }, { first_name: null }] },
    { $or: [{ last_name: '' }, { last_name: null }] },
    { b_user_name: { $exists: false } },
  ],
}, { projection: { phone: 1, role: 1, is_active: 1, mobile_verified: 1, referral_code: 1 } }).toArray();
if (manualNoName.length) {
  console.log(`\n─── کاربران بدون نام دستی (${manualNoName.length}) ───`);
  for (const u of manualNoName) {
    const t = u._id.getTimestamp().toISOString().slice(0, 16).replace('T', ' ');
    console.log(`  ${u.phone} — ${t} — ${u.role}${u.is_active === false ? ' — غیرفعال' : ''}${u.mobile_verified ? ' — موبایل-تایید' : ''}`);
  }
}

await client.close();
