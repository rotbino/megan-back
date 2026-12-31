import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import { CacheService } from '../common/cache/cache.module';
import { AppError } from '../common/errors/app-error';
import { LocationsService } from '../locations/locations.service';
import type { AuthUser } from '../common/guards';
import type { UpdateSettingsDto } from './dto';

/** قاعدهٔ آیدی سفارشی کاتالوگ — عین استاب سندباکس و فرانت (مودال تنظیمات) */
const CATALOGID_RE = /^[a-z0-9-]{3,30}$/;
const CATALOGID_HINT = 'آیدی کاتالوگ باید ۳ تا ۳۰ نویسه باشد؛ فقط حروف کوچک لاتین، رقم و خط تیره (-).';
const CATALOGID_TAKEN = 'این آیدی قبلاً گرفته شده است؛ یکی دیگر انتخاب کنید.';
// (۲۸-۱۲ برندبوک v8) HEX_RE حذف شد — فیلد brandColor دیگر پذیرفته نمی‌شود
const BRAND_NAME_MAX = 40;
const ICON_RE = /^[a-z0-9-]{2,30}$/;
/** سقف ذخیره‌شده‌ها — هم‌قاعدهٔ علاقه‌مندی‌ها */
const SAVED_LIMIT = 200;
/** سقف لیست ذخیره‌کنندگان — فقط شمار دقیق است، لیست همین‌قدر */
const SAVERS_TAKE = 200;

/** قالب تاریخ پاسکال — یکدست با بقیهٔ API */
const fmtDate = (d: Date | null | undefined): string =>
  d ? new Date(d).toISOString().slice(0, 19).replace('T', ' ') : '';

/** تنظیمات کاتالوگِ حل‌شده — هم‌شکل CatalogSettings فرانت (lib/types.ts) و
 *  استاب سندباکس؛ مقدار null = پیش‌فرض آیمچ. (۲۸-۱۲) brandColor حذف شد —
 *  همهٔ کاتالوگ‌ها همیشه هم‌رنگ برند آیمچ (قرمز دیواری) هستند.
 *  (۲۸-۱۲ عصر) catalogIdIsAuto اضافه شد — userName آیمچ همیشه تصادفی است
 *  (common/user-name.ts)؛ تا وقتی کاربر آدرس سفارشی تعیین نکرده true می‌ماند
 *  تا پنل با خط قرمز به انتخاب آدرس گویا (مثل ahmad) تشویقش کند. */
export interface CatalogSettingsDto {
  /** بخش آخر لینک عمومی — پیش‌فرض userName فروشنده */
  catalogId: string;
  /** true = آدرس هنوز تصادفی است (ردیف catalogId سفارشی ندارد) */
  catalogIdIsAuto: boolean;
  /** نام برند — پیش‌فرض نام کامل فروشنده */
  brandName: string | null;
  /** کلید آیکون — پیش‌فرض 'store' */
  brandIcon: string;
}

/** ردیف «کاتالوگهای ذخیره شده» پنل خریدار — دفترچهٔ تلفن */
export interface SavedCatalogRowDto {
  sellerUserName: string;
  sellerId: string;
  sellerName: string;
  avatarUrl: string | null;
  cityName: string | null;
  productCount: number;
  savedAt: string;
}

/** ردیف ذخیره‌کنندهٔ کاتالوگ — باکس «ذخیره کنندگان» صفحهٔ عمومی */
export interface CatalogSaverRowDto {
  id: string;
  userName: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  cityName: string | null;
  savedAt: string;
}

/** ردیف بازدیدکنندهٔ کاتالوگ (۳۰-۱۲) — کاربر واردشده یا مهمان */
export interface CatalogViewerRowDto {
  /** مهمان = true و user=null؛ فرانت «مهمان» نشان می‌دهد */
  guest: boolean;
  user: {
    id: string;
    userName: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    cityName: string | null;
  } | null;
  /** تاریخ/ساعت بازدید */
  at: string;
}

/** خروجی getMyReportActors — فاعلان گزارش کاتالوگ (۳۰-۱۲ خواستهٔ مالک) */
export interface CatalogActorsDto {
  /** true = بستهٔ فعال ندارد — فرانت آپ‌سل «کاربران ویژه» نشان می‌دهد */
  locked: boolean;
  /** بازدیدهای اخیر (تا ۶۰ ردیف ۳۰ روز اخیر — ping واقعی صفحهٔ عمومی) */
  viewers: CatalogViewerRowDto[];
  /** ذخیره‌کنندگان (تا ۱۰۰ ردیف اخیر) */
  savers: CatalogSaverRowDto[];
}

/** حداقل دیتای کاربر که حل تنظیمات نیاز دارد */
interface UserBrief {
  id: string;
  userName: string;
  firstName: string;
  lastName: string;
}

/** ردیف UserCatalog — همهٔ فیلدها اختیاری (ردیف = انحراف از پیش‌فرض) */
interface CatalogRow {
  catalogId: string | null;
  brandName: string | null;
  brandIcon: string | null;
}

/** آمار کاتالوگ من (۲۸-۱۲) — خروجی getMyStats پنل فروشنده */
export interface CatalogStatsDto {
  views: {
    /** کل بازدیدهای صفحهٔ کاتالوگ در ۳۰ روز (ping واقعی مرورگر) */
    total30: number;
    /** بینندهٔ یکتا — کاربر واردشده + نشست مهمان */
    unique30: number;
    /** سطل روزانه {"2026-12-28", count} — نمودار پنل */
    daily: { day: string; count: number }[];
  };
  /** ذخیره‌کنندگان کاتالوگ (همیشه) */
  savers: number;
  /** استعلام‌های دریافتی + شمار جدید */
  inquiries: { total: number; newCount: number };
  /** پربازدیدترین کالاها ۳۰ روز */
  topProducts: { productId: number; productName: string; slug: string | null; views: number }[];
  /** آگهی‌های تأییدشدهٔ فعال من */
  productCount: number;
}

/**
 * ─── کاتالوگ کاربر (خواسته مالک ۱۰-۱۱ + بازنگری دور ۲/۳) ──────────────────
 *
 * کاتالوگ فروشنده همان صفحهٔ عمومی اوست (/c/{catalogId}) — صفحهٔ مستقل
 * جداگانه‌ای وجود ندارد و «ساختن کاتالوگ» هم ندارد؛ با ثبت اولین محصول،
 * کاتالوگ خودبه‌خود هست. این سرویس فقط شخصی‌سازی (آیدی لینک، نام برند،
 * آیکون) و دفترچهٔ ذخیرهٔ خریداران را نگه می‌دارد؛ کلید همه‌جا userName
 * فروشنده است. (۲۸-۱۲) رنگ کاتالوگ از دست کاربر گرفته شد — ثابتِ برند.
 *
 * قرارداد کامل و دادهٔ نمونه در استاب سندباکس (megan-web/scripts/stub-backend.mjs)
 * مستند است — پیام‌های خطا عیناً همان‌ها هستند تا UX فرانت یکدست بماند.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly locations: LocationsService,
  ) {}

  // ─── شخصی‌سازی (پنل → مودال تنظیمات کاتالوگ) ──────────────────────────

  /** POST /catalog/getMySettings — تنظیمات خودم؛ همیشه پر با پیش‌فرض‌ها
   *  (ردیف نداشتن = همه‌چیز پیش‌فرض: آیدی userName، برند نام کامل، …). */
  async getMySettings(userId: string): Promise<{ settings: CatalogSettingsDto }> {
    const [user, row] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, userName: true, firstName: true, lastName: true },
      }),
      this.prisma.userCatalog.findUnique({
        where: { userId },
        select: CATALOG_SELECT,
      }),
    ]);
    if (!user) throw AppError.notFound('کاربر یافت نشد.');
    return { settings: this.resolvedSettings(user, row) };
  }

  /** POST /catalog/updateSettings — ذخیرهٔ تنظیمات؛ فقط فیلدهای ارسالی
   *  عوض می‌شوند. خطای ۴۰۰ (قالب) و ۴۰۹ (آیدی تکراری) با پیام فارسی —
   *  عین استاب؛ فرانت همان پیام را در مودال نشان می‌دهد. */
  async updateSettings(userId: string, dto: UpdateSettingsDto): Promise<{ settings: CatalogSettingsDto }> {
    const [user, existing] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, userName: true, firstName: true, lastName: true },
      }),
      this.prisma.userCatalog.findUnique({ where: { userId }, select: CATALOG_SELECT }),
    ]);
    if (!user) throw AppError.notFound('کاربر یافت نشد.');

    /** تغییرات مرحله‌ای — فقط بعد از عبور همهٔ ولیدیشن‌ها نوشته می‌شود */
    const patch: Partial<CatalogRow> = {};

    if (dto.catalogId !== undefined) {
      const id = String(dto.catalogId ?? '').trim().toLowerCase();
      if (!CATALOGID_RE.test(id)) throw AppError.badRequest(CATALOGID_HINT, 'INVALID_CATALOG_ID');
      if (id !== user.userName) {
        const owner = await this.catalogIdOwner(id, user.id);
        if (owner) throw AppError.conflict(CATALOGID_TAKEN, 'CATALOG_ID_TAKEN');
        patch.catalogId = id;
      } else {
        // آیدیِ برابر userName خودم = پیش‌فرض — ذخیره نمی‌شود
        patch.catalogId = null;
      }
    }
    if (dto.brandName !== undefined) {
      const bn = String(dto.brandName ?? '').trim();
      if (bn.length > BRAND_NAME_MAX) {
        throw AppError.badRequest('نام برند حداکثر ۴۰ نویسه است.', 'INVALID_BRAND_NAME');
      }
      patch.brandName = bn || null;
    }
    if (dto.brandIcon !== undefined) {
      const bi = String(dto.brandIcon ?? '').trim();
      if (bi && !ICON_RE.test(bi)) {
        throw AppError.badRequest('آیکون انتخابی شناخته نشد.', 'INVALID_BRAND_ICON');
      }
      patch.brandIcon = bi || null;
    }

    const row = existing
      ? await this.prisma.userCatalog.update({
          where: { userId },
          data: { ...patch, updatedAt: new Date() },
          select: CATALOG_SELECT,
        })
      : await this.prisma.userCatalog.create({
          // ردیف اول فقط برای انحراف‌های واقعی ساخته می‌شود — پچ خالی =
          // همه‌چیز پیش‌فرض است و ردیفی لازم نیست
          data: Object.keys(patch).length ? { userId, ...patch } : { userId },
          select: CATALOG_SELECT,
        });

    await this.invalidateSellerCaches(userId);
    return { settings: this.resolvedSettings(user, row) };
  }

  // ─── صفحهٔ عمومی /c/{id} (SSR — بدون ورود) ────────────────────────────

  /** POST /catalog/resolvePublicId — رزولو آیدی عمومی؛ id می‌تواند آیدی
   *  سفارشی یا userName فروشنده باشد. null = ناشناخته (فرانت ۴۰۴ می‌کند).
   *  کاربر غیرفعال عملاً کاتالوگ ندارد → null (عین getSeller). */
  async resolvePublicId(raw: string): Promise<{ userName: string; settings: CatalogSettingsDto } | null> {
    const id = (raw ?? '').trim().toLowerCase();
    if (!id) return null;

    // ۱) آیدی سفارشی کسی؟ (کاربر غیرفعال عملاً کاتالوگ ندارد → رد می‌شود)
    const byCustom = await this.prisma.userCatalog.findFirst({
      where: { catalogId: id },
      select: { ...CATALOG_SELECT, user: { select: { ...USER_BRIEF_SELECT, isActive: true } } },
    });
    if (byCustom?.user.isActive) {
      const { user, ...row } = byCustom;
      return { userName: user.userName, settings: this.resolvedSettings(user, row) };
    }

    // ۲) خودِ userName فروشنده؟ (تنظیمات احتمالی‌اش هم همراهش می‌آید)
    const user = await this.prisma.user.findUnique({
      where: { userName: id },
      select: { ...USER_BRIEF_SELECT, isActive: true },
    });
    if (!user?.isActive) return null;
    const row = await this.prisma.userCatalog.findUnique({
      where: { userId: user.id },
      select: CATALOG_SELECT,
    });
    return { userName: user.userName, settings: this.resolvedSettings(user, row) };
  }

  // ─── دفترچهٔ ذخیرهٔ خریدار ─────────────────────────────────────────────

  /** POST /catalog/isSaved — وضعیت دکمهٔ ذخیره برای بینندهٔ واردشده.
   *  فروشندهٔ ناشناخته/بدون ردیف → false (بدون خطا — فرانت بی‌صدا تحمل می‌کند). */
  async isSaved(userId: string, sellerUserName: string): Promise<{ saved: boolean }> {
    const catalog = await this.sellerCatalogRow(sellerUserName);
    if (!catalog) return { saved: false };
    const row = await this.prisma.savedCatalog.findUnique({
      where: { userId_catalogId: { userId, catalogId: catalog.id } },
      select: { id: true },
    });
    return { saved: row != null };
  }

  /** POST /catalog/toggleSave — ذخیره/حذف ذخیرهٔ کاتالوگ (مثل favorites).
   *  کاتالوگِ فروشنده‌ای که هنوز ردیف تنظیمات ندارد لنگرِ ذخیره‌شده‌ها را
   *  ندارد → همان‌جا یک ردیف لخت (همه پیش‌فرض) برایش ساخته می‌شود؛ برای
   *  بیننده هیچ تفاوتی ندارد چون حل تنظیمات همان پیش‌فرض می‌ماند. */
  async toggleSave(userId: string, sellerUserName: string): Promise<{ saved: boolean }> {
    const seller = await this.findSeller(sellerUserName);
    if (!seller) throw AppError.notFound('کاتالوگ یافت نشد.');
    const catalog =
      (await this.prisma.userCatalog.findUnique({
        where: { userId: seller.id },
        select: { id: true },
      })) ??
      (await this.prisma.userCatalog.create({ data: { userId: seller.id }, select: { id: true } }));

    const existing = await this.prisma.savedCatalog.findUnique({
      where: { userId_catalogId: { userId, catalogId: catalog.id } },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.savedCatalog.delete({ where: { id: existing.id } });
      // شبکهٔ فروشنده (ذخیره‌کنندگان) عوض شد — لیست/آمار همکاران فروش را نو کن
      this.cache.invalidateTag('sales-partners');
      return { saved: false };
    }

    const count = await this.prisma.savedCatalog.count({ where: { userId } });
    if (count >= SAVED_LIMIT) {
      throw AppError.badRequest(
        `حداکثر ${SAVED_LIMIT} کاتالوگ قابل ذخیره است — ابتدا برخی را حذف کنید.`,
        'SAVED_CATALOGS_FULL',
      );
    }
    await this.prisma.savedCatalog.create({ data: { userId, catalogId: catalog.id } });
    // ذخیرهٔ کاتالوگ = عضو شدن در شبکهٔ خریداران فروشنده (نقش همکار فروش،
    // ۳۱-۱۲) — شمار اعضا آستانهٔ درج در لیست را جابه‌جا می‌کند؛ کش را بشکن
    this.cache.invalidateTag('sales-partners');
    return { saved: true };
  }

  /** POST /catalog/getMySaved — «کاتالوگهای ذخیره شده» پنل خریدار:
   *  دفترچهٔ تلفن با مشاهده/تماس/چت — کارت سبک مثل علاقه‌مندی‌های فروشنده. */
  async getMySaved(userId: string): Promise<{ items: SavedCatalogRowDto[] }> {
    const rows = await this.prisma.savedCatalog.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: SAVED_LIMIT,
      include: {
        catalog: {
          include: {
            user: { select: { id: true, userName: true, firstName: true, lastName: true, cityId: true, isActive: true } },
          },
        },
      },
    });

    // فروشندهٔ غیرفعال = کاتالوگ عملاً مرده — از دفترچه می‌افتد
    const alive = rows.filter((r) => r.catalog.user.isActive);
    const sellerIds = [...new Set(alive.map((r) => r.catalog.user.id))];

    const [avatarMap, cityNames, countRows] = await Promise.all([
      this.avatarMap(sellerIds),
      this.cityNames(alive.map((r) => r.catalog.user.cityId)),
      sellerIds.length
        ? this.prisma.product.groupBy({
            by: ['userId'],
            where: { userId: { in: sellerIds }, status: 'confirmed' },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);
    const countMap = new Map(countRows.map((c) => [c.userId, c._count._all]));

    return {
      items: alive.map((r) => {
        const s = r.catalog.user;
        return {
          sellerUserName: s.userName,
          sellerId: s.id,
          sellerName: `${s.firstName} ${s.lastName}`.trim(),
          avatarUrl: avatarMap.get(s.id) ?? null,
          cityName: s.cityId != null ? (cityNames.get(s.cityId) ?? null) : null,
          productCount: countMap.get(s.id) ?? 0,
          savedAt: fmtDate(r.createdAt),
        };
      }),
    };
  }

  /** POST /catalog/getSavers — ذخیره‌کنندگان یک کاتالوگ (عمومی — لیست برای
   *  همه؛ تماس/چت فقط صاحب کاتالوگ، گیتش سمت فرانت است چون نیاز به مقایسهٔ
   *  «آیا بیننده صاحب کاتالوگ است» دارد). */
  async getSavers(sellerUserName: string): Promise<{ count: number; items: CatalogSaverRowDto[] }> {
    const catalog = await this.sellerCatalogRow(sellerUserName);
    if (!catalog) return { count: 0, items: [] };

    const [count, rows] = await Promise.all([
      this.prisma.savedCatalog.count({ where: { catalogId: catalog.id } }),
      this.prisma.savedCatalog.findMany({
        where: { catalogId: catalog.id },
        orderBy: { createdAt: 'desc' },
        take: SAVERS_TAKE,
        include: { user: { select: { id: true, userName: true, firstName: true, lastName: true, cityId: true } } },
      }),
    ]);

    const saverIds = rows.map((r) => r.user.id);
    const [avatarMap, cityNames] = await Promise.all([
      this.avatarMap(saverIds),
      this.cityNames(rows.map((r) => r.user.cityId)),
    ]);

    return {
      count,
      items: rows.map((r) => ({
        id: r.user.id,
        userName: r.user.userName,
        firstName: r.user.firstName,
        lastName: r.user.lastName,
        avatarUrl: avatarMap.get(r.user.id) ?? null,
        cityName: r.user.cityId != null ? (cityNames.get(r.user.cityId) ?? null) : null,
        savedAt: fmtDate(r.createdAt),
      })),
    };
  }

  // ─── آمار کاتالوگ من (۲۸-۱۲ «کاتالوگ حرفه‌ای») — پنل فروشنده ────────────

  /** بازدیدهای ۳۰ روز اخیر + ذخیره‌کنندگان + استعلام‌ها + پربازدیدهای کالا.
   *  همهٔ داده‌ها از ردپاهای موجود می‌آیند: ActivityLog(catalog_view) از
   *  ping صفحهٔ عمومی، ProductView از ping صفحهٔ آگهی، SavedCatalog از
   *  دکمهٔ ذخیره و CatalogInquiry از سبد استعلام. برای همهٔ بسته‌ها. */
  async getMyStats(user: AuthUser): Promise<CatalogStatsDto> {
    const me = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, userName: true },
    });
    if (!me) throw AppError.notFound('کاربر یافت نشد.');

    const since30 = new Date(Date.now() - 30 * 86_400_000);

    // بازدیدهای کاتالوگ ۳۰ روز — سطل‌بندی روزانه در JS (چند صد سطر)
    const viewRows = await this.prisma.activityLog.findMany({
      where: { type: 'catalog_view', catalogUserName: me.userName, createdAt: { gte: since30 } },
      select: { createdAt: true, userId: true, sessionId: true },
      take: 5_000,
    });
    const buckets = new Map<string, number>();
    const seenUsers = new Set<string>();
    const seenGuests = new Set<string>();
    for (const r of viewRows) {
      const day = new Date(r.createdAt).toISOString().slice(0, 10);
      buckets.set(day, (buckets.get(day) ?? 0) + 1);
      if (r.userId) seenUsers.add(r.userId);
      else if (r.sessionId) seenGuests.add(r.sessionId);
    }
    const daily = [...buckets.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([day, count]) => ({ day, count }));

    // ذخیره‌کنندگان — ردیف کاتالوگ من (سازندهٔ lazy) + شمارش
    const row = await this.prisma.userCatalog.findUnique({ where: { userId: me.id }, select: { id: true } });
    const savers = row
      ? await this.prisma.savedCatalog.count({ where: { catalogId: row.id } })
      : 0;

    // استعلام‌ها
    const [inquiriesTotal, inquiriesNew] = await Promise.all([
      this.prisma.catalogInquiry.count({ where: { sellerId: me.id } }),
      this.prisma.catalogInquiry.count({ where: { sellerId: me.id, status: 'new' } }),
    ]);

    // پربازدیدترین کالاها ۳۰ روز — فقط آگهی‌های من
    const myProducts = await this.prisma.product.findMany({
      where: { userId: me.id, status: 'confirmed' },
      select: { id: true, productName: true, slug: true },
      take: 500,
    });
    const byId = new Map(myProducts.map((p) => [p.id, p]));
    const groups =
      myProducts.length > 0
        ? await this.prisma.productView.groupBy({
            by: ['productId'],
            where: { productId: { in: myProducts.map((p) => p.id) }, createdAt: { gte: since30 } },
            _count: { _all: true },
          })
        : [];
    const topProducts = groups
      .map((g) => ({
        productId: g.productId,
        productName: byId.get(g.productId)?.productName ?? 'کالا',
        slug: byId.get(g.productId)?.slug ?? null,
        views: g._count._all,
      }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 5);

    return {
      views: {
        total30: viewRows.length,
        unique30: seenUsers.size + seenGuests.size,
        daily,
      },
      savers,
      inquiries: { total: inquiriesTotal, newCount: inquiriesNew },
      topProducts,
      productCount: myProducts.length,
    };
  }

  // ─── فاعلان گزارش کاتالوگ (۳۰-۱۲ خواستهٔ مالک) — پنل فروشنده ────────────

  /**
   * POST /catalog/getMyReportActors — «چه کسی؟» پشت شمارنده‌های گزارش:
   * بازدیدکنندگان (با تاریخ/ساعت — کاربر واردشده با نام، مهمان با برچسب
   * «مهمان») و ذخیره‌کنندگان. گیت بسته: فقط فروشندهٔ دارای بستهٔ فعال
   * (activePakageType>0 و انقضای نرسیده) لیست را می‌بیند؛ بقیه locked=true
   * می‌گیرند و فرانت آپ‌سل بسته‌ها را نشان می‌دهد.
   */
  async getMyReportActors(user: AuthUser): Promise<CatalogActorsDto> {
    const me = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, userName: true, activePakageType: true, packageExpiresAt: true },
    });
    if (!me) throw AppError.notFound('کاربر یافت نشد.');

    // گیت بسته (خواستهٔ مالک ۳۰-۱۲): فاعلان فقط برای کاربران ویژه
    const hasPackage =
      (me.activePakageType ?? 0) > 0 &&
      !!me.packageExpiresAt &&
      me.packageExpiresAt.getTime() > Date.now();
    if (!hasPackage) return { locked: true, viewers: [], savers: [] };

    const since30 = new Date(Date.now() - 30 * 86_400_000);

    // بازدیدهای اخیر — ردپای ping صفحهٔ عمومی (ActivityLog.catalog_view)
    const viewRows = await this.prisma.activityLog.findMany({
      where: { type: 'catalog_view', catalogUserName: me.userName, createdAt: { gte: since30 } },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: { userId: true, sessionId: true, createdAt: true },
    });

    // مشخصات بازدیدکنندگانِ واردشده — یک کوئری گروهی
    const memberIds = [...new Set(viewRows.map((r) => r.userId).filter((u): u is string => u != null))];
    const [members, avatarMap] = await Promise.all([
      memberIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: memberIds } },
            select: { id: true, userName: true, firstName: true, lastName: true, cityId: true, isActive: true },
          })
        : Promise.resolve([]),
      this.avatarMap(memberIds),
    ]);
    const memberMap = new Map(members.map((m) => [m.id, m]));
    const cityMap = await this.cityNames(members.map((m) => m.cityId));

    const viewers: CatalogViewerRowDto[] = viewRows.map((r) => {
      const m = r.userId != null ? memberMap.get(r.userId) : undefined;
      return {
        guest: m == null,
        user:
          m && m.isActive !== false
            ? {
                id: m.id,
                userName: m.userName,
                firstName: m.firstName,
                lastName: m.lastName,
                avatarUrl: avatarMap.get(m.id) ?? null,
                cityName: m.cityId != null ? (cityMap.get(m.cityId) ?? null) : null,
              }
            : null,
        at: fmtDate(r.createdAt),
      };
    });

    // ذخیره‌کنندگان — همان getSavers عمومی روی کاتالوگ خودم
    const savers = await this.getSavers(me.userName);

    return { locked: false, viewers, savers: savers.items };
  }

  // ─── خصوصی‌ها ────────────────────────────────────────────────────────

  /** حل تنظیمات — مقادیر ذخیره‌شده روی پیش‌فرض‌ها می‌نشینند (عین استاب):
   *  آیدی = userName، برند = نام کامل، آیکون = store. */
  private resolvedSettings(user: UserBrief, row: CatalogRow | null): CatalogSettingsDto {
    return {
      catalogId: row?.catalogId ?? user.userName,
      // آدرس سفارشی تعیین نشده = آدرس همان userName تصادفی ثبت‌نام
      catalogIdIsAuto: row?.catalogId == null,
      brandName: row?.brandName ?? `${user.firstName} ${user.lastName}`.trim(),
      brandIcon: row?.brandIcon ?? 'store',
    };
  }

  /** آیدی عمومی آزاد است؟ — تداخل با آیدی سفارشی دیگران و userName هیچ
   *  کاربری (جز خودِ مالک) ممنوع. خروجی: null (آزاد) یا id تصاحب‌کننده. */
  private async catalogIdOwner(id: string, exceptUserId: string): Promise<string | null> {
    const taken = await this.prisma.userCatalog.findFirst({
      where: { catalogId: id, userId: { not: exceptUserId } },
      select: { userId: true },
    });
    if (taken) return taken.userId;
    const user = await this.prisma.user.findUnique({ where: { userName: id }, select: { id: true } });
    return user && user.id !== exceptUserId ? user.id : null;
  }

  /** فروشندهٔ ناشناخته → null؛ بریدن کلید یکسان با استاب (trim + lower) */
  private async findSeller(sellerUserName: string): Promise<UserBrief | null> {
    const key = (sellerUserName ?? '').trim().toLowerCase();
    if (!key) return null;
    return this.prisma.user.findUnique({
      where: { userName: key },
      select: { id: true, userName: true, firstName: true, lastName: true },
    });
  }

  /** ردیف کاتالوگ فروشنده (لنگر ذخیره‌شده‌ها) — ناشناخته/ندارد → null */
  private async sellerCatalogRow(sellerUserName: string): Promise<{ id: string } | null> {
    const seller = await this.findSeller(sellerUserName);
    if (!seller) return null;
    return this.prisma.userCatalog.findUnique({
      where: { userId: seller.id },
      select: { id: true },
    });
  }

  /** کشِ پروفایل فروشنده و کارت‌های آگهی بی‌اعتبار می‌شود — شخصی‌سازی
   *  (نام برند) در صفحهٔ عمومی دیده می‌شود و باید فوراً به‌روز باشد */
  private async invalidateSellerCaches(userId: string): Promise<void> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { userName: true } });
    if (u?.userName) this.cache.invalidateTag(`seller:${u.userName.trim()}`);
    this.cache.invalidateTag('products');
  }

  /** تازه‌ترین آواتار هر کاربر — الگوی favorites (اولین ردیف desc) */
  private async avatarMap(userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const files = await this.prisma.file.findMany({
      where: { relatedModel: 'User', relatedId: { in: userIds }, fieldKey: 'avatar' },
      orderBy: { createdAt: 'desc' },
      select: { relatedId: true, url: true, thumbUrl: true },
    });
    const map = new Map<string, string>();
    for (const f of files) {
      if (f.relatedId && !map.has(f.relatedId)) map.set(f.relatedId, f.thumbUrl ?? f.url);
    }
    return map;
  }

  /** نام شهرها — join سبک با سرویس مکان‌ها */
  private async cityNames(cityIds: Array<number | null>): Promise<Map<number, string>> {
    const ids = [...new Set(cityIds.filter((c): c is number => c != null))];
    if (ids.length === 0) return new Map();
    const names = await this.locations.getNames([], ids);
    return names.cities;
  }
}

/** ستون‌های تنظیمات که سرویس می‌خواند (۲۸-۱۲ — brandColor کنار گذاشته شد) */
const CATALOG_SELECT = {
  catalogId: true,
  brandName: true,
  brandIcon: true,
} as const;

/** دیتای کاربر که حل تنظیمات نیاز دارد */
const USER_BRIEF_SELECT = {
  id: true,
  userName: true,
  firstName: true,
  lastName: true,
} as const;
