/**
 * وبهوک ابطال کش فرانت (on-demand revalidation — خواستهٔ مالک ۲۲-۱۲):
 *
 * بک‌اند خودش را با «تگ» فوراً بیات می‌کند، اما فرانت Next.js پاسخ
 * /products/getProductById را تا ۶۰ ثانیه (revalidate) در «کش دادهٔ نکست»
 * نگه می‌دارد — نتیجه: آگهیِ تازه‌حذف‌شده یا «عدم‌نمایش»‌شده هنوز مدتی
 * کامل و فعال دیده می‌شد (گزارش مالک: «انگار کش‌شده و دوباره نمایش
 * داده می‌شود»). این هلپر بعد از هر جهشِ وضعیت آگهی، وبهوک ابطالِ
 * فرانت را fire-and-forget صدا می‌زند؛ فرانت revalidateTag(`product-view:id`)
 * را می‌زند و همان درخواستِ بعدی صفحهٔ عمومی آگهی را از صفر می‌سازد.
 *
 * (۲۳-۱۲) مسیر وبهوک /api/revalidate → /revalidate شد: در پروداکشن
 * انجین‌اکس /api/* را مستقیم به همین بک‌اند NestJS پراکسی می‌کند و
 * درخواست وبهوک هرگز به فرانت نکست نمی‌رسید (۴۰۴ بی‌صدا از خود بک‌اند؛
 * ابطال فقط به TTL یک‌ساعتهٔ ISR سایت‌مپ تکیه می‌کرد). مسیر جدید بیرونِ
 * /api مستقیم به فرانت می‌رسد. برای دولپ/سرورهای قدیمی‌تر که هنوز
 * فقط مسیر قدیمی را دارند، fallback به همان /api/revalidate می‌ماند.
 *
 * اگر فرانت در دسترس نباشد خطا بلعیده می‌شود — بدترین حالت همان
 * تا ۶۰ثانیهٔ قدیمی است (سایت نمی‌ایستد). راس و آدرس از env.ts می‌آیند؛
 * پیش‌فرض‌ها (imach.ir / megan-revalidate) بدون تنظیم .env کار می‌کنند.
 */
import { web } from './config/env';

const WEBHOOKS = [
  `${web.URL}/revalidate`, // (۲۳-۱۲) مسیر فعال — بیرونِ /api، مستقیم به نکست
  `${web.URL}/api/revalidate`, // مسیر قدیمی — لوکال/دولپ‌های پیش از ۲۳-۱۲
] as const;

export function notifyProductChanged(productId: number | string): void {
  const id = Number(productId);
  if (!Number.isFinite(id) || id <= 0) return;
  for (const url of WEBHOOKS) {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: web.REVALIDATE_SECRET, productId: id }),
      signal: AbortSignal.timeout(4_000),
    }).catch(() => {
      /* فرانت خواب/در دسترس نیست — TTL ۶۰ثانیه‌ای فرانت نهایتاً تازه می‌کند */
    });
  }
}
