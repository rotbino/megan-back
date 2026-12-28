import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import {
  BillingConfig,
  DEFAULT_BILLING,
  customChargeMin,
  normalizeBilling,
} from './billing';

/**
 * updated_by ستون ObjectId است — رشتهٔ نامعتبر (خالی/«admin») خطای
 * «Malformed ObjectID» در upsert می‌دهد. مقدار نامعتبر → null (ستون اختیاری است).
 * (۲۴-۱۲ — رفع کرش تغییر رنگ برند)
 */
function safeObjectId(value: unknown): string | null {
  const s = typeof value === 'string' ? value.trim() : '';
  return /^[0-9a-fA-F]{24}$/.test(s) ? s : null;
}

/**
 * ─── تنظیمات پویای سایت (سند واحد SiteSetting) ───────────────────────────────
 *
 * همه ماژول‌ها (wallet/buyers/…) هزینه‌ها را از این سرویس می‌خوانند — نه از
 * ثابت‌های کد. کش درون‌حافظه ۱۵ ثانیه‌ای: خواندنِ هر درخواست یک کوئری اضافه
 * به Atlas تحمیل نمی‌کند؛ نوشتن ادمین کش را فوری بیات می‌کند.
 *
 * (۲۸-۱۲ برندبوک v8) کلید «brandTheme» دیگر خوانده/نوشته نمی‌شود — رنگ برند
 * ثابت «قرمز دیواری» در کد فرانت است (src/lib/theme.ts) و از هیچ سروری
 * نمی‌آید؛ اندپوینت‌های getBrandTheme/setBrandTheme حذف شدند (خواستهٔ مالک:
 * «تنظیم رنگ از ادمین بردار، بقیهٔ رنگ‌ها رو هم بردار»).
 */
@Injectable()
export class SiteSettingsService {
  private static CACHE_TTL_MS = 15_000;

  private cache: { value: BillingConfig; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** پیکربندی صورتحساب — سند نبود → با پیش‌فرضها ساخته می‌شود (idempotent) */
  async getBilling(): Promise<BillingConfig> {
    if (this.cache && Date.now() - this.cache.at < SiteSettingsService.CACHE_TTL_MS) {
      return this.cache.value;
    }
    let doc = await this.prisma.siteSetting.findUnique({ where: { id: 'main' } });
    if (!doc) {
      // مسابقه ساخت — برنده ذخیره می‌کند، بازنده مقدار موجود را می‌خواند
      doc = await this.prisma.siteSetting.upsert({
        where: { id: 'main' },
        create: { id: 'main', data: DEFAULT_BILLING as unknown as Prisma.InputJsonValue },
        update: {},
      });
    }
    const value = normalizeBilling(doc.data);
    this.cache = { value, at: Date.now() };
    return value;
  }

  /** نوشتن پیکربندی جدید (ادمین) — نرمال‌شده ذخیره می‌شود، کش بیات می‌شود */
  async updateBilling(raw: unknown, adminId: string): Promise<BillingConfig> {
    const value = normalizeBilling(raw);
    await this.prisma.siteSetting.upsert({
      where: { id: 'main' },
      create: { id: 'main', data: value as unknown as Prisma.InputJsonValue, updatedBy: safeObjectId(adminId) },
      update: { data: value as unknown as Prisma.InputJsonValue, updatedBy: safeObjectId(adminId) },
    });
    this.cache = { value, at: Date.now() };
    return value;
  }

  /** بیات کردن کش (بعد از هر تغییر) */
  invalidate(): void {
    this.cache = null;
  }

  /** شکل عمومی برای کلاینت — شامل حداقلِ محاسبه‌شدهٔ شارژ دلخواه */
  async publicBilling() {
    const cfg = await this.getBilling();
    return {
      ...cfg,
      customCharge: { ...cfg.customCharge, minAmount: customChargeMin(cfg) },
    };
  }

  // ─── آمار عمومی صفحهٔ اول (۲۴-۱۲ — خواستهٔ مالک) ──────────────────────────
  //
  // «تعداد خریداران، فروشندگان و صنف را از دیتای واقعی بگیر»:
  //   • خریداران = کل کاربران (هر عضو بالقوه خریدار)
  //   • فروشندگان = کاربرانی که حداقل یک آگهی دارند (distinct user_id روی Product)
  //   • محصولات = تعداد آگهی‌ها (به‌جای «صنف» — خواستهٔ مالک)
  // کش ۱۵ دقیقه‌ای جدا — صفحهٔ اول پرمخاطب است و distinct روی Atlas سنگین است.

  private static STATS_TTL_MS = 15 * 60_000;
  private statsCache: { value: { buyers: number; sellers: number; products: number }; at: number } | null = null;

  async publicStats(): Promise<{ buyers: number; sellers: number; products: number }> {
    if (this.statsCache && Date.now() - this.statsCache.at < SiteSettingsService.STATS_TTL_MS) {
      return this.statsCache.value;
    }
    // فروشندگان = کاربر با حداقل یک آگهی — aggregation سبک روی مونگو
    // (group یکتا، شمارش distinct user_id)؛ شمارش آگهی هم از همان respuesta
    const sellersAgg = await this.prisma
        .$runCommandRaw({
          aggregate: 'Product',
          pipeline: [
            { $match: { status: 'confirmed' } },
            { $group: { _id: '$user_id' } },
            { $count: 'sellers' },
          ],
          explain: false,
        })
        .then((r: { cursor?: { firstBatch?: Array<{ sellers?: number }> } }) => Number(r.cursor?.firstBatch?.[0]?.sellers ?? 0))
        .catch(() => 0);
    const [buyers, products] = await Promise.all([
      this.prisma.user.count({ where: { isActive: true } }),
      this.prisma.product.count({ where: { status: 'confirmed' } }),
    ]);
    const value = { buyers, sellers: sellersAgg, products };
    this.statsCache = { value, at: Date.now() };
    return value;
  }

  /** بیات آمار — بعد از ایمپورت/ایجاد آگهی‌های انبوه (اتلاس/دیمت) صدا زده می‌شود */
  invalidateStats(): void {
    this.statsCache = null;
  }
}
