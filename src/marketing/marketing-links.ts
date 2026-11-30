/**
 * لینک‌های دعوت/کاتالوگ پنل بازاریابی — مشترکِ کنترلر و سرویس.
 *
 * خواستهٔ مالک (۱-۱۲ شب): فروشندهٔ دعوت‌شده از-قبل در آیمچ ثبت‌نام شده؛
 * بازاریاب لینکِ صفحهٔ «ورود مخصوص دعوت» را با کد رفرال خود می‌فرستد؛
 * کلیک روی هر لینکی که ?ref= دارد، کد دعوت را در کوکی چند-ماههٔ مرورگر
 * فروشنده می‌نشاند و با ورود/ثبت‌نام، کد رفرالش ذخیره می‌شود.
 */

/** دامنهٔ فرانت عمومی — در dev از .env قابل override است
 * (PUBLIC_WEB_URL=http://localhost:3000) تا لینک‌های پیامک لوکال باشند */
export function publicWebUrl(): string {
  return (process.env.PUBLIC_WEB_URL ?? 'https://imach.ir').replace(/\/+$/, '');
}

/** لینک دعوت — صفحهٔ ورود مخصوص دعوت با کد رفرال کارشناس فروش */
export function inviteLink(code: string | number): string {
  return `${publicWebUrl()}/invite-login/?ref=${code}`;
}

/** لینک کاتالوگ عمومی فروشنده با کد دعوت — بازاریاب برایش پیامک می‌کند؛
 * کلیکش هم مثل هر لینک ?ref= کد دعوت را در کوکی مرورگر فروشنده می‌نشاند */
export function catalogLink(publicId: string, code: string | number | null): string {
  const base = `${publicWebUrl()}/c/${publicId}`;
  return code ? `${base}?ref=${code}` : base;
}

/** آیدی عمومی کاتالوگ فروشنده — آیدی سفارشی (مثل 9jhkvx3d) یا userName.
 * صفحهٔ /c/{publicId} هر دو را می‌شناسد. */
export function catalogPublicIdOf(catalogId: string | null, userName: string): string {
  return catalogId ?? userName;
}
