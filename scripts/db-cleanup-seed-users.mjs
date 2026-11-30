#!/usr/bin/env node
/**
 * پاک‌سازی کاربران سید/تستی (۱-۱۲ — خواستهٔ مالک): «همه کاربران سید و
 * دیتاهایشان پاک شود». معیار سید = ساخت دستی (بدون b_user_name) و غیر ادمین.
 * کاربران ایمپورت پاسکال (b_user_name) و ادمین دست‌نخورده می‌مانند.
 *
 *   node scripts/db-cleanup-seed-users.mjs [--yes]
 *
 * بدون --yes فقط گزارش می‌دهد و هیچ چیزی حذف نمی‌کند (dry-run).
 */
import { readFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';

const ADMIN_PHONE = '09196421264';
const DRY = !process.argv.includes('--yes');

// ── env خام (الگوی db-cleanup-users.mjs) ──
const envText = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const DB_URL = envText.match(/^DATABASE_URL="?(.+?)"?$/m)?.[1];
if (!DB_URL || !DB_URL.startsWith('mongodb')) {
  console.error('DATABASE_URL معتبر در .env یافت نشد');
  process.exit(1);
}

const client = new MongoClient(DB_URL, { serverSelectionTimeoutMS: 20000 });
await client.connect();
const db = client.db();

// ── ۱. مجموع سید: دستی‌ساخته (بدون b_user_name) و غیر ادمین ──
const admin = await db.collection('User').findOne({ phone: ADMIN_PHONE });
if (!admin) {
  console.error(`ادمین ${ADMIN_PHONE} پیدا نشد — خروج.`);
  process.exit(1);
}
const doomedUsers = await db
  .collection('User')
  .find({ b_user_name: { $exists: false }, role: { $ne: 'ADMIN' }, phone: { $ne: ADMIN_PHONE } })
  .toArray();
const doomed = { $in: doomedUsers.map((u) => u._id) };

console.log(`ادمین محفوظ: ${ADMIN_PHONE} (${admin.first_name ?? ''} ${admin.last_name ?? ''})`);
console.log(`کاربران سید قابل حذف: ${doomedUsers.length}`);
for (const u of doomedUsers) {
  console.log(`  · ${u.phone} — «${u.first_name ?? ''} ${u.last_name ?? ''}»`);
}
if (doomedUsers.length === 0) {
  console.log('چیزی برای حذف نیست.');
  await client.close();
  process.exit(0);
}

// ── ۲. وابسته‌ها را جمع کن ──
const doomedLeads = (await db.collection('CrmLead').find({ user_id: doomed }).toArray()).map((l) => l._id);
const leadIds = doomedLeads.length ? { $in: doomedLeads } : null;
const doomedProducts = (await db.collection('Product').find({ user_id: doomed }).toArray());
const productIds = doomedProducts.map((p) => p.id);
const pidFilter = productIds.length ? { $in: productIds } : null;
const doomedThreads = (await db.collection('ChatThread')
  .find({ $or: [{ seller_id: doomed }, { buyer_id: doomed }] }).toArray()).map((t) => t._id);
const threadIds = doomedThreads.length ? { $in: doomedThreads } : null;
const doomedFeedback = (await db.collection('FeedbackItem').find({ user_id: doomed }).toArray()).map((f) => f._id);
const feedbackIds = doomedFeedback.length ? { $in: doomedFeedback } : null;
const doomedLists = (await db.collection('SavedList').find({ user_id: doomed }).toArray()).map((l) => l._id);
const savedListIds = doomedLists.length ? { $in: doomedLists } : null;
const doomedSavedUsers = savedListIds
  ? (await db.collection('SavedUser').find({ $or: [{ saved_list_id: savedListIds }, { target_user_id: doomed }] }).toArray()).map((s) => s._id)
  : (await db.collection('SavedUser').find({ target_user_id: doomed }).toArray()).map((s) => s._id);
const savedUserIds = doomedSavedUsers.length ? { $in: doomedSavedUsers } : null;
const doomedCatalogs = (await db.collection('UserCatalog').find({ user_id: doomed }).toArray());
const catalogIds = doomedCatalogs.map((c) => c._id);
const catalogFilter = catalogIds.length ? { $in: catalogIds } : null;
const doomedBooks = (await db.collection('UserBuyerBook').find({ user_id: doomed }).toArray());
const bookIds = doomedBooks.map((b) => b._id);
const bookFilter = bookIds.length ? { $in: bookIds } : null;
const doomedVerif = (await db.collection('VerificationOrder').find({ user_id: doomed }).toArray());
const doomedCharges = (await db.collection('ChargeOrder').find({ user_id: doomed }).toArray());

// ── ۳. برنامهٔ حذف — نام‌ها به فارسی برای گزارش ──
const plan = [
  ['CrmLeadNote', leadIds ? { lead_id: leadIds } : null, 'یاداشت‌های سرنخ'],
  ['CrmTask', leadIds ? { lead_id: leadIds } : null, 'تسک‌های پیگیری'],
  ['CrmNotification', leadIds ? { lead_id: leadIds } : null, 'اطلاع‌رسانی‌های CRM'],
  ['CrmEarning', { user_id: doomed }, 'درآمدهای بازاریابی'],
  ['ProductEditHistory', { $or: [{ user_id: doomed }, ...(pidFilter ? [{ product_id: pidFilter }] : [])] }, 'تاریخچهٔ ویرایش آگهی'],
  ['ProductView', pidFilter ? { productId: pidFilter } : null, 'بازدید آگهی‌ها'],
  ['LadderOrder', { $or: [{ user_id: doomed }, ...(pidFilter ? [{ product_id: pidFilter }] : [])] }, 'سفارش‌های نردبان'],
  ['ChatMessage', threadIds ? { thread_id: threadIds } : null, 'پیام‌های چت'],
  ['ChatThread', { $or: [{ seller_id: doomed }, { buyer_id: doomed }] }, 'مکالمات'],
  ['SupplyOffer', { $or: [{ seller_id: doomed }, { buyer_id: doomed }, ...(threadIds ? [{ thread_id: threadIds }] : [])] }, 'پیشنهادهای تامین'],
  ['CallLog', { $or: [{ caller_id: doomed }, { callee_id: doomed }, ...(pidFilter ? [{ product_id: pidFilter }] : [])] }, 'گزارش تماس'],
  ['SellerReview', { $or: [{ seller_id: doomed }, { author_id: doomed }] }, 'نظرات فروشندگان'],
  ['BComment', { seller_id: doomed }, 'نظرات باسکول'],
  ['SurveyResponse', { user_id: doomed }, 'پاسخ‌های نظرسنجی'],
  ['AdminMessage', { user_id: doomed }, 'پیام‌های ادمین→کاربر'],
  ['SupportMessage', { user_id: doomed }, 'پیام‌های پشتیبانی'],
  ['FeedbackItem', { user_id: doomed }, 'گزارش‌های بازخورد'],
  ['FeedbackUpvote', { $or: [{ user_id: doomed }, ...(feedbackIds ? [{ item_id: feedbackIds }] : [])] }, 'رای‌های بازخورد'],
  ['FavoriteProduct', { $or: [{ user_id: doomed }, ...(pidFilter ? [{ productId: pidFilter }] : [])] }, 'کالاهای نشان‌شده'],
  ['FavoriteSeller', { $or: [{ user_id: doomed }, { seller_id: doomed }] }, 'فروشندگان نشان‌شده'],
  ['Contact', { user_id: doomed }, 'مخاطبین'],
  ['SavedUserNote', savedUserIds ? { saved_user_id: savedUserIds } : null, 'یاداشت‌های CRM مخاطبین'],
  ['SavedUser', { $or: [...(savedListIds ? [{ saved_list_id: savedListIds }] : []), { target_user_id: doomed }] }, 'خریداران نشان‌شده'],
  ['SavedList', { user_id: doomed }, 'لیست‌های نشان‌شده'],
  ['SavedCatalog', { $or: [{ user_id: doomed }, ...(catalogFilter ? [{ catalog_id: catalogFilter }] : [])] }, 'کاتالوگ‌های ذخیره‌شده'],
  ['SavedBuyerBook', { $or: [{ user_id: doomed }, ...(bookFilter ? [{ buyer_book_id: bookFilter }] : [])] }, 'دفترچه‌های ذخیره‌شده'],
  ['ServiceSignup', { user_id: doomed }, 'ثبت‌نام خدمات'],
  ['WebImportSession', { user_id: doomed }, 'نشست‌های ایمپورت وب'],
  ['FollowFolder', { user_id: doomed }, 'پوشه‌های پیگیری'],
  ['FollowItem', { user_id: doomed }, 'آیتم‌های پیگیری'],
  ['BuyerCategory', { user_id: doomed }, 'دسته‌های خریدار'],
  ['ActivityLog', { user_id: doomed }, 'رویدادهای فعالیت'],
  ['Product', { user_id: doomed }, 'آگهی‌ها'],
  ['BuyRequest', { user_id: doomed }, 'درخواست‌های خرید'],
  ['VerificationOrder', { user_id: doomed }, 'سفارش‌های احراز هویت'],
  ['ChargeOrder', { user_id: doomed }, 'سفارش‌های شارژ'],
  ['PackageOrder', { user_id: doomed }, 'سفارش‌های پکیج'],
  ['WalletAdjustment', { user_id: doomed }, 'تنظیمات کیف پول'],
  ['PushSubscription', { user_id: doomed }, 'اشتراک‌های پوش'],
  ['RefreshToken', { user_id: doomed }, 'رفرش‌توکن‌ها'],
];

// فایل‌ها + بایت‌های آروان
const fileFilter = {
  $or: [
    { owner_id: doomed },
    ...(pidFilter ? [{ related_model: 'Product', related_id: { $in: productIds.map(String) } }] : []),
    ...(doomedVerif.length ? [{ related_model: 'Verification', related_id: { $in: doomedVerif.map((v) => String(v._id)) } }] : []),
    ...(doomedCharges.length ? [{ related_model: 'ChargeOrder', related_id: { $in: doomedCharges.map((c) => String(c._id)) } }] : []),
  ],
};
const doomedFiles = await db.collection('File').find(fileFilter).toArray();

// ── گزارش ──
console.log(`\n${DRY ? '── DRY-RUN (بدون --yes چیزی حذف نمی‌شود) ──' : '── حذف نهایی ──'}`);
const summary = {};
for (const [coll, filter, label] of plan) {
  if (!filter) continue;
  if (DRY) {
    summary[label] = await db.collection(coll).countDocuments(filter);
  } else {
    summary[label] = await db.collection(coll).deleteMany(filter).then((r) => r.deletedCount);
  }
}
if (!DRY) {
  // فایل‌ها — ردیف + بایت‌های آروان
  let storageDeleted = 0;
  let storageFailed = 0;
  try {
    const { buildStorage } = await import(new URL('../dist/uploads/storage.js', import.meta.url).href);
    const storage = buildStorage();
    for (const f of doomedFiles) {
      for (const key of [f.storage_key, f.thumb_storage_key]) {
        if (!key) continue;
        try { await storage.delete(key); storageDeleted++; } catch { storageFailed++; }
      }
    }
  } catch {
    storageFailed = -1; // dist نبیلد شده — بایت‌ها بعداً پاک می‌شوند
  }
  summary['فایل‌ها (ردیف)'] = await db.collection('File').deleteMany(fileFilter).then((r) => r.deletedCount);
  if (storageDeleted) summary['بایت‌های آروان'] = storageDeleted;
  if (storageFailed > 0) summary['بایت‌های ناموفق'] = storageFailed;

  // ارجاع معرف: کسی که سید او را معرفی کرده → لینک جدا شود (فیلد نال)
  const referredFix = await db.collection('User').updateMany({ referred_by_id: doomed }, { $set: { referred_by_id: null } });
  summary['ارجاع معرفِ باقی‌مانده‌ها پاک شد'] = referredFix.modifiedCount;

  summary['کاربران'] = await db.collection('User').deleteMany({ _id: doomed }).then((r) => r.deletedCount);
} else {
  summary['فایل‌ها (ردیف)'] = doomedFiles.length;
}

console.log('\n─── نتیجه ───');
for (const [k, v] of Object.entries(summary)) console.log(`  ${k}: ${v}`);

if (!DRY) {
  // ── صحت‌سنجی: هیچ سید و هیچ ردیف وابسته نمانده باشد ──
  const leftover = {
    users: await db.collection('User').countDocuments({ b_user_name: { $exists: false }, role: { $ne: 'ADMIN' }, phone: { $ne: ADMIN_PHONE } }),
    products: await db.collection('Product').countDocuments({ user_id: doomed }),
    leads: await db.collection('CrmLead').countDocuments({ user_id: doomed }),
    threads: await db.collection('ChatThread').countDocuments({ $or: [{ seller_id: doomed }, { buyer_id: doomed }] }),
  };
  console.log('\n─── باقیمانده (باید همه ۰ باشند) ───');
  for (const [k, v] of Object.entries(leftover)) console.log(`  ${k}: ${v}`);
}

const total = await db.collection('User').countDocuments({});
const imported = await db.collection('User').countDocuments({ b_user_name: { $exists: true } });
console.log(`\nجمع کاربران بعد از عملیات: ${total} (ایمپورت پاسکال: ${imported} + ادمین: ${total - imported})`);
await client.close();
console.log(DRY ? '\n🔍 dry-run — برای حذف واقعی: node scripts/db-cleanup-seed-users.mjs --yes' : '\n✅ کاربران سید و داده‌هایشان پاک شدند.');
