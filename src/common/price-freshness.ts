/**
 * تازگی قیمت — قاعدهٔ واحد در همهٔ نماها (ریشه‌یابی باگ ۲۷-۱۲).
 *
 * خواستهٔ مالک (۲۴-۱۲): آگهی فقط وقتی «قیمت به روز» است که حداکثر ۱۵ روز از
 * مهر آخرین تغییر قیمتش گذشته باشد — و این «پیش‌فرض» برای آگهی‌هایی است که
 * فروشنده اعتبار صریح نداده؛ سقف انتخاب صریح هم ۱۵ روز است (ولیدیشن DTO و
 * پیکر فرانت هر دو Max 15).
 *
 * باگ ۲۷-۱۲: ایمپورتر قدیمی priceValidityDays=3650 (۱۰ سال!) می‌نوشت؛ آگهی‌های
 * چند-ساله (مثلاً مهر قیمت ۱۴۰۱ در سال ۱۴۰۵) بی‌آنکه قیمتشان تازه شود برچسب
 * «قیمت به روز» می‌گرفتند و در سورت طبیعی بالا می‌ماندند. بک‌فیلِ
 * scripts/backfill-price-validity.mjs مقدارها را فیزیکی نرمال می‌کند؛ این‌جا
 * «تور ایمنی» لحظهٔ خواندن است که حتی روی رکوردهای هنوز-بک‌فیل-نشده هم قاعدهٔ
 * مالک را اجرا می‌کند — بج، سورت طبیعی، وظایف و city-market همه از همین یک
 * جا می‌خوانند.
 */

export const PRICE_VALIDITY_DEFAULT_DAYS = 15;
export const PRICE_VALIDITY_MAX_DAYS = 15;

export interface PriceFreshnessInput {
  priceUpdatedAt: Date | null;
  priceValidityDays?: number | null;
}

/** پنجرهٔ مؤثر اعتبار (روز) — پیش‌فرض ۱۵؛ مقدار خارج از سقف (بقایای ۳۶۵۰) = ۱۵ */
export function effectivePriceValidityDays(p: Pick<PriceFreshnessInput, 'priceValidityDays'>): number {
  return Math.min(p.priceValidityDays ?? PRICE_VALIDITY_DEFAULT_DAYS, PRICE_VALIDITY_MAX_DAYS);
}

/** قیمت منقضی شده؟ — مهر قیمت هست و پنجرهٔ اعتبار (سقف‌دار) گذشته باشد؛
 *  آگهی بی‌مهر قیمت (تماس بگیرید / قدیمیِ بی‌مهر) منقضی فرض نمی‌شود. */
export function isPriceExpired(p: PriceFreshnessInput, nowMs = Date.now()): boolean {
  if (!p.priceUpdatedAt) return false;
  return nowMs > new Date(p.priceUpdatedAt).getTime() + effectivePriceValidityDays(p) * 86_400_000;
}

/** قیمت معتبر است؟ — قرینهٔ isPriceExpired؛ بی‌مهر قیمت هرگز «معتبر» نیست
 *  (سورت طبیعی: معتبرها بالا، بقیه پایین). */
export function isPriceFresh(p: PriceFreshnessInput, nowMs = Date.now()): boolean {
  if (!p.priceUpdatedAt) return false;
  return nowMs <= new Date(p.priceUpdatedAt).getTime() + effectivePriceValidityDays(p) * 86_400_000;
}
