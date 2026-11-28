#!/usr/bin/env node
/**
 * پاک‌سازی ۲۸-۱۱ دور ۷ — حذف دیتای الکیِ بک‌فیلِ «شرایط معامله» (دور ۵):
 *   Product.seller_type / payment_types / has_analysis / shipping
 *
 * خواستهٔ مالک (دور ۷): «چون هنوز کاربرها اتریبیوت‌ها را ست نکرده‌اند، این
 * اعداد نباید دیده شوند و اطلاعات الکی نباید در سایت برای ویژگی‌ها باشد.»
 * بک‌فیل دور ۵ این چهار فیلد را با توزیع ساختگی روی ۶۲٬۷۷۹ آگهی پر کرده بود
 * (کشاورز ۱۷هزار و…) — این اسکریپت همه را به «ست‌نشده» برمی‌گرداند:
 *   • seller_type: null / حذف فیلد → «نامشخص» — فیلترها نمی‌گیرندش
 *   • payment_types: [] → پیش‌فرض نقد (مگر فروشنده بعداً چک را فعال کند)
 *   • has_analysis / shipping: false
 * شمارش فاست‌ها از این پس فقط دیتای واقعیِ واردشده از فرم پنل را می‌شمارند؛
 * صفحهٔ فیلتر پیشرفته پیام «در مرحله آزمایش» می‌دهد تا فروشنده‌ها ویژگی‌ها
 * را پر کنند.
 *
 * حذف با درایور خام مونگو (نه پرایسما) — همان الگوی بقیهٔ بک‌فیل‌ها.
 */
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env', override: true });

async function main() {
  const client = new MongoClient(process.env.DATABASE_URL, { serverSelectionTimeoutMS: 15000 });
  await client.connect();
  const P = client.db().collection('Product');

  const before = {
    seller: await P.countDocuments({ seller_type: { $in: ['کشاورز', 'تولیدکننده', 'تولیدکننده (کارخانه)', 'بسته‌بندی‌کننده', 'پخش رسمی', 'نمایندگی پخش رسمی', 'نمایندگی فروش رسمی', 'عمده‌فروش بازار', 'صادرکننده', 'واردکننده'] } }),
    pay: await P.countDocuments({ 'payment_types.0': { $exists: true } }),
    analysis: await P.countDocuments({ has_analysis: true }),
    shipping: await P.countDocuments({ shipping: true }),
  };
  console.log('قبل از پاک‌سازی:', before);

  const res = await P.updateMany(
    {},
    { $unset: { seller_type: '', payment_types: '', has_analysis: '', shipping: '' } },
  );
  console.log(`$unset روی ${res.matchedCount} سند (modified: ${res.modifiedCount})`);

  const after = {
    seller: await P.countDocuments({ seller_type: { $ne: null } }),
    pay: await P.countDocuments({ 'payment_types.0': { $exists: true } }),
    analysis: await P.countDocuments({ has_analysis: true }),
    shipping: await P.countDocuments({ shipping: true }),
  };
  console.log('بعد از پاک‌سازی (باید همه صفر باشند):', after);
  await client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
