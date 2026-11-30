import { Global, Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { CacheService, TTL } from '../cache/cache.module';

/**
 * فیلتر «فروشندهٔ فعال» — جایگزین relation-filter پریسما (رفع کندی ۱۷-۱۱).
 *
 * `where: { user: { isActive: true } }` روی MongoDB به join سنگین سمت
 * درایور تبدیل می‌شود که با رشد User/Product خطی کند می‌شود — روی Atlas
 * (RTT ~۱۸۵ms) به ۲ تا ۴ ثانیه رسید و صفحهٔ لیست محصولات را فلج کرد؛
 * در حالی که کاربر غیرفعال تقریباً هیچ‌وقت وجود ندارد.
 *
 * این سرویس id کاربران غیرفعال را ۶۰ ثانیه کش می‌کند تا کوئری‌ها به‌جای
 * relation-filter از `userId: { notIn: [...] }` سبک استفاده کنند:
 * همان معنا (آگهیِ کاربر غیرفعال دیده نمی‌شود)، بدون join.
 *
 * ابطال: هر تغییر isActive در پنل ادمین تگ «users:active» را می‌بزد
 * (AdminUsersService) → فهرست در درخواست بعدی بازخوانی می‌شود.
 */
@Injectable()
export class ActiveUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  /** id کاربران غیرفعال (کش ۶۰ثانیه‌ای) */
  async inactiveUserIds(): Promise<string[]> {
    return this.cache.wrap(
      'users:inactive-ids',
      { ttlMs: TTL.MINUTE, tags: ['users:active'] },
      async () => {
        const rows = await this.prisma.user.findMany({
          where: { isActive: false },
          select: { id: true },
        });
        return rows.map((r) => r.id);
      },
    );
  }

  /** id کاربران با «عدم نمایش محصولات» (خواستهٔ مالک ۱-۱۲) — کش ۶۰ثانیه‌ای.
   *  مثل غیرفعال‌ها: نه‌در-جستجو-نه-در-دسته از طریق همان notIn سبک. ابطال:
   *  users.service روی هر تغییر products_hidden تگ «users:hidden» را می‌بزد. */
  async hiddenProductsUserIds(): Promise<string[]> {
    return this.cache.wrap(
      'users:hidden-products-ids',
      { ttlMs: TTL.MINUTE, tags: ['users:hidden'] },
      async () => {
        const rows = await this.prisma.user.findMany({
          where: { productsHidden: true },
          select: { id: true },
        });
        return rows.map((r) => r.id);
      },
    );
  }

  /** شرط آمادهٔ where — روی هر مدلی که userId ارجاع می‌دهد (Product، BuyRequest، …) */
  async activeUserWhere(): Promise<{ userId: { notIn: string[] } }> {
    return { userId: { notIn: await this.inactiveUserIds() } };
  }

  /** شرط منابع عمومی محصولات (جستجو/دسته/فیدها): غیرفعال‌ها + پنهان‌کنندگان.
   *  نمای مستقیم فروشنده (پروفایل/کاتالوگ/آگهیِ لینک‌دار) این فیلتر را نمی‌گیرد. */
  async productVisibleUserWhere(): Promise<{ userId: { notIn: string[] } }> {
    const [inactive, hidden] = await Promise.all([this.inactiveUserIds(), this.hiddenProductsUserIds()]);
    return { userId: { notIn: [...new Set([...inactive, ...hidden])] } };
  }
}

@Global()
@Module({
  providers: [ActiveUsersService],
  exports: [ActiveUsersService],
})
export class ActiveUsersModule {}
