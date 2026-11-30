/**
 * لینک‌های دعوت/کاتالوگ پنل بازاریابی — مشترکِ کنترلر و سرویس.
 *
 * خواستهٔ مالک (۱-۲ نهایی): لینک اصلی که برای فروشنده فرستاده می‌شود
 * لینکِ ورود مستقیمِ توکن‌دار است — کلیک روی آن یعنی ورود خودکار و دیدنِ
 * مستقیم فهرست محصولات خودش (بدون شماره، بدون رمز؛ رمز بعداً در پنل از او
 * خواسته می‌شود). لینک عمومیِ سهم‌گستره‌ی کارشناس (بدون هدف مشخص) همان
 * صفحهٔ اصلی سایت با کد رفرال می‌ماند؛ پنل و کاتالوگ در «لینک‌های دیگر»
 * برای نیاز بازاریاب می‌مانند.
 */

/** دامنهٔ فرانت عمومی — در dev از .env قابل override است
 * (PUBLIC_WEB_URL=http://localhost:3000) تا لینک‌های پیامک لوکال باشند */
export function publicWebUrl(): string {
  return (process.env.PUBLIC_WEB_URL ?? 'https://imach.ir').replace(/\/+$/, '');
}

/** لینک اصلی دعوت — ورود مستقیمِ توکن‌دار (خواستهٔ مالک ۱-۲ نهایی):
 *  فروشنده فقط کلیک می‌کند؛ /i/توکن پشت صحنه معتبر می‌شود، او را وارد
 *  می‌کند و مستقیم فهرست محصولاتش را نشان می‌دهد.
 *  کوتاه‌ترین ممکن (خواستهٔ مالک ۱-۱۲ — هزینهٔ پیامک و ترسِ لینک طولانی):
 *  دامنه + مسیر یک‌حرفی + توکن فشردهٔ ۴۰ کاراکتری ≈ ۵۹ کاراکتر کل. */
export function inviteLoginLink(token: string): string {
  return `${publicWebUrl()}/i/${token}`;
}

/** لینک عمومی سهم‌گستره (بدون هدف مشخص — «زیرمجموعه من») — صفحهٔ اصلی سایت
 * با کد رفرال کارشناس فروش؛ هر که وارد شود/ثبت‌نام کند زیرمجموعهٔ او می‌شود */
export function siteLink(code: string | number): string {
  return `${publicWebUrl()}/?ref=${code}`;
}

/** لینک پنل محصولات با کد رفرال — «لینک‌های دیگر» برای نیاز بازاریاب */
export function panelProductsLink(code: string | number | null): string {
  const base = `${publicWebUrl()}/panel/products`;
  return code ? `${base}?ref=${code}` : base;
}

/** لینک کاتالوگ عمومی فروشنده با کد دعوت — «لینک‌های دیگر»؛ کلیکش هم مثل
 * هر لینک ?ref= کد دعوت را در کوکی مرورگر فروشنده می‌نشاند */
export function catalogLink(publicId: string, code: string | number | null): string {
  const base = `${publicWebUrl()}/c/${publicId}`;
  return code ? `${base}?ref=${code}` : base;
}

/** آیدی عمومی کاتالوگ فروشنده — آیدی سفارشی (مثل 9jhkvx3d) یا userName.
 * صفحهٔ /c/{publicId} هر دو را می‌شناسد. */
export function catalogPublicIdOf(catalogId: string | null, userName: string): string {
  return catalogId ?? userName;
}
