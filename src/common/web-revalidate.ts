/**
 * وبهوک ابطال کش فرانت (on-demand revalidation — خواستهٔ مالک ۲۲-۱۲):
 *
 * بک‌اند خودش را با «تگ» فوراً بیات می‌کند، اما فرانت Next.js پاسخ
 * /products/getProductById را تا ۶۰ ثانیه (revalidate) در «کش دادهٔ نکست»
 * نگه می‌دارد — نتیجه: آگهیِ تازه‌حذف‌شده یا «عدم‌نمایش»‌شده هنوز مدتی
 * کامل و فعال دیده می‌شد (گزارش مالک: «انگار کش‌شده و دوباره نمایش
 * داده می‌شود»). این هلپر بعد از هر جهشِ وضعیت آگهی، POST /api/revalidate
 * فرانت را fire-and-forget صدا می‌زند؛ فرانت revalidateTag(`product-view:id`)
 * را می‌زند و همان درخواستِ بعدی صفحهٔ عمومی آگهی را از صفر می‌سازد.
 *
 * اگر فرانت در دسترس نباشد خطا بلعیده می‌شود — بدترین حالت همان
 * تا ۶۰ثانیهٔ قدیمی است (سایت نمی‌ایستد). راز و آدرس از env.ts می‌آیند؛
 * پیش‌فرض‌ها (imach.ir / megan-revalidate) بدون تنظیم .env کار می‌کنند.
 */
import { web } from './config/env';

export function notifyProductChanged(productId: number | string): void {
  const id = Number(productId);
  if (!Number.isFinite(id) || id <= 0) return;
  void fetch(`${web.URL}/api/revalidate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: web.REVALIDATE_SECRET, productId: id }),
    signal: AbortSignal.timeout(4_000),
  }).catch(() => {
    /* فرانت خواب/در دسترس نیست — TTL ۶۰ثانیه‌ای فرانت نهایتاً تازه می‌کند */
  });
}
