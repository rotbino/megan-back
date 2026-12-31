import { Injectable } from '@nestjs/common';
import { ActiveUsersService } from '../common/active-users/active-users.module';
import { Prisma, type Product } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { CacheService, TTL } from '../common/cache/cache.module';
import { AppError } from '../common/errors/app-error';
import { buskolIdsForKey, isTaxonomyKey, v2KeyForBuskol, v2PathForKey } from '../common/taxonomy';
import { buildSearchPlan, normalizeFa, tokenVariants } from '../common/search-fa';
import { computeProfitPercent, normalizeTiers, type TieredDiscount } from '../common/consumer-price';
import { CategoriesService } from '../categories/categories.service';
import { LocationsService } from '../locations/locations.service';
import { UploadsService } from '../uploads/uploads.service';
import { CallsService } from '../calls/calls.service';
import { PresenceService } from '../presence/presence.service';
import { normSellerType } from '../admin/ads-report/dto';
import { SecurityService } from '../security/security.service';
import type { AuthUser } from '../common/guards';
import type {
  BulkUpdatePricesDto,
  CreateProductDto,
  GetProductListDto,
  GetRelatedProductsDto,
  GetSellersFeedDto,
  GetSellerProductsDto,
  UpdateMyPriceDto,
  UpdateMyProductDto,
} from './dto';
import { effectivePakageType } from '../packages/packages.service';
import {
  effectivePriceValidityDays,
  isPriceExpired as priceExpiredOf,
  isPriceFresh as priceFreshOf,
} from '../common/price-freshness';
import { notifyProductChanged } from '../common/web-revalidate';
import { effectiveAttrs } from '../admin/ads-report/taxonomy-v2';
import {
  ELEVATED_BOOST,
  LADDER_BOOST,
  freshnessScore,
  locationScore,
  typeMatchScore,
  volumeScore,
} from '../common/matching/match-score';

/** (۲۸-۱۲ — خواستهٔ مالک) ثبت آگهی برای همه نامحدود است؛ ظرفیت حذف شد.
 *  capacity=-1 در پاسخ getMyProducts یعنی «نامحدود» (همهٔ کاربران) */
export const UNLIMITED_CAPACITY = -1;
const PER_PAGE_DEFAULT = 16;
/** سقف اسکن سورت «مطابق نیاز من» — رتبه‌بندی در حافظه؛ دادهٔ فعلی بازار
 *  بسیار کوچک‌تر است، سقف فقط حفاظت مقیاس است (خواستهٔ مالک ۱۱-۱۱) */
const MATCH_SCAN_CAP = 1000;

/** سقف اسکن سورت طبیعی fresh-first (۲۴-۱۲) — مثل match؛ ۲۰۰۰ ردیف کافی است
 *  چون منقضی‌ها همه در انتهای همین پنجره نمی‌گنجند، نتیجه صفحه‌های اول
 *  («مرتبط‌ترین» پیش‌فرض) دقیق است؛ صفحات عمیقِ بدون اعتبار قیمت همان ترتیب
 *  مونگو را می‌بینند — عیب قابل‌قبول برای جبران نداشتن پرچم محاسبه‌شده. */
const NATURAL_FRESH_SCAN_CAP = 2000;

/** «جدیدترین» = تاریخ ثبت آگهی (خواستهٔ مالک ۱۸-۱۱): صدها آگهی تازه ایمپورت
 *  شده بود اما بالای «جدیدترین»، آگهی‌های چندسالهٔ پاسکالی نشسته بودند که
 *  فروشنده‌شان همان روز قیمتش را باز کرده بود — سورت قبلی (مهر آپدیت قیمت
 *  اولویت‌دار) دقیقاً رفتار خود پاسکال را آینه می‌کند: آگهی قدیمی + ری‌پرایس
 *  = همیشه صفحهٔ اول. تاریخ ثبت (created_at = p_created_at پاسکال برای
 *  ایمپورت‌ها، لحظهٔ ثبت برای آگهی‌های خودمان) تنها مهرِ «جدید بودن آگهی»
 *  است؛ مهر قیمت فقط tie-break می‌ماند و تازگی قیمت همچنان روی کارت محصول
 *  و بج انقضا دیده می‌شود. (مهر updated_at پایهٔ سورت نیست — قابل‌آلودگی به
 *  «اکنون» توسط اسکریپت‌های نگهداری؛ گزارش مالک ۱۵-۱۱) */
const NEWEST_ORDER: Prisma.ProductOrderByWithRelationInput[] = [
  { createdAt: 'desc' },
  { priceUpdatedAt: 'desc' },
];
/** سورت طبیعی (۲۴-۱۲ — خواستهٔ مالک «کاربر را مجبور کن قیمتش را به‌روز نگه
 *  دارد وگرنه حتی با نردبان/ویژه می‌رود پایین»):
 *  ۱) قیمتِ معتبر (منقضی‌نشده) بالاتر از هر چیز — حتی بالاتر از نردبان/ویژه
 *  ۲) در میان معتبرها: نردبان، بعد ویژه، بعد بقیه (به ترتیب جدیدترین قیمت)
 *  ۳) منقضی‌ها همه در پایان — همان ترتیب داخلی (نردبان ← ویژه ← جدیدترین)
 * «معتبر» یعنی مهر قیمت + پنجرهٔ اعتبار نگذشته باشد؛ فقط جدیدترین
 *  به‌روزرسانی نیست — اعتبار داشتن کافی است (خواستهٔ مالک). بی‌مهر قیمت
 *  (تماس بگیرید/پاسکالیِ قدیمی) معتبر شمرده نمی‌شود.
 *  اجرا: پرچم محاسبه‌شده در مونگو نداریم؛ صفحاتِ سورت طبیعی با scan سقف‌دار
 *  در حافظه مرتب می‌شوند (عین rankByNeed)؛ سورت «جدیدترین» دست‌نخورده. */
const NATURAL_ORDER: Prisma.ProductOrderByWithRelationInput[] = [
  { isLadder: 'desc' },
  { isElevated: 'desc' },
  ...NEWEST_ORDER,
];

/** قیمت معتبر است؟ — مهر قیمت هست و پنجرهٔ اعتبار (سقف‌دار — باگ ۳۶۵۰های
 *  ایمپورتی ۲۷-۱۲) نگذشته باشد؛ قاعدهٔ واحد در common/price-freshness */
const isPriceFresh = priceFreshOf;

/** رتبهٔ بستهٔ سورت طبیعی (کوچک‌تر = بالاتر): [fresh, ladder, elevated] */
const freshTier = (p: { priceUpdatedAt: Date | null; priceValidityDays?: number | null; isLadder: boolean; isElevated: boolean }): number =>
    (isPriceFresh(p) ? 0 : 1) * 4 + (p.isLadder ? 0 : 1) * 2 + (p.isElevated ? 0 : 1);

/** مرتب‌سازی طبیعی در حافظه — سورت fresh-first با tie-break ماندگار */
const naturalSortFresh = (rows: Product[]): Product[] =>
    rows
        .map((p, i) => ({ p, i, tier: freshTier(p), at: new Date(p.priceUpdatedAt ?? p.createdAt).getTime() }))
        .sort((a, b) => a.tier - b.tier || b.at - a.at || a.i - b.i)
        .map((x) => x.p);
const PRODUCT_START_ID = 3_000_000; // بالاتر از idهای پاسکال — seed شمارنده را دقیق‌تر می‌گذارد

/** دورهٔ خرید دفتر → ضریب معادل ماهانه (تقریبی) — فید فروشندگان خریدار */
const PERIOD_PER_MONTH: Record<string, number> = {
  daily: 30,
  weekly: 4,
  monthly: 1,
  yearly: 1 / 12,
  occasional: 1,
};

/** یک نیاز خرید نرمال‌شده — از دفتر خرید دوره‌ای یا درخواست فوریِ تأییدشده */
interface BuyerNeed {
  /** دستهٔ نیاز — «گروه کالا»ی خود کاربر (خواستهٔ مالک ۱۸-۱۱) */
  leafId: number;
  /** نوع کالا (نام Good یا name درخواست فوری) — null = هر نوعی از همین کالا */
  type: string | null;
  /** حجم معادل ماهانه نرمال‌شده */
  monthlyAmount: number;
  unit: string;
}

/** ردپای فعالیت کاربر — زیربنای فید بدون درخواست (خواستهٔ مالک ۱۸-۱۱) */
interface ActivitySignals {
  /** دسته‌های کالاهایی که کاربر دیده است */
  viewedCats: Set<number>;
  /** دسته‌های جستجو/بازدیدشدهٔ کاربر */
  searchedCats: Set<number>;
  /** کل سیگنال‌ها برای چیپ دسته‌ها */
  categoryIds: number[];
}

/** انقضای قیمت (خواسته مالک ۷-۱۱ دور هفدهم؛ سقف‌دار ۲۷-۱۲): مهر آخرین تغییر
 *  قیمت + پنجرهٔ اعتبار (سقف ۱۵ — باگ ۳۶۵۰های ایمپورتی) گذشته باشد ⇒ منقضی.
 *  آگهی‌های قدیمیِ بدون مهر منقضی فرض نمی‌شوند؛ قاعدهٔ واحد در common/price-freshness */
const isPriceExpired = priceExpiredOf;

/** اسنپ‌شات فیلدهای حساسِ تاریخچه — قیمت/حداقل فروش/موجودی (خواسته مالک ۳-۱۱) */
function historySnapshot(p: {
  productName: string;
  stock: number;
  minSaleAmount: number;
  minSalePrice: number;
}) {
  return {
    productName: p.productName,
    stock: p.stock,
    minSaleAmount: p.minSaleAmount,
    minSalePrice: p.minSalePrice,
  };
}

/** شکل عمومی DTO — camelCase منطبق تایپ‌های فرانت (types.ts) */
export interface ProductDto {
  id: number;
  productName: string;
  slug: string;
  description: string;
  stock: number;
  minSalePrice: number;
  minSaleAmount: number;
  unit: string;
  categoryId: number;
  categoryName: string;
  subCategoryId: number;
  subCategoryName: string;
  /** (۲۶-۱۱) دستهٔ عمومی آیمچ — مشتق از نگاشت استاتیک در لحظهٔ خواندن؛
   *  فارسی‌های باسکول بالای پشت صحنه می‌مانند و سایت فقط این فیلدها را نشان
   *  می‌دهد (v2Path مثل [کشاورزی و باغبانی، حبوبات، نخود]) */
  v2Key: string | null;
  v2Path: string[];
  v2LeafName: string | null;
  provinceId: number | null;
  provinceName: string;
  cityId: number | null;
  cityName: string;
  myuserId: string;
  seller: {
    id: string;
    userName: string;
    firstName: string;
    lastName: string;
    activePakageType: 0;
    isVerified: boolean;
    /** تصویر پروفایل فروشنده — در product-view کنار نام نمایش داده می‌شود
     *  (خواستهٔ مالک ۱۴-۱۱)؛ اگر ست نشده باشد null و کلاینت آیکون می‌گذارد */
    avatarUrl: string | null;
  };
  isLadder: boolean;
  isElevated: boolean;
  hasVideo: boolean;
  isOld: boolean;
  viewCount: number;
  /** (۱۹-۱۱) عدم نمایش موقت به دست مالک — از نما/جستجوی عمومی کنار است */
  ownerPaused: boolean;
  /** اعتبار قیمت به روز + مهر آخرین تغییر قیمت + پرچم انقضا (۷-۱۱ دور هفدهم) */
  priceValidityDays: number;
  priceUpdatedAt: string;
  priceExpired: boolean;
  createdAt: string;
  updatedAt: string;
  photos: string[];
  photoThumbs: string[];
  status: string;
  features?: Array<{ key: string; value: string }>;
  rejectionReasons?: string[];
  /** (۲۸-۱۱ دور ۵/۷) شرایط معاملهٔ عمده — فرم ویرایش برای پیش‌پر کردن همین‌ها را می‌خواند */
  sellerType?: string | null;
  paymentTypes?: string[];
  hasAnalysis?: boolean;
  shipping?: boolean;
  /** (۲۹-۱۱) هزینهٔ ارسال با چه کسی است؟ — فقط با shipping */
  shippingPayer?: 'خریدار' | 'فروشنده' | null;
  commissionSale?: boolean;
  /** (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — null = اعلام‌نشده */
  consumerUnitAmount?: number | null;
  consumerUnit?: string | null;
  consumerPrice?: number | null;
  tieredDiscounts?: TieredDiscount[] | null;
  /** denorm — حاشیه سود خریدار (٪)؛ فیلتر «حاشیه سود» در بازار */
  profitPercent?: number | null;
}

/** قالب تاریخ پاسکال: «YYYY-MM-DD HH:mm:ss» */
const fmtDate = (d: Date | null | undefined): string =>
  d ? new Date(d).toISOString().slice(0, 19).replace('T', ' ') : '';

/**
 * نام‌های join‌شده برای نمایش — رکورد Product فقط شناسه دارد (رابطه یک‌به‌چند
 * User↔Product با user_id)؛ این نام‌ها در لحظه خواندن ساخته می‌شوند.
 */
interface NameMaps {
  users: Map<string, { userName: string; firstName: string; lastName: string; isVerified: boolean; avatarUrl: string | null }>;
  cats: Map<number, string>;
  provs: Map<number, string>;
  cities: Map<number, string>;
}

const EMPTY_MAPS: NameMaps = {
  users: new Map(),
  cats: new Map(),
  provs: new Map(),
  cities: new Map(),
};

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly categories: CategoriesService,
    private readonly locations: LocationsService,
    private readonly uploads: UploadsService,
    private readonly calls: CallsService,
    private readonly presence: PresenceService,
    private readonly security: SecurityService,
    private readonly activeUsers: ActiveUsersService,
  ) {}

  // ─── لیست عمومی ────────────────────────────────────────────────────────────

  /**
   * POST /products/getProductList — فیلتر دسته (با فرزندان) + استان/شهر + جستجو؛
   * سورت «مرتبط‌ترین» = نردبان ← ویژه ← تازه‌ترین قیمت (تاریخ مؤثر =
   * مهر آپدیت قیمت — همان چیزی که کارت نشان می‌دهد)؛ صفحه‌بندی.
   * کش ۳۰ثانیه‌ای با تگ products — هر ثبت/حذف/آپلود عکس بیاتش می‌کند.
   *
   * سورت «مطابق نیاز من» (خواستهٔ مالک ۱۱-۱۱): ورود خریدار از «درخواست‌های
   * خرید من» با زمینهٔ نیاز (نوع + حجم + مکان)؛ امتیاز هر آگهی = تطابق نوع
   * (۳۰) + تطابق حجم/موجودی (۰تا۲۵) + نزدیکی (۰تا۱۵) + بوست نردبان (۲۵) و
   * فروشندهٔ ویژه (۱۲) — طبقه‌بندی SQL ممکن نیست (رابطهٔ وزنی واحد‌ها و احتوای
   * متن)، پس تا سقف MATCH_SCAN_CAP ردیف با ترتیب طبیعی اسکن و در حافظه
   * رتبه‌بندی می‌شود؛ نتیجه فقط ردیف‌های همان صفحه hydrate می‌شوند.
   */
  async getProductList(dto: GetProductListDto) {
    const page = dto.page ?? 1;
    const pageSize = dto.pageSize ?? PER_PAGE_DEFAULT;
    const sort = dto.sort === 'newest' ? 'newest' : dto.sort === 'match' ? 'match' : 'related';

    return this.cache.wrap(
      `products:list:${JSON.stringify(dto)}`,
      // ۶۰ثانیه — این داده‌ها آینهٔ ایمپورت‌اند؛ ویرایش واقعی کاربر تگ products را
      // بیات می‌کند و همان لحظه بازخوانی می‌شود (رفع کندی ۱۷-۱۱)
      { ttlMs: 2 * TTL.SHORT, tags: ['products'] },
      async () => {
        // فیلتر فروشندهٔ فعال بدون join پریسما — id غیرفعال‌ها کش ۶۰ثانیه‌ای
        // (relation-filter «user: { isActive: true }» روی Atlas ۲-۴ ثانیه بود)
        // آگهی‌های «عدم نمایش» (۱۹-۱۱) هم مثل همیشه از فهرست عمومی کنارند
        const where: Prisma.ProductWhereInput = {
          status: 'confirmed',
          ownerPaused: false,
          ...(await this.activeUsers.productVisibleUserWhere()),
        };

        // فیلتر دسته — «کلید v2 تاکسونومی آیمچ» (۲۶-۱۱): مقدار ASCII نقطه‌گذر
        // است و مستقیم به idهای باسکولِ همان گره ترجمه می‌شود (باسکول پشت صحنه
        // می‌ماند). مقدار فارسی = slug/نام باسکول (مسیر پشتیبان ادمین/دیتای کهنه)
        if (dto.categorySlug) {
          if (isTaxonomyKey(dto.categorySlug)) {
            const v2Ids = buskolIdsForKey(dto.categorySlug) ?? [];
            if (v2Ids.length === 0) return { items: [], total: 0, page, pageCount: 0 };
            where.OR = [
              { subCategoryId: { in: v2Ids } },
              { categoryId: { in: v2Ids } },
            ];
          } else {
            const ids = await this.categories.getSubtreeIds(dto.categorySlug);
            if (ids.length === 0) return { items: [], total: 0, page, pageCount: 0 };
            where.OR = [
              { subCategoryId: { in: ids } },
              { categoryId: { in: ids } },
            ];
          }
        }

        // جستجو — (۳۱-۱۲) موتور توکنی: AND همهٔ واژه‌های معنادار روی نام +
        // شاخهٔ دسته (نام دسته شامل هر توکن)؛ «قیمت/خرید/عمده» و ترتیب
        // واژه‌ها دیگر تطابق را نمی‌کشند و رقم فارسی هم می‌خورد.
        const s = dto.s?.trim();
        if (s) {
          const plan = buildSearchPlan(s);
          const catIds = plan.tokens.length
            ? await this.categories.searchCategoryIdsByTokens(plan.tokens, s)
            : [];
          const textMatch: Prisma.ProductWhereInput[] = plan.whereAll
            ? [
                plan.whereAll as Prisma.ProductWhereInput,
                ...(catIds.length > 0
                  ? [{ subCategoryId: { in: catIds } }, { categoryId: { in: catIds } }]
                  : []),
              ]
            : [];
          if (textMatch.length > 0) {
            if (where.OR) {
              // دسته + جستجو همزمان → AND داخلی
              const catFilter = where.OR;
              where.AND = [{ OR: catFilter }, { OR: textMatch }];
              delete where.OR;
            } else {
              where.OR = textMatch;
            }
          }
        }

        if (dto.provinceId) where.provinceId = dto.provinceId;
        if (dto.cityId) where.cityId = dto.cityId;

        // نردبان منقضی عملاً غیرفعال است — فیلتر زنده
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : []),
          { OR: [{ isLadder: false }, { ladderExpiresAt: { gt: new Date() } }] },
        ];

        // (۲۴-۱۲) سورت طبیعی = fresh-first — قیمتِ معتبر بالاتر از نردبان/ویژه.
        // پرچم «اعتبار قیمت» در مونگو محاسبه نمی‌شود؛ پس برای سورت طبیعی، اسکن
        // سقف‌دار + مرتب‌سازی در حافظه (naturalSortFresh) — عین مسیر match.
        // سورت «جدیدترین» همان NEWEST_ORDER مستقیم مونگو می‌ماند.
        const orderBy: Prisma.ProductOrderByWithRelationInput[] =
          sort === 'newest' ? NEWEST_ORDER : NATURAL_ORDER; // «مرتبط‌ترین» — خواسته مالک (۳۰-۱۰)

        // ── «مطابق نیاز من» — رتبه‌بندی در حافظه روی اسکن سقف‌دار ──
        let rows;
        let total: number;
        if (sort === 'match') {
          const [cnt, scanned] = await Promise.all([
            this.prisma.product.count({ where }),
            this.prisma.product.findMany({
              where,
              orderBy, // ترتیب طبیعی — زیربنای tie-break پایدار صفحه‌ها
              take: MATCH_SCAN_CAP,
            }),
          ]);
          total = cnt;
          rows = this.rankByNeed(scanned, dto).slice((page - 1) * pageSize, page * pageSize);
        } else if (sort === 'newest') {
          [total, rows] = await Promise.all([
            this.prisma.product.count({ where }),
            this.prisma.product.findMany({
              where,
              orderBy,
              skip: (page - 1) * pageSize,
              take: pageSize,
            }),
          ]);
        } else {
          // سورت طبیعی («مرتبط‌ترین»): اسکن سقف‌دار + fresh-first در حافظه —
          // آگهیِ منقضی‌قیمت هرگز بالای آگهیِ معتبر نمی‌نشیند (خواستهٔ مالک ۲۴-۱۲)
          const [cnt, scanned] = await Promise.all([
            this.prisma.product.count({ where }),
            this.prisma.product.findMany({
              where,
              orderBy: NEWEST_ORDER, // زیربنای پایدار صفحه‌ها (id ازNewest)
              take: NATURAL_FRESH_SCAN_CAP,
            }),
          ]);
          total = cnt;
          rows = naturalSortFresh(scanned).slice((page - 1) * pageSize, page * pageSize);
        }

        const pageCount = Math.max(1, Math.ceil(total / pageSize));
        // گالری + نام‌ها موازی — هر دو فقط به ردیف‌های همین صفحه نیاز دارند
        const [gallery, names] = await Promise.all([
          this.uploads.galleryMap(rows.map((r) => r.id)),
          this.hydrateNames(rows),
        ]);
        return {
          items: rows.map((r) => this.toDto(r, gallery.get(r.id) ?? [], names)),
          total,
          page,
          pageCount,
        };
      },
    );
  }

  /**
   * رتبه‌بندی آگهی‌ها بر اساس نیاز خریدار (فرمول مشترک match-score) — دو سطح:
   *  ۱. تیغهٔ نوع: اگر نوع کالا در درخواست مشخص است، آگهی‌های همان نوع
   *     («اول سیب‌زمینی‌های آگریا» — خواستهٔ مالک ۱۱-۱۱) همیشه بالای بقیه.
   *  ۲. داخل هر تیغه: حجم/موجودی (۰تا۲۵) + نزدیکی (۰تا۱۵) + بوست نردبان (۲۵)
   *     و فروشندهٔ ویژه (۱۲) — پرداختی‌ها دیده می‌شوند ولی تیغهٔ نوع را رد نمی‌کنند.
   * tie-break = ترتیب طبیعی ورودی (نردبان ← ویژه ← جدیدترین) تا صفحه‌بندی پایدار
   * بماند. هیچ آگهی‌ای حذف نمی‌شود — فقط اولویت جابه‌جا می‌شود.
   */
  private rankByNeed(rows: Product[], dto: GetProductListDto): Product[] {
    const wantType = dto.matchType?.trim() ? dto.matchType.trim() : null;
    return rows
      .map((r, i) => {
        const typeScore = typeMatchScore(wantType, r.productName);
        let score = typeScore;
        if (dto.matchAmount != null) {
          score += volumeScore(
            dto.matchAmount,
            dto.matchUnit ?? '',
            r.stock,
            Math.max(1, r.minSaleAmount),
            r.unit,
          );
        }
        score += locationScore(dto.nearProvinceId, dto.nearCityId, r.provinceId, r.cityId);
        // نردبانِ فعال — فیلتر where انقضای نردبان را زنده نگه داشته است
        if (r.isLadder) score += LADDER_BOOST;
        if (r.isElevated) score += ELEVATED_BOOST;
        // تیغهٔ نوع — ۱ = همان نوعِ درخواست (وقتی نوعی مشخص است)
        const tier = wantType ? (typeScore > 0 ? 1 : 0) : 0;
        return { r, i, tier, score };
      })
      .sort((a, b) => b.tier - a.tier || b.score - a.score || a.i - b.i)
      .map((x) => x.r);
  }

  // ─── فید «فروشندگان» خریدار (خواستهٔ مالک ۱۸-۱۱) ──────────────────────────

  async getSellersFeed(user: AuthUser, dto: GetSellersFeedDto) {
    const page = dto.page ?? 1;
    const pageSize = dto.pageSize ?? PER_PAGE_DEFAULT;
    const sort = dto.sort === 'related' || dto.sort === 'newest' ? dto.sort : 'match';

    // ۱) نیازهای خریدار — دفتر خرید دوره‌ای + درخواست‌های فوری (هر دو confirmed)
    const [bookRows, reqRows, me] = await Promise.all([
      this.prisma.buyerCategory.findMany({
        where: { userId: user.id, status: 'confirmed' },
        select: { categoryId: true, goodId: true, volumeMin: true, period: true, unit: true },
      }),
      this.prisma.buyRequest.findMany({
        where: { userId: user.id, status: 'confirmed' },
        select: { categoryId: true, name: true, requirementAmount: true, unit: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.user.findUnique({
        where: { id: user.id },
        select: { provinceId: true, cityId: true },
      }),
    ]);

    // نام انواع کالا (Good) برای ردیف‌های دفتر
    const goodIds = [...new Set(bookRows.map((b) => b.goodId).filter((g): g is number => g != null))];
    const goods = goodIds.length
      ? await this.prisma.good.findMany({ where: { id: { in: goodIds } }, select: { id: true, name: true } })
      : [];
    const goodName = new Map(goods.map((g) => [g.id, g.name]));

    const leafIds = [...new Set([...bookRows.map((b) => b.categoryId), ...reqRows.map((r) => r.categoryId)])];

    // نیاز نرمال‌شده — حجم دوره‌ای به معادل ماهانه؛ فوری یکباره همان مقدار
    const needs: BuyerNeed[] = [];
    for (const b of bookRows) {
      needs.push({
        leafId: b.categoryId,
        type: b.goodId != null ? (goodName.get(b.goodId) ?? null) : null,
        monthlyAmount: Math.max(1, Math.round(b.volumeMin * (PERIOD_PER_MONTH[b.period] ?? 1))),
        unit: b.unit,
      });
    }
    for (const r of reqRows) {
      needs.push({
        leafId: r.categoryId,
        type: r.name?.trim() || null,
        monthlyAmount: Math.max(1, r.requirementAmount),
        unit: r.unit,
      });
    }
    const hasRequests = needs.length > 0;

    // ۲) فیلتر پایه — confirmed + فروشندهٔ فعال + نردبانِ زنده
    const andParts: Prisma.ProductWhereInput[] = [
      { OR: [{ isLadder: false }, { ladderExpiresAt: { gt: new Date() } }] },
    ];

    /** مجموعهٔ دسته‌های مجاز — «فقط گروه کالاهایی که کاربر در لیست خرید خودش دارد»
     *  (خواستهٔ مالک ۱۸-۱۱): خودِ دستهٔ هر نیاز — آگهی روی خودش (subCategoryId)
     *  یا روی فرزندانش (categoryId)؛ گروه‌های خواهر (گردو در برابر پسته) و
     *  شاخهٔ والد جارو نمی‌شوند */
    if (hasRequests) {
      const leafIdSet = [...new Set(needs.map((n) => n.leafId))];
      andParts.push({
        OR: [
          { subCategoryId: { in: leafIdSet } },
          { categoryId: { in: leafIdSet } },
        ],
      });
    }

    // فیلتر دستهٔ انتخابی (چیپ) — تقاطع subtree با دسته‌های نیاز
    // (۲۶-۱۱): چیپ‌های عمومی سایت کلید v2 می‌فرستند — همان ترجمهٔ استاتیک؛
    // مقدار فارسی = مسیر باسکول پشتیبان
    if (dto.categorySlug) {
      const ids = isTaxonomyKey(dto.categorySlug)
        ? buskolIdsForKey(dto.categorySlug) ?? []
        : await this.categories.getSubtreeIds(dto.categorySlug);
      const universe = new Set<number>(needs.map((n) => n.leafId));
      const finalIds = ids.length === 0 ? [] : hasRequests ? ids.filter((i) => universe.has(i)) : ids;
      if (finalIds.length === 0) {
        return { items: [], total: 0, page, pageCount: 0, hasRequests, categories: [] };
      }
      andParts.push({
        OR: [{ subCategoryId: { in: finalIds } }, { categoryId: { in: finalIds } }],
      });
    }

    const where: Prisma.ProductWhereInput = {
      status: 'confirmed',
      ownerPaused: false,
      ...(await this.activeUsers.productVisibleUserWhere()),
      AND: andParts,
    };

    const s = dto.s?.trim();
    if (s) {
      // (۳۱-۱۲) موتور توکنی — عبارت‌های واقعی کاربر («قیمت سیب قرمز») پیدا می‌شوند
      const plan = buildSearchPlan(s);
      if (plan.whereAll) andParts.push(plan.whereAll as Prisma.ProductWhereInput);
    }
    if (dto.provinceId) where.provinceId = dto.provinceId;
    if (dto.cityId) where.cityId = dto.cityId;

    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      sort === 'newest' ? NEWEST_ORDER : NATURAL_ORDER;

    // ۳) رتبه‌بندی تطابق در حافظه (سقف اسکن مثل rankByNeed)
    let rows;
    let total: number;
    /** سیگنال‌های فعالیت — فقط در فالبکِ بدون درخواست لازم است؛ یک‌بار برای رتبه و چیپ */
    const signals = hasRequests ? null : await this.activitySignals(user.id);
    if (sort === 'match') {
      const [cnt, scanned] = await Promise.all([
        this.prisma.product.count({ where }),
        this.prisma.product.findMany({ where, orderBy, take: MATCH_SCAN_CAP }),
      ]);
      total = cnt;
      rows = hasRequests
        ? this.rankForBuyerNeeds(scanned, needs, me?.provinceId ?? undefined, me?.cityId ?? undefined).slice(
            (page - 1) * pageSize,
            page * pageSize,
          )
        : this.rankByActivity(scanned, signals, me?.provinceId ?? undefined, me?.cityId ?? undefined).slice(
            (page - 1) * pageSize,
            page * pageSize,
          );
    } else {
      [total, rows] = await Promise.all([
        this.prisma.product.count({ where }),
        this.prisma.product.findMany({
          where,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);
    }

    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const [gallery, names] = await Promise.all([
      this.uploads.galleryMap(rows.map((r) => r.id)),
      this.hydrateNames(rows),
    ]);
    return {
      items: rows.map((r) => this.toDto(r, gallery.get(r.id) ?? [], names)),
      total,
      page,
      pageCount,
      hasRequests,
      categories: await this.feedCategories(hasRequests ? leafIds : (signals?.categoryIds ?? [])),
    };
  }

  /** رتبه‌بندی چندنیازی — بهترین نیازِ هر آگهی ملاک است؛ تازگی ثبت/قیمت و
   *  نردبان/ویژه روی امتیاز می‌نشیند. هیچ آگهی‌ای حذف نمی‌شود (فقط اولویت). */
  private rankForBuyerNeeds(
    rows: Product[],
    needs: BuyerNeed[],
    provinceId?: number,
    cityId?: number,
  ): Product[] {
    return rows
      .map((r, i) => {
        let best = 0;
        for (const n of needs) {
          // هم‌گروه — آگهی روی خودِ دستهٔ نیاز یا روی فرزندانش (خواستهٔ مالک
          // ۱۸-۱۱: «فقط گروه کالاهایی که کاربر در لیست خرید خودش دارد»)
          const sameGroup = r.subCategoryId === n.leafId || r.categoryId === n.leafId;
          if (!sameGroup) continue;
          // نوع کالا — بدون نوع = «هر نوعی از همین کالا» (کامل)
          const type = n.type ? typeMatchScore(n.type, r.productName) : 20;
          const vol = volumeScore(n.monthlyAmount, n.unit, r.stock, Math.max(1, r.minSaleAmount), r.unit);
          const loc = locationScore(provinceId, cityId, r.provinceId, r.cityId);
          best = Math.max(best, 40 + type + vol + loc);
        }
        let score = best;
        score += freshnessScore(r.createdAt, r.priceUpdatedAt);
        if (r.isLadder) score += LADDER_BOOST;
        if (r.isElevated) score += ELEVATED_BOOST;
        return { r, i, score };
      })
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map((x) => x.r);
  }

  /** سیگنال‌های فعالیت کاربر برای فید بدون درخواست — ردپای جستجو/دسته/کالای دیده‌شده */
  private async activitySignals(userId: string): Promise<ActivitySignals> {
    const since = new Date(Date.now() - 90 * 86_400_000);
    const [views, searches, catViews] = await Promise.all([
      // کالاهایی که دیده — زیردستهٔ آن‌ها سیگنال است
      this.prisma.productView.findMany({
        where: { viewerId: userId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 150,
        select: { productId: true },
      }),
      this.prisma.activityLog.findMany({
        where: { userId, type: 'search', q: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 40,
        select: { q: true },
      }),
      this.prisma.activityLog.findMany({
        where: { userId, type: 'category_view', categoryId: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 40,
        select: { categoryId: true },
      }),
    ]);
    const viewedProductIds = [...new Set(views.map((v) => v.productId))];
    const viewedProducts = viewedProductIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: viewedProductIds } },
          select: { subCategoryId: true, categoryId: true },
        })
      : [];
    const viewedCats = new Set<number>();
    for (const p of viewedProducts) {
      viewedCats.add(p.subCategoryId);
      viewedCats.add(p.categoryId);
    }
    const searchedCats = new Set<number>();
    for (const log of searches) {
      const ids = await this.categories.searchCategoryIds(log.q ?? '').catch(() => [] as number[]);
      ids.forEach((id) => searchedCats.add(id));
    }
    for (const c of catViews) if (c.categoryId != null) searchedCats.add(c.categoryId);
    return { viewedCats, searchedCats, categoryIds: [...viewedCats, ...searchedCats] };
  }

  /** رتبه‌بندی فالبک — ردپای فعالیت + مکان کاربر (شهر/استان خودش) + تازگی؛
   *  لیست هرگز خالی نمی‌ماند (خواستهٔ مالک ۱۸-۱۱) */
  private rankByActivity(
    rows: Product[],
    signals: ActivitySignals | null,
    provinceId?: number,
    cityId?: number,
  ): Product[] {
    return rows
      .map((r, i) => {
        let score = 0;
        if (signals) {
          if (signals.viewedCats.has(r.subCategoryId) || signals.viewedCats.has(r.categoryId)) score += 30;
          if (signals.searchedCats.has(r.subCategoryId) || signals.searchedCats.has(r.categoryId)) score += 20;
        }
        score += locationScore(provinceId, cityId, r.provinceId, r.cityId);
        score += freshnessScore(r.createdAt, r.priceUpdatedAt);
        if (r.isLadder) score += LADDER_BOOST;
        if (r.isElevated) score += ELEVATED_BOOST;
        return { r, i, score };
      })
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map((x) => x.r);
  }

  /** چیپ‌های دستهٔ فید — دسته‌های برگِ نیازها (یا ردپای فعالیت در فالبک) */
  private async feedCategories(ids: number[]): Promise<{ slug: string; name: string }[]> {
    // (۲۶-۱۱) چیپ‌های دستهٔ فید فروشندگان = دستهٔ عمومی آیمچ (v2): هر id
    // باسکول به کلید v2 ترجمه و یکتا می‌شود؛ slug چیپ = کلید v2 و name =
    // نام برگ v2. کلیک چیپ همان مسیر categorySlug=v2Key بالا را می‌رود.
    const seen = new Set<string>();
    const out: { slug: string; name: string }[] = [];
    for (const id of ids) {
      const key = v2KeyForBuskol(id);
      if (!key || seen.has(key)) continue;
      const path = v2PathForKey(key);
      if (!path.length) continue;
      seen.add(key);
      out.push({ slug: key, name: path[path.length - 1] });
      if (out.length >= 12) break;
    }
    return out;
  }

  // ─── جزئیات ────────────────────────────────────────────────────────────────

  /** POST /products/getProductById — عمومی.
   *  شمارش بازدید اینجا نیست — SSR/ISR با کش صدا زده می‌شود و خزنده/پیش‌رندر
   *  چندباره می‌شمارد؛ بازدید واقعی از ping کلاینت → reportView ثبت می‌شود.
   *  (۲۲-۱۲ خواستهٔ مالک — سئو) آگهیِ حذف‌شده یا «عدم‌نمایش» هم برگردانده می‌شود
   *  تا ورودی گوگل به‌جای ۴۰۴، صفحهٔ آگهی + بنر توضیح («این محصول توسط
   *  فروشنده حذف/غیرفعال شده است…») ببیند؛ رتبهٔ صفحه حفظ و کاربر به
   *  محصولات مشابه هدایت می‌شود. pending/rejected همچنان ۴۰۴ می‌مانند و
   *  تماس/چت هم برای آگهیِ پنهان از مسیر خودش بسته است. */
  async getProductById(id: number) {
    return this.cache.wrap(
      `product:${id}`,
      { ttlMs: TTL.MINUTE, tags: ['products', `product:${id}`] },
      async () => {
        const p = await this.prisma.product.findFirst({
          where: { id, ...(await this.activeUsers.activeUserWhere()) },
        });
        if (!p) {
          throw AppError.notFound('محصول یافت نشد.');
        }
        // فقط confirmed و deleted برای عمومی معنا دارند؛ در انتظار/ردشده ۴۰۴
        if (p.status !== 'confirmed' && p.status !== 'deleted') {
          throw AppError.notFound('محصول یافت نشد.');
        }
        const gallery = await this.uploads.galleryMap([id]);
        const names = await this.hydrateNames([p]);
        return this.toDto(p, gallery.get(id) ?? [], names);
      },
    );
  }

  /** POST /products/getRelatedProducts — مشابه‌ها (خواستهٔ مالک ۲۷-۱۲: آگهیِ
   *  سیب فقط سیب‌ها را ببیند — گسترش «هم‌دستهٔ پدر» که بعد از هم‌زیردسته‌ها
   *  آگهی‌های بی‌ربط می‌آورد حذف شد؛ categoryId برای سازگاری کلاینت‌های قدیمی
   *  در DTO می‌ماند ولی دیگر در کوئری نقشی ندارد). سورت طبیعی همه‌جا =
   *  نردبان ← فروشندهٔ ویژه ← تازه‌ترین قیمت (RULES.md §۳)؛ صفحه‌بندی واقعی
   *  روی شمارش خودِ زیردسته — هر صفحه برش درست خودش را از دیتابیس می‌گیرد
   *  (رفع باگ ۱۶-۱۱ همان بود، بدون پارهٔ دوم). */
  async getRelatedProducts(dto: GetRelatedProductsDto) {
    const page = dto.page ?? 1;
    const pageSize = dto.pageSize ?? dto.limit ?? 6;
    const where = {
      status: 'confirmed' as const,
      ownerPaused: false,
      id: { not: dto.excludeId },
      ...(await this.activeUsers.productVisibleUserWhere()),
      // نردبان منقضی عملاً غیرفعال است
      OR: [{ isLadder: false }, { ladderExpiresAt: { gt: new Date() } }],
      // فقط هم‌زیردسته — «محصولات مشابه سیب» یعنی فقط سیب (خواستهٔ مالک ۲۷-۱۲)
      subCategoryId: dto.subCategoryId,
    };

    const total = await this.prisma.product.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, pageCount);
    const rows = await this.prisma.product.findMany({
      where,
      orderBy: NATURAL_ORDER,
      skip: (safePage - 1) * pageSize,
      take: pageSize,
    });

    const [gallery, names] = await Promise.all([
      this.uploads.galleryMap(rows.map((r) => r.id)),
      this.hydrateNames(rows),
    ]);
    return {
      items: rows.map((r) => this.toDto(r, gallery.get(r.id) ?? [], names)),
      total,
      page: safePage,
      pageCount,
    };
  }

  /** POST /products/getSellerProducts — آگهی‌های دیگر همان فروشنده (ریل افقی
   *  صفحهٔ محصول). سورت = قانون طبیعی (نردبان ← ویژه ← آپدیت). عمومی. */
  async getSellerProducts(dto: GetSellerProductsDto) {
    const seller = await this.prisma.user.findUnique({
      where: { userName: dto.userName },
      select: { id: true, isActive: true },
    });
    if (!seller || !seller.isActive) return { items: [] as ProductDto[], total: 0 };

    const where: Prisma.ProductWhereInput = {
      userId: seller.id,
      status: 'confirmed',
      ownerPaused: false,
      ...(dto.excludeId != null ? { id: { not: dto.excludeId } } : {}),
      OR: [{ isLadder: false }, { ladderExpiresAt: { gt: new Date() } }],
    };
    const rows = await this.prisma.product.findMany({
      where,
      orderBy: NATURAL_ORDER,
      take: dto.limit ?? 12,
    });
    const [gallery, names] = await Promise.all([
      this.uploads.galleryMap(rows.map((r) => r.id)),
      this.hydrateNames(rows),
    ]);
    return {
      items: rows.map((r) => this.toDto(r, gallery.get(r.id) ?? [], names)),
      total: rows.length,
    };
  }

  /** آگهی‌های تاییدشده با این idها — علاقه‌مندی‌ها (F5) و صفحه «ذخیره‌شده‌ها».
   *  ترتیب خروجی = ترتیب آرایه ورودی (تازه‌ترین نشان‌شده اول). */
  async getProductsByIds(ids: number[]): Promise<ProductDto[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids }, status: 'confirmed', ownerPaused: false, ...(await this.activeUsers.productVisibleUserWhere()) },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = ids.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => r != null);
    const [gallery, names] = await Promise.all([
      this.uploads.galleryMap(ordered.map((r) => r.id)),
      this.hydrateNames(ordered),
    ]);
    return ordered.map((r) => this.toDto(r, gallery.get(r.id) ?? [], names));
  }

  // ─── ثبت (ویزارد) ──────────────────────────────────────────────────────────

  /** POST /products/createProduct — خروجی ویزارد ۶ مرحله‌ای → «در انتظار تایید» */
  async createProduct(user: AuthUser, dto: CreateProductDto) {
    // (۲۸-۱۲ — خواستهٔ مالک) ثبت آگهی نامحدود است — گیت ظرفیت بستهٔ رایگان حذف شد
    // فروشندهٔ ویژه = بستهٔ فعال — denorm برای سورت لیست (۳۰-۱۰)
    const me = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { activePakageType: true, packageExpiresAt: true },
    });
    const pakage = effectivePakageType(me?.activePakageType ?? 0, me?.packageExpiresAt);

    // اعتبارسنجی ارجاع‌ها — دسته/استان/شهر باید فعال باشند
    // (۲۶-۱۱): فرانت درخت v2 را نشان می‌دهد و v2Key می‌فرستد — اینجا به
    // دستهٔ باسکول نماینده ترجمه و مثل قبل روی رکورد ذخیره می‌شود
    const subCategoryId =
      dto.subCategoryId ??
      (dto.v2Key ? await this.categories.representativeBuskolId(dto.v2Key) : null);
    const sub = subCategoryId != null ? await this.categories.getCategoryById(subCategoryId) : null;
    if (!sub) {
      throw AppError.badRequest('دسته انتخابی معتبر نیست.', 'BAD_CATEGORY');
    }
    const city = await this.locations.getCityById(dto.cityId);
    if (!city) throw AppError.badRequest('شهر انتخابی معتبر نیست.', 'BAD_CITY');
    if (city.province_id !== dto.provinceId) {
      throw AppError.badRequest('شهر به استان انتخابی تعلق ندارد.', 'CITY_PROVINCE_MISMATCH');
    }
    if (city.is_active === false) {
      throw AppError.badRequest('شهر انتخابی فعلاً غیرفعال است.', 'INACTIVE_LOCATION');
    }
    const province = await this.locations.getProvinceById(dto.provinceId);
    if (!province) throw AppError.badRequest('استان انتخابی معتبر نیست.', 'BAD_PROVINCE');
    if (province.is_active === false) {
      throw AppError.badRequest('استان انتخابی فعلاً غیرفعال است.', 'INACTIVE_LOCATION');
    }

    const id = await this.nextProductId();
    const parent = sub.parent_id != null ? await this.categories.getCategoryById(sub.parent_id) : null;
    const categoryId = parent?.id ?? sub.id;

    // رکورد نرمال — فقط شناسه‌ها؛ نام‌ها هنگام خواندن join می‌شوند
    const product = await this.prisma.product.create({
      data: {
        id,
        productName: dto.productName.trim(),
        // اسلاگ آگهی فروش = «فروش-عمده-…» (خواسته مالک ۲-۱۱: عنوان آگهی‌های فروش
        // فروش است نه خرید؛ آدرس هم همین زبان را بازگو می‌کند — URLهای قدیمی
        // «خرید-عمده» همچنان کار می‌کنند چون صفحه با id حل می‌شود)
        slug: `فروش-عمده-${dto.productName.trim()}-${id}`,
        description: dto.description.trim(),
        categoryId,
        subCategoryId: sub.id,
        unit: sub.unit || 'کیلوگرم', // اسنپ‌شات واحدِ آگهی (جزو داده خود آگهی)
        provinceId: province.id,
        cityId: city.id,
        stock: dto.stock,
        minSaleAmount: dto.minSaleAmount,
        minSalePrice: dto.minSalePrice,
        // اعتبار قیمت (۷-۱۱ دور هفدهم) — پیش‌فرض ۳ روز؛ مهر تغییر قیمت = الان
        priceValidityDays: dto.priceValidityDays ?? 15,
        priceUpdatedAt: new Date(),
        features: (dto.features ?? []) as unknown as object,
        // (۲۸-۱۱ دور ۵) شرایط معاملهٔ عمده — فیلتر پیشرفته همین‌ها را فیلتر می‌کند؛
        // DTO فقط مقادیر مجاز را رد می‌کند (IsIn)
        sellerType: normSellerType(dto.sellerType) ?? null,
        paymentTypes: dto.paymentTypes ?? [],
        hasAnalysis: dto.hasAnalysis ?? false,
        shipping: dto.shipping ?? false,
        shippingPayer: dto.shipping ? (dto.shippingPayer ?? null) : null,
        commissionSale: dto.commissionSale ?? false,
        // (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — همه اختیاری؛ پله‌ها
        // مرتب/یکتا می‌شوند و حاشیه سود خریدار denorm همان لحظه حساب می‌شود.
        // (۳۰-۱۲ بازنگری — کادر هوشمند) واحد مصرف = واحد عمده ⇒ نسبت ۱ (تضمین
        // سمت سرور: «تعداد کیلوگرم در کیلوگرم» از هیچ کلاینتی عبور نمی‌کند)
        consumerUnitAmount:
          (dto.consumerUnit?.trim() || sub.unit || 'کیلوگرم') === (sub.unit || 'کیلوگرم')
            ? 1
            : (dto.consumerUnitAmount ?? null),
        consumerUnit: dto.consumerUnit?.trim() || null,
        consumerPrice: dto.consumerPrice && dto.consumerPrice > 0 ? dto.consumerPrice : null,
        tieredDiscounts: (normalizeTiers(dto.tieredDiscounts, dto.minSalePrice) ?? null) as object | null,
        profitPercent: computeProfitPercent(
          dto.minSalePrice,
          dto.consumerPrice,
          (dto.consumerUnit?.trim() || sub.unit || 'کیلوگرم') === (sub.unit || 'کیلوگرم')
            ? 1
            : dto.consumerUnitAmount,
        ),
        status: 'pending',
        userId: user.id,
        // فروشنده ویژه = بسته فعال — denorm برای سورت لیست (۳۰-۱۰)
        isElevated: pakage > 0,
      },
    });

    // نقطهٔ صفر تاریخچه (خواسته مالک ۳-۱۱) — مقادیر اولیهٔ قیمت/موجودی/حداقل فروش
    await this.prisma.productEditHistory.create({
      data: {
        productId: product.id,
        userId: user.id,
        action: 'create',
        before: null,
        after: historySnapshot(product),
      },
    });

    // (۲۳-۱۲) گزینه‌های پویای «سایر» — متن آزاد فروشنده به لیست همان دسته می‌پیوندد
    await this.recordCustomAttrOptions(
      dto.v2Key ?? v2KeyForBuskol(sub.id, sub.category_name),
      dto.features,
    );

    this.cache.invalidateTag('products');
    return { id: product.id, status: product.status as string };
  }

  /** (۲۳-۱۲ خواستهٔ مالک) مقدار آزاد «سایر» → گزینهٔ پویای همان دسته:
   *  متنِ خودِ فروشنده که به هیچ گزینهٔ رسمیِ ویژگی نمی‌خورد در جدول
   *  CustomAttrOption ذخیره می‌شود تا از ثبت بعدی کنار گزینه‌های رسمیِ همان
   *  بخش به‌صورت چیپ دیده شود و فیلترش هم کار کند؛ شمارش = تعداد آگهی‌هایی
   *  که همین مقدار را نوشته‌اند. مقدار رسمی/«سایر»/طولانی ثبت نمی‌شود.
   *  هیچ خطایی اینجا نباید ثبت/ویرایش آگهی را بند بیاورد */
  private async recordCustomAttrOptions(
    leafKey: string | null | undefined,
    features: Array<{ key: string; value: string }> | undefined,
  ) {
    try {
      if (!leafKey || !isTaxonomyKey(leafKey)) return;
      if (!Array.isArray(features) || !features.length) return;
      const attrs = effectiveAttrs(leafKey);
      if (!attrs.length) return;
      for (const f of features) {
        if (!f || typeof f.key !== 'string' || typeof f.value !== 'string') continue;
        const label = f.value.trim().replace(/\s+/g, ' ');
        if (!label || label === 'سایر' || label.length > 40) continue;
        const attr = attrs.find((a) => a.key === f.key || a.label === f.key);
        if (!attr || attr.type === 'number') continue;
        if (attr.options.some((o) => o.label === label || o.match.includes(label))) continue;
        await this.prisma.customAttrOption.upsert({
          where: {
            categoryKey_attrKey_label: { categoryKey: leafKey, attrKey: attr.key, label },
          },
          create: { categoryKey: leafKey, attrKey: attr.key, label, count: 1 },
          update: { count: { increment: 1 }, updatedAt: new Date() },
        });
      }
    } catch {
      /* گزینهٔ پویا جانبی است — آگهی در هر حالتی باید ثبت شود */
    }
  }

  // ─── پنل ───────────────────────────────────────────────────────────────────

  // ─── آمار آگهی (خواسته مالک ۳۰-۱۰) ─────────────────────────────────────────

  /**
   * POST /products/reportView — ثبت بازدید واقعی مرورگر (ping کلاینت).
   * SSR/ISR و خزنده‌ها شمرده نمی‌شوند؛ بیننده = کاربر واردشده یا نشست مهمان.
   * بازدید خودِ فروشنده از آگهی خودش نویز است و ثبت نمی‌شود.
   */
  async reportView(
    viewer: AuthUser | null,
    dto: { id: number; sessionId?: string },
  ) {
    const p = await this.prisma.product.findFirst({
      where: { id: dto.id, status: 'confirmed', ownerPaused: false, ...(await this.activeUsers.activeUserWhere()) },
      select: { id: true, userId: true },
    });
    if (!p) return { counted: false as const };

    if (viewer && viewer.id === p.userId) return { counted: false as const };

    // شمارندهٔ بازدید نباید مهر زمانی آگهی را دست بزند — update عادی پریسما،
    // @updatedAt را به «اکنون» می‌گذارد و هر بازدید، آگهی‌های چندسالهٔ پاسکالی
    // را «۲ دقیقه پیش» نشان می‌داد (گزارش مالک ۱۳-۱۱: مهرهای پاسکال دقیق
    // بمانند تا خریدار قدیمی بودن قیمت را بفهمد). $inc خام مستقیم به مونگو
    // می‌رود و updated_at را حفظ می‌کند؛ اتمیک هم هست.
    await this.prisma.productView.create({
      data: {
        productId: p.id,
        viewerId: viewer?.id ?? null,
        sessionId: viewer ? null : (dto.sessionId?.slice(0, 40) || null),
      },
    });
    await this.prisma.$runCommandRaw({
      update: 'Product',
      updates: [{ q: { _id: p.id }, u: { $inc: { view_count: 1 } } }],
    });
    return { counted: true as const };
  }

  /**
   * POST /products/getMyProductStats — آمار کامل آگهی برای مالک با بازهٔ دلخواه
   * (خواسته مالک ۳-۱۱): چه کسانی دیدند (چند بار، چه تاریخی)، چه کسانی تماس زدند،
   * چه کسانی ذخیره کردند + چه کسانی چت کردند.
   *
   * بازه: days = تعداد روز (پیش‌فرض ۱۴)؛ ۰ = کل دورهٔ زندگی آگهی از ثبت.
   * بازه‌های بلندتر از عمر آگهی به تاریخ ثبت بریده می‌شوند (از همان موقع —
   * خواسته مالک) و فرانت گزینه‌های بلندتر از عمر آگهی را مخفی می‌کند.
   *
   * پاسخ دو جعبهٔ مجموع دارد: totals (کل، از ثبت — «بازدید کل») و rangeTotals
   * (همین بازه — نشانگر تب‌ها و سربرگ نمودار)؛ سری daily هم فقط همین بازه است.
   *
   * گیت هویت (خواسته مالک): شماره تماس/نام بینندگان فقط برای مالکِ دارای
   * اشتراک ویژه فعال؛ مالک رایگان شمارنده‌ها را می‌بیند و هویت‌ها قفل‌اند —
   * فرانت دکمه «خرید اشتراک» را کنار پیام قفل نشان می‌دهد.
   */
  async getMyProductStats(user: AuthUser, productId: number, days = 14) {
    const p = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        productName: true,
        userId: true,
        viewCount: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        isLadder: true,
        // (۲۷-۱۲) تیک «قیمت به‌روز است» همان قاعدهٔ بج عمومی — مهر قیمت + اعتبار
        priceUpdatedAt: true,
        priceValidityDays: true,
      },
    });
    if (!p || p.userId !== user.id) throw AppError.notFound('محصول یافت نشد.');

    const me = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { activePakageType: true, packageExpiresAt: true, isVerified: true },
    });
    // هویت بینندگان/تماس‌گیرندگان/ذخیره‌کنندگان رایگان شد (خواستهٔ مالک ۱۱-۱۱):
    // دیگر قفل بسته نیست — این فیلد فقط برای ردیف «ارتقا عضویت» فرانت می‌ماند
    const canSeeIdentity = effectivePakageType(me?.activePakageType ?? 0, me?.packageExpiresAt) > 0;

    // بازهٔ مؤثر — ۰ یعنی از ثبت آگهی؛ برش به عمر آگهی در هر حالت
    const now = Date.now();
    const since = new Date(
      days === 0 ? p.createdAt.getTime() : Math.max(now - days * 86_400_000, p.createdAt.getTime()),
    );

    const [viewRows, callRows, saveRows, chatRows, totalViews, uniqueGroups, totalCalls, totalSaves, totalChats, rangeCalls, rangeSaves, rangeChats] =
      await Promise.all([
        // بینندگان بازه — فقط ستون‌های لازم؛ سقف بالای امان‌دهنده تا سری روزانه و
        // تعداد بینندهٔ یکتای بازه حتی در بازه‌های چندساله دقیق بماند
        this.prisma.productView.findMany({
          where: { productId, createdAt: { gte: since } },
          orderBy: { createdAt: 'desc' },
          take: 100_000,
          select: { createdAt: true, viewerId: true, sessionId: true },
        }),
        this.prisma.callLog.findMany({
          where: { productId, createdAt: { gte: since } },
          orderBy: { createdAt: 'desc' },
          take: 200,
          select: { id: true, callerId: true, createdAt: true },
        }),
        this.prisma.favoriteProduct.findMany({
          where: { productId, createdAt: { gte: since } },
          orderBy: { createdAt: 'desc' },
          take: 200,
          select: { id: true, userId: true, createdAt: true },
        }),
        this.prisma.chatThread.findMany({
          where: { productId, lastMessageAt: { gte: since } },
          orderBy: { lastMessageAt: 'desc' },
          take: 200,
          select: {
            id: true,
            buyerId: true,
            lastMessageAt: true,
            createdAt: true,
            _count: { select: { messages: true } },
          },
        }),
        // مجموع‌های کل (از ثبت) — کارت‌های «بازدید کل» صفحه
        this.prisma.productView.count({ where: { productId } }),
        this.prisma.productView.groupBy({
          by: ['viewerId', 'sessionId'],
          where: { productId },
          _count: { _all: true },
        }),
        this.prisma.callLog.count({ where: { productId } }),
        this.prisma.favoriteProduct.count({ where: { productId } }),
        this.prisma.chatThread.count({ where: { productId } }),
        // مجموع‌های همین بازه — نشانگر تب‌ها (دقیق، حتی وقتی لیست در ۲۰۰ بریده می‌شود)
        this.prisma.callLog.count({ where: { productId, createdAt: { gte: since } } }),
        this.prisma.favoriteProduct.count({ where: { productId, createdAt: { gte: since } } }),
        this.prisma.chatThread.count({ where: { productId, lastMessageAt: { gte: since } } }),
      ]);

    // بینندگان — تجمیع به‌ازای کاربر/نشست: تعداد بازدید + اولین/آخرین
    interface ViewerAgg {
      key: string;
      viewerId: string | null;
      sessionId: string | null;
      views: number;
      firstAt: Date;
      lastAt: Date;
    }
    const agg = new Map<string, ViewerAgg>();
    for (const v of viewRows) {
      const key = v.viewerId ?? `guest:${v.sessionId ?? 'anon'}`;
      const cur = agg.get(key);
      if (cur) {
        cur.views += 1;
        if (v.createdAt < cur.firstAt) cur.firstAt = v.createdAt;
        if (v.createdAt > cur.lastAt) cur.lastAt = v.createdAt;
      } else {
        agg.set(key, {
          key,
          viewerId: v.viewerId,
          sessionId: v.sessionId,
          views: 1,
          firstAt: v.createdAt,
          lastAt: v.createdAt,
        });
      }
    }

    // هویت کاربران مرتبط (بینندگان/تماس‌گیرندگان/ذخیره‌کنندگان/چت‌کنندگان) — یک کوئری
    const userIds = [
      ...new Set([
        ...[...agg.values()].map((v) => v.viewerId).filter((x): x is string => x != null),
        ...callRows.map((c) => c.callerId),
        ...saveRows.map((sv) => sv.userId),
        ...chatRows.map((t) => t.buyerId),
      ]),
    ];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            userName: true,
            phone: true,
            avatarUrl: true,
            isVerified: true,
          },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));
    /** هویت — رایگان برای همهٔ مالک‌ها (خواستهٔ مالک ۱۱-۱۱: دیدن تماس‌گیرندگان
     *  و ذخیره‌کنندگان بسته نمی‌خواهد)؛ null فقط وقتی کاربر حذف شده باشد */
    const identity = (id: string | null) => {
      if (id == null) return null;
      const u = userMap.get(id);
      return u
        ? {
            id: u.id,
            firstName: u.firstName,
            lastName: u.lastName,
            userName: u.userName,
            phone: u.phone,
            avatarUrl: u.avatarUrl,
            isVerified: u.isVerified,
          }
        : null;
    };

    // سری روزانهٔ بازه — کلید روز به وقت تهران تا با تقویمی که کاربر می‌بیند
    // (فارسی/ایران) یکی باشد؛ بدون DST در ایران، گام ۲۴ ساعته پایدار است.
    // فرانت بازه‌های بلند را خودش به هفته/ماه.bucket می‌کند.
    const tehranDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' });
    const byDay = new Map<string, number>();
    for (const v of viewRows) {
      const d = tehranDay.format(v.createdAt);
      byDay.set(d, (byDay.get(d) ?? 0) + 1);
    }
    const daily: Array<{ date: string; count: number }> = [];
    const lastDay = tehranDay.format(new Date(now));
    for (let t = since.getTime(); ; t += 86_400_000) {
      const d = tehranDay.format(new Date(t));
      if (daily.length === 0 || daily[daily.length - 1].date !== d) {
        daily.push({ date: d, count: byDay.get(d) ?? 0 });
      }
      // تا روزِ امروز (به وقت تهران) پیش می‌رویم — حتی اگر ساعتِ گام وسط روز باشد
      if (d === lastDay || daily.length > 4_000) break;
    }

    return {
      product: {
        id: p.id,
        productName: p.productName,
        status: p.status,
        viewCount: p.viewCount,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        isLadder: p.isLadder,
        // (۲۷-۱۲) مهر تغییر قیمت + پنجرهٔ اعتبار سقف‌دار — عین قاعدهٔ بج عمومی
        priceUpdatedAt: p.priceUpdatedAt ?? p.updatedAt,
        priceValidityDays: effectivePriceValidityDays({ priceValidityDays: p.priceValidityDays }),
      },
      /** مالک بستهٔ فعال دارد؟ — فقط ردیف «ارتقا عضویت» فرانت (هویت‌ها رایگان‌اند) */
      canSeeIdentity,
      /** مالک احراز هویت شده؟ — ردیف «روش‌های افزایش بازدید» */
      ownerIsVerified: me?.isVerified ?? false,
      /** مجموع‌های کل (از ثبت آگهی) — «بازدید کل» */
      totals: {
        views: totalViews,
        uniqueViewers: uniqueGroups.length,
        contactClicks: totalCalls,
        saves: totalSaves,
        chats: totalChats,
      },
      /** بازهٔ فعال بعد از برش به عمر آگهی — فرانت برچسب‌ها را از این می‌سازد */
      range: { days, from: since, to: new Date(now) },
      /** مجموع‌های همین بازه — نشانگر تب‌ها و سربرگ نمودار */
      rangeTotals: {
        views: viewRows.length,
        uniqueViewers: agg.size,
        contactClicks: rangeCalls,
        saves: rangeSaves,
        chats: rangeChats,
      },
      daily,
      viewers: [...agg.values()]
        .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime())
        .slice(0, 200)
        .map((v) => ({
          isGuest: v.viewerId == null,
          views: v.views,
          firstAt: v.firstAt,
          lastAt: v.lastAt,
          user: identity(v.viewerId),
        })),
      callers: callRows.map((c) => ({
        at: c.createdAt,
        user: identity(c.callerId),
      })),
      savers: saveRows.map((sv) => ({
        at: sv.createdAt,
        user: identity(sv.userId),
      })),
      chatters: chatRows.map((t) => ({
        threadId: t.id,
        messages: t._count.messages,
        lastAt: t.lastMessageAt ?? t.createdAt,
        user: identity(t.buyerId),
      })),
    };
  }

  /** POST /products/getMyProducts — آگهی‌های کاربر جاری + شمارنده تب‌ها + ظرفیت
   *
   *  (خواستهٔ مالک ۱-۲) ایمپورتی‌های تیم از قبل روی پنل مالک‌شان دیده
   *  می‌شوند — فرایند دعوت بدون گام ایمپورت است؛ فروشنده مستقیم و حاضر
   *  کالاهایش را می‌بیند و قیمت/موجودی‌شان را به‌روز می‌کند. */
  async getMyProducts(userId: string) {
    // همه وضعیت‌ها (حتی حذف‌شده) — ردیف‌های حذف‌شده دیگر در پنل نمایش
    // داده نمی‌شوند (۲۲-۱۲: تب «حذف شده» حذف شد) ولی برای سازگاری پاسخ و
    // محاسبهٔ ظرفیت سمت کلاینت (status !== 'deleted') همان‌طور برمی‌گردند.
    // ظرفیت سمت کلاینت با فیلتر status !== 'deleted' محاسبه می‌شود.
    const rows = await this.prisma.product.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
    const counts: Record<string, number> = { confirmed: 0, pending: 0, rejected: 0, deleted: 0 };
    for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;

    // (۲۸-۱۲) ثبت آگهی برای همه نامحدود است — capacity همیشه «نامحدود»
    const capacity = UNLIMITED_CAPACITY;

    const [gallery, names] = await Promise.all([
      this.uploads.galleryMap(rows.map((r) => r.id)),
      this.hydrateNames(rows),
    ]);
    return {
      items: rows.map((r) => this.toDto(r, gallery.get(r.id) ?? [], names)),
      counts,
      capacity,
    };
  }


  /** POST /products/getMyProductDetail — رکورد کامل آگهی خودم برای پیش‌پر کردن ویرایش
   *  (عکس‌ها با fileId تا حذف/جایگزینی سمت کلاینت ممکن باشد) */
  async getMyProductDetail(user: AuthUser, id: number) {
    const p = await this.prisma.product.findUnique({ where: { id } });
    if (!p || p.userId !== user.id) throw AppError.notFound('محصول یافت نشد.');
    if (p.status === 'deleted') throw AppError.notFound('این آگهی حذف شده است.');

    const gallery = await this.prisma.file.findMany({
      where: { relatedModel: 'Product', relatedId: String(id), fieldKey: 'gallery' },
      orderBy: { createdAt: 'asc' },
      take: 4,
    });
    const names = await this.hydrateNames([p]);
    const dto = this.toDto(p, gallery.map((g) => ({ url: g.url, thumbUrl: g.thumbUrl })), names);
    return {
      ...dto,
      // فایل‌های گالری با id — برای حذف تک‌تک عکس‌ها در ویرایش
      photoFiles: gallery.map((g) => ({ id: g.id, url: g.url, thumbUrl: g.thumbUrl ?? g.url })),
    };
  }

  /** POST /products/updateMyProduct — ویرایش آگهی خودم؛ بدون تایید مجدد
   *  (خواسته مالک ۴-۱۱): وضعیت فعلی حفظ می‌شود — تاییدشده تاییدشده می‌ماند و
   *  تغییرات بلافاصله زنده است؛ فقط آگهی ردشده برای بازبینی به «در انتظار» می‌رود. */
  async updateMyProduct(user: AuthUser, dto: UpdateMyProductDto) {
    const p = await this.prisma.product.findUnique({ where: { id: dto.id } });
    if (!p || p.userId !== user.id) throw AppError.notFound('محصول یافت نشد.');
    if (p.status === 'deleted') throw AppError.notFound('این آگهی حذف شده است.');

    // همان اعتبارسنجی ارجاع‌های ثبت جدید — v2Key فرانت ویرایش هم می‌فرستد
    // (۲۶-۱۱): ترجمه به دستهٔ باسکول نماینده، عین ثبت جدید
    const subCategoryId =
      dto.subCategoryId ??
      (dto.v2Key ? await this.categories.representativeBuskolId(dto.v2Key) : null);
    const sub = subCategoryId != null ? await this.categories.getCategoryById(subCategoryId) : null;
    if (!sub) {
      throw AppError.badRequest('دسته انتخابی معتبر نیست.', 'BAD_CATEGORY');
    }
    const city = await this.locations.getCityById(dto.cityId);
    if (!city) throw AppError.badRequest('شهر انتخابی معتبر نیست.', 'BAD_CITY');
    if (city.province_id !== dto.provinceId) {
      throw AppError.badRequest('شهر به استان انتخابی تعلق ندارد.', 'CITY_PROVINCE_MISMATCH');
    }
    const province = await this.locations.getProvinceById(dto.provinceId);
    if (!province) throw AppError.badRequest('استان انتخابی معتبر نیست.', 'BAD_PROVINCE');

    const parent = sub.parent_id != null ? await this.categories.getCategoryById(sub.parent_id) : null;
    const categoryId = parent?.id ?? sub.id;

    // فروشنده ویژه = بسته فعال — denorm را هم تازه کنیم (۳۰-۱۰)
    const me = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { activePakageType: true, packageExpiresAt: true },
    });

    const updated = await this.prisma.product.update({
      where: { id: dto.id },
      data: {
        productName: dto.productName.trim(),
        // تغییر نام = بازتولید اسلاگ تا آدرس رسمی با نام تازه هم‌زبان بماند
        slug: `فروش-عمده-${dto.productName.trim()}-${dto.id}`,
        description: dto.description.trim(),
        categoryId,
        subCategoryId: sub.id,
        unit: sub.unit || 'کیلوگرم',
        provinceId: province.id,
        cityId: city.id,
        stock: dto.stock,
        minSaleAmount: dto.minSaleAmount,
        minSalePrice: dto.minSalePrice,
        // اعتبار قیمت (۷-۱۱ دور هفدهم): همیشه از فرم می‌آید (پیش‌فرض ۳)؛
        // مهر تغییر قیمت فقط وقتی تازه می‌شود که خود قیمت واقعاً عوض شده باشد
        priceValidityDays: dto.priceValidityDays ?? p.priceValidityDays ?? 15,
        ...(dto.minSalePrice !== p.minSalePrice ? { priceUpdatedAt: new Date() } : {}),
        features: (dto.features ?? []) as unknown as object,
        // (۲۸-۱۱ دور ۵) شرایط معامله — مثل بقیهٔ فیلدهای فرم از فرانت می‌آید؛
        // خالی‌فرستادن = پاک‌شدن انتخاب قبلی (فرم کل مقادیر فعلی را می‌فرستد)
        sellerType: normSellerType(dto.sellerType) ?? null,
        paymentTypes: dto.paymentTypes ?? [],
        hasAnalysis: dto.hasAnalysis ?? false,
        shipping: dto.shipping ?? false,
        shippingPayer: dto.shipping ? (dto.shippingPayer ?? null) : null,
        commissionSale: dto.commissionSale ?? false,
        // (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — عین ثبت جدید؛ خالی =
        // پاک‌شدن (فرم ویرایش کل مقادیر را می‌فرستد) و سود denorm تازه می‌شود.
        // (۳۰-۱۲ بازنگری) واحد مصرف = واحد عمده ⇒ نسبت ۱ (تضمین سمت سرور)
        consumerUnitAmount:
          (dto.consumerUnit?.trim() || sub.unit || 'کیلوگرم') === (sub.unit || 'کیلوگرم')
            ? 1
            : (dto.consumerUnitAmount ?? null),
        consumerUnit: dto.consumerUnit?.trim() || null,
        consumerPrice: dto.consumerPrice && dto.consumerPrice > 0 ? dto.consumerPrice : null,
        tieredDiscounts: (normalizeTiers(dto.tieredDiscounts, dto.minSalePrice) ?? null) as object | null,
        profitPercent: computeProfitPercent(
          dto.minSalePrice,
          dto.consumerPrice,
          (dto.consumerUnit?.trim() || sub.unit || 'کیلوگرم') === (sub.unit || 'کیلوگرم')
            ? 1
            : dto.consumerUnitAmount,
        ),
        // بدون تایید مجدد (خواسته مالک ۴-۱۱): وضعیت فعلی می‌ماند؛ فقط ردشده
        // برای بازبینیِ اصلاحات به «در انتظار» می‌رود
        status: p.status === 'rejected' ? 'pending' : p.status,
        ...(p.status === 'rejected' ? { rejectionReasons: [] } : {}),
        isElevated: effectivePakageType(me?.activePakageType ?? 0, me?.packageExpiresAt) > 0,
      },
    });

    // تاریخچهٔ تغییرات (خواسته مالک ۳-۱۱) — فقط وقتی قیمت/حداقل فروش/موجودی
    // (یا عنوان) واقعاً عوض شده؛ سوابق برای رجوع در اختلاف‌ها می‌ماند
    const before = historySnapshot(p);
    const after = historySnapshot(updated);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      await this.prisma.productEditHistory.create({
        data: {
          productId: updated.id,
          userId: user.id,
          action: 'edit',
          before,
          after,
        },
      });
    }

    // (۲۳-۱۲) گزینه‌های پویای «سایر» — عین ثبت جدید؛ ویرایش هم لیست را تغذیه می‌کند
    await this.recordCustomAttrOptions(
      dto.v2Key ?? v2KeyForBuskol(sub.id, sub.category_name),
      dto.features,
    );

    this.cache.invalidateTag('products');
    this.cache.invalidateTag(`product:${dto.id}`);
    return { id: updated.id, status: updated.status as string };
  }

  /** POST /products/bulkUpdatePrices — تغییر گروهی قیمت/موجودی (خواسته مالک ۴-۱۱):
   *  صفحه‌ای سریع برای آپدیت گروهی لیست؛ فقط آگهی‌های خودم و غیرحذف؛ بدون
   *  تایید مجدد (وضعیت حفظ می‌شود) و هر تغییر واقعی در ProductEditHistory
   *  ثبت می‌شود تا سوابق قیمت/موجودی برای داوری بماند. */
  async bulkUpdatePrices(user: AuthUser, dto: BulkUpdatePricesDto) {
    if (dto.items.length === 0) {
      throw AppError.badRequest('ردیفی برای ذخیره ارسال نشده است.', 'EMPTY_BULK');
    }

    // قیمت معتبر: 0 («تماس بگیرید») یا ≥ 1000 — عین فرم تکی
    for (const it of dto.items) {
      if (it.minSalePrice !== 0 && it.minSalePrice < 1000) {
        throw AppError.badRequest(
          'قیمت باید حداقل ۱۰۰۰ تومان باشد (یا ۰ = تماس بگیرید).',
          'BAD_PRICE',
        );
      }
    }

    const ids = [...new Set(dto.items.map((i) => i.id))];
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids }, userId: user.id, status: { not: 'deleted' } },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));

    let updated = 0;
    const touchedIds: number[] = [];
    for (const it of dto.items) {
      const p = byId.get(it.id);
      if (!p) continue; // آگهی خودم نیست/حذف شده — بی‌صدا رد
      // اعتبار ارسال‌شده = همان مقدار قبلی وقتی کلاینت تغییرش نداده است
      const nextValidity = it.priceValidityDays ?? p.priceValidityDays ?? 15;
      if (
        p.minSalePrice === it.minSalePrice &&
        p.stock === it.stock &&
        p.minSaleAmount === it.minSaleAmount &&
        p.priceValidityDays === nextValidity
      )
        continue; // بدون تغییر

      const next = await this.prisma.product.update({
        where: { id: it.id },
        data: {
          minSalePrice: it.minSalePrice,
          stock: it.stock,
          minSaleAmount: it.minSaleAmount,
          // مهر تغییر قیمت فقط با تغییر واقعی قیمت (۷-۱۱ دور هفدهم) — تغییر
          // اعتبار به‌تنهایی پنجره را باز/بسته می‌کند ولی مهر را جابه‌جا نمی‌کند
          priceValidityDays: nextValidity,
          ...(it.minSalePrice !== p.minSalePrice ? { priceUpdatedAt: new Date() } : {}),
          // (۳۰-۱۲) قیمت عوض شد ⇒ سود خریدار denorm دوباره حساب شود
          ...(it.minSalePrice !== p.minSalePrice
            ? {
                profitPercent: computeProfitPercent(
                  it.minSalePrice,
                  p.consumerPrice,
                  p.consumerUnitAmount,
                ),
              }
            : {}),
        },
      });
      updated++;
      touchedIds.push(it.id);
      await this.prisma.productEditHistory.create({
        data: {
          productId: it.id,
          userId: user.id,
          action: 'edit',
          before: historySnapshot(p),
          after: historySnapshot(next),
        },
      });
    }

    if (touchedIds.length > 0) {
      this.cache.invalidateTag('products');
      for (const id of touchedIds) this.cache.invalidateTag(`product:${id}`);
    }
    return { updated, total: dto.items.length };
  }

  /** POST /products/updateMyPrice — آپدیت سریع قیمت از کارت آگهی (خواسته مالک
   *  ۷-۱۱ دور هفدهم): مدال کوچک «قیمت + اعتبار»؛ مهر زمانی قیمت همیشه تازه
   *  می‌شود — حتی ذخیرهٔ همان قیمت / «آپدیت با همین قیمت» (خواسته مالک ۱۹-۱۱
   *  عصر) — انقضا صفر می‌شود و سوابق تغییر واقعی قیمت در ProductEditHistory
   *  می‌ماند؛ بدون تایید مجدد. */
  async updateMyPrice(user: AuthUser, dto: UpdateMyPriceDto) {
    if (dto.minSalePrice !== 0 && dto.minSalePrice < 1000) {
      throw AppError.badRequest(
        'قیمت باید حداقل ۱۰۰۰ تومان باشد (یا ۰ = تماس بگیرید).',
        'BAD_PRICE',
      );
    }
    const p = await this.prisma.product.findUnique({ where: { id: dto.id } });
    if (!p || p.userId !== user.id) throw AppError.notFound('محصول یافت نشد.');
    if (p.status === 'deleted') throw AppError.notFound('این آگهی حذف شده است.');

    const priceChanged = p.minSalePrice !== dto.minSalePrice;
    const next = await this.prisma.product.update({
      where: { id: dto.id },
      data: {
        minSalePrice: dto.minSalePrice,
        priceValidityDays: dto.priceValidityDays ?? p.priceValidityDays ?? 15,
        // مهر زمانی قیمت همیشه تازه می‌شود (خواسته مالک ۱۹-۱۱ عصر): ذخیرهٔ
        // «همان قیمت» هم باید انقضا را صفر کند و تازگی آگهی را در امتیاز
        // تطابق/نردبانِ مشابه‌ها برگرداند — دکمهٔ «آپدیت با همین قیمت» مدال
        // هم همین مسیر را با قیمت دست‌نخورده صدا می‌زند
        priceUpdatedAt: new Date(),
        // (۳۰-۱۲) قیمت عوض شد ⇒ سود خریدار denorm دوباره حساب شود
        ...(priceChanged
          ? {
              profitPercent: computeProfitPercent(
                dto.minSalePrice,
                p.consumerPrice,
                p.consumerUnitAmount,
              ),
            }
          : {}),
      },
    });

    if (priceChanged) {
      await this.prisma.productEditHistory.create({
        data: {
          productId: dto.id,
          userId: user.id,
          action: 'edit',
          before: historySnapshot(p),
          after: historySnapshot(next),
        },
      });
    }

    this.cache.invalidateTag('products');
    this.cache.invalidateTag(`product:${dto.id}`);
    return {
      id: next.id,
      minSalePrice: next.minSalePrice,
      priceValidityDays: next.priceValidityDays,
      priceExpired: isPriceExpired(next),
    };
  }

  /** POST /products/reviewProduct (ادمین) — تأیید/رد آگهی در انتظار تایید */
  async reviewProduct(dto: { id: number; approve: boolean; rejectionReasons?: string[] }) {
    const p = await this.prisma.product.findUnique({ where: { id: dto.id } });
    if (!p) throw AppError.notFound('محصول یافت نشد.');
    if (p.status !== 'pending') {
      throw AppError.conflict('این آگهی قبلاً بررسی شده است.', 'ALREADY_REVIEWED');
    }
    if (!dto.approve && (!dto.rejectionReasons || dto.rejectionReasons.length === 0)) {
      throw AppError.badRequest('دلیل (یا دلایل) رد شدن را وارد کنید.', 'REASON_REQUIRED');
    }
    const updated = await this.prisma.product.update({
      where: { id: dto.id },
      data: dto.approve
        ? { status: 'confirmed' }
        : { status: 'rejected', rejectionReasons: dto.rejectionReasons },
    });
    this.cache.invalidateTag('products');
    this.cache.invalidateTag(`product:${dto.id}`);
    // تأیید/رد ادمین هم نمای عمومی همان آگهی را عوض می‌کند — فرانت فوری تازه شود
    notifyProductChanged(dto.id);
    return { id: updated.id, status: updated.status };
  }

  /** POST /products/deleteMyProduct — حذف نرم (۲۲-۱۲: بدون تب پنل؛ از نظر
   *  فروشنده/بازار حذف است و فقط سوابقش نزد آیمچ می‌ماند)؛
   *  سوابق قیمت/موجودی/حداقل فروش در ProductEditHistory می‌ماند تا در موارد
   *  اختلاف قابل رجوع باشد (خواسته مالک ۳-۱۱ — فروشنده‌ای که بعد از فروش
   *  آگهی را حذف کند، تاریخ از بین نمی‌رود). صفحهٔ عمومی آگهی (ورودی گوگل)
   *  حذف نمی‌شود؛ بنر «حذف شده» + محصولات مشابه نشان می‌دهد (سئو حفظ). */
  async deleteMyProduct(user: AuthUser, id: number) {
    const p = await this.prisma.product.findUnique({ where: { id } });
    if (!p || p.userId !== user.id) throw AppError.notFound('محصول یافت نشد.');
    if (p.status === 'deleted') return { ok: true as const };

    await this.prisma.product.update({
      where: { id },
      data: { status: 'deleted', isLadder: false },
    });
    // رخداد حذف نرم — اسنپ‌شات کامل لحظهٔ حذف
    await this.prisma.productEditHistory.create({
      data: {
        productId: id,
        userId: user.id,
        action: 'delete',
        before: historySnapshot(p),
        after: null,
      },
    });
    this.cache.invalidateTag('products');
    this.cache.invalidateTag(`product:${id}`);
    // فرانت هم بلافاصله تازه کند — صفحهٔ عمومی آگهی از این پس بنر «حذف شده» نشان می‌دهد
    notifyProductChanged(id);
    return { ok: true as const };
  }

  /** POST /products/setMyProductVisibility — «عدم نمایش» موقت به دست مالک
   *  (خواسته مالک ۱۹-۱۱): آگهی از همهٔ نماها/جستجوی عمومی کنار می‌رود ولی
   *  در پنل خودش (تب «عدم نمایش») می‌ماند و هر وقت خواست با یک کلیک
   *  برمی‌گردد. حذف نرم نیست؛ ظرفیت بسته را همچنان می‌گیرد و نردبان
   *  فعالش دست نمی‌خورد (مالک در پنل می‌بیند و خودش تصمیم می‌گیرد). */
  async setMyProductVisibility(user: AuthUser, dto: { id: number; visible: boolean }) {
    const p = await this.prisma.product.findUnique({ where: { id: dto.id } });
    if (!p || p.userId !== user.id) throw AppError.notFound('محصول یافت نشد.');
    if (p.status === 'deleted') {
      throw AppError.badRequest('آگهی حذف‌شده قابل نمایش نیست.', 'DELETED');
    }
    const ownerPaused = !dto.visible;
    if (p.ownerPaused === ownerPaused) return { id: p.id, ownerPaused };

    const updated = await this.prisma.product.update({
      where: { id: dto.id },
      data: { ownerPaused },
    });
    // رخداد تغییر نمایش — بازگشت‌پذیر ولی سوابقش می‌ماند (الگوی حذف نرم)
    await this.prisma.productEditHistory.create({
      data: {
        productId: dto.id,
        userId: user.id,
        action: 'visibility',
        before: { ownerPaused: p.ownerPaused },
        after: { ownerPaused },
      },
    });
    this.cache.invalidateTag('products');
    this.cache.invalidateTag(`product:${dto.id}`);
    // فرانت هم بلافاصله تازه کند — به‌روزرسانی فوری نمای عمومی (کش Next)
    notifyProductChanged(dto.id);
    return { id: updated.id, ownerPaused };
  }

  // ─── فروشنده عمومی ─────────────────────────────────────────────────────────

  /**
   * POST /products/getSellerPhone — سرویس اختصاصی شماره تماس فروشنده
   * (امنیت ۱-۱۱): شمارهٔ موبایل فقط از همین مسیرِ توکندار بیرون می‌آید و
   * هرگز در لیست/جزئیات عمومی نیست. دو مسیر: آگهی (id) یا پروفایل (userName).
   *
   * سهمیهٔ روزانه: رایگان ۱۰ کاربر / بستهٔ فعال ۳۰ کاربر — دیدن دوبارهٔ
   * همان فروشنده امروز سهمیه نمی‌سوزاند. تلاش‌ها در سرویس امنیت شمرده
   * می‌شوند؛ چکش‌کاری = بلاک خودکار کاربر و شماره‌اش.
   * خریدار واردشده همان لحظه به‌عنوان «تماس» ثبت می‌شود تا ادمین بداند کی به
   * کی زنگ زده. خودِ فروشنده شمارهٔ خودش را بدون سهمیه و ثبت می‌بیند.
   */
  async getSellerPhone(caller: AuthUser, dto: { id?: number; userName?: string }, ip?: string) {
    let sellerId: string;
    let productId: number | null = null;
    const source = dto.userName ? 'profile' : 'product';

    if (dto.id != null) {
      const product = await this.prisma.product.findUnique({
        where: { id: dto.id },
        select: { id: true, userId: true, status: true, ownerPaused: true },
      });
      // (۲۲-۱۲) آگهیِ «عدم‌نمایش» هم مثل حذف‌شده شماره نمی‌دهد: مالکش
      // خودش آن را از دید کنار گذاشته — تماس ناگهانی نقض عمد اوست
      if (!product || product.status !== 'confirmed' || product.ownerPaused === true) {
        throw AppError.notFound('آگهی یافت نشد.');
      }
      sellerId = product.userId;
      productId = product.id;
    } else if (dto.userName?.trim()) {
      const sellerRow = await this.prisma.user.findUnique({
        where: { userName: dto.userName.trim() },
        select: { id: true },
      });
      if (!sellerRow) throw AppError.notFound('فروشنده یافت نشد.');
      sellerId = sellerRow.id;
    } else {
      throw AppError.badRequest('آگهی یا شناسه فروشنده لازم است.', 'SELLER_TARGET_REQUIRED');
    }

    const seller = await this.prisma.user.findUnique({
      where: { id: sellerId },
      select: { id: true, phone: true, firstName: true, lastName: true, userName: true, isActive: true, allowCalls: true },
    });
    if (!seller || !seller.isActive) throw AppError.notFound('فروشنده یافت نشد.');

    // امکان تماس خاموش (خواسته مالک ۴-۱۱) — کاربر فقط چت را می‌خواهد؛
    // خودِ فروشنده شماره خودش را بدون گیت می‌بیند
    if (seller.allowCalls === false && caller.id !== seller.id) {
      throw AppError.forbidden(
        'این کاربر امکان تماس را غیرفعال کرده است؛ می‌توانید از گفتگوی چت استفاده کنید.',
        'CALLS_DISABLED',
      );
    }

    // سهمیهٔ بستهٔ تماس‌گیرنده — بستهٔ فعال لحاظ شده (۱-۱۱)
    const me = await this.prisma.user.findUnique({
      where: { id: caller.id },
      select: { activePakageType: true, packageExpiresAt: true },
    });
    const myPakage = effectivePakageType(me?.activePakageType ?? 0, me?.packageExpiresAt);
    // (۲۸-۱۲) سقف از اعدادِ زندهٔ بستهٔ کاربر — نه ثابت کد
    const limit = await this.calls.dailyLimit(myPakage);

    // ردپای امنیتی تلاش‌ها — چکش‌کاری = بلاک خودکار (ممکن است خطا بدهد)
    await this.security.noteContactReveal(caller.id, ip, limit);

    // گیت سهمیهٔ روزانه — کاربرهای متمایزِ امروز (خود فروشنده معاف است)
    await this.calls.assertDailyQuota(caller, seller.id, myPakage);

    // ثبت تماس — فقط برای خریدار واردشده و غیر از خود فروشنده؛ best-effort
    let callLogged = false;
    if (caller && caller.id !== seller.id) {
      try {
        await this.calls.reportCall(caller, { calleeId: seller.id, productId: productId ?? undefined, source });
        callLogged = true;
      } catch {
        /* ثبت تماس نباید نمایش شماره را خراب کند */
      }
    }

    // تماس‌های باقی‌ماندهٔ امروز — کلاینت می‌تواند به کاربر نشان بدهد
    const contacted = await this.calls.contactedToday(caller.id);
    const callsLeftToday = Math.max(0, limit - contacted.size);

    return {
      sellerId: seller.id,
      phone: seller.phone,
      firstName: seller.firstName,
      lastName: seller.lastName,
      userName: seller.userName,
      callLogged,
      callsLeftToday,
    };
  }

  /** POST /products/getSeller — پروفایل کسب‌وکار + آگهی‌های تاییدشده.
   * غنی‌شده (خواسته «پروفایل عین پاسکال»): مکان، وضعیت آنلاین، خلاصه نظرات،
   * احتمال پاسخگویی (درصد مکالمات که فروشنده جواب داده) و آمار عرضه.
   * کش ۳۰s — DB آتلاس راه دور است و این مسیر ~۱۰ کوئری دارد (هر کدام ~۲۰۰ms RTT)؛
   * وضعیت آنلاینِ زنده را کلاینت جدا از /presence/status می‌گیرد. مهر آنلاین
   * در هر فراخوانی تازه می‌شود (خروج صریح لحظه‌ای در کش نمی‌ماند). */
  async getSeller(userName: string) {
    const cached = await this.cache.wrap(
      `seller:${userName}`,
      { ttlMs: TTL.SHORT, tags: [`seller:${userName}`] },
      async () => this.getSellerUncached(userName),
    );
    // آنلاین از کش نمی‌آید — حقیقتِ لحظه از حضور (خروج فوری معتبر بماند)
    cached.user.online = await this.presence.isOnline(cached.user.id);
    return cached;
  }

  private async getSellerUncached(userName: string) {
    const seller = await this.prisma.user.findUnique({ where: { userName } });
    if (!seller || !seller.isActive) throw AppError.notFound('فروشنده یافت نشد.');

    const rows = await this.prisma.product.findMany({
      where: { userId: seller.id, status: 'confirmed', ownerPaused: false },
      orderBy: NATURAL_ORDER,
      take: 48,
    });
    // احتمال پاسخگویی — مکالماتی که خریدار شروع کرده چندتایش جواب فروشنده دارد.
    // کوئری‌ها با threadId IN (ایندکس‌دار) نه فیلتر رابطه‌ای thread.sellerId —
    // فیلتر رابطه‌ای اسکن کل پیام‌ها را می‌کشد (سنجش: ۰.۶s → سریع).
    const sellerThreadIds = (
      await this.prisma.chatThread.findMany({
        where: { sellerId: seller.id },
        select: { id: true },
        take: 500, // سقف آمار — فروشنده با ۵۰۰+ مکالمه به‌روزرسانی کافی است
      })
    ).map((t) => t.id);

    const [gallery, names, avatarFile, userGallery, userCertificates, locNames, reviewAgg, bCommentAgg, chatStats] = await Promise.all([
      this.uploads.galleryMap(rows.map((r) => r.id)),
      this.hydrateNames(rows),
      this.prisma.file.findFirst({
        where: { relatedModel: 'User', relatedId: seller.id, fieldKey: 'avatar' },
        orderBy: { createdAt: 'desc' },
        select: { url: true, thumbUrl: true },
      }),
      // گالری/گواهی‌های کسب‌وکار فروشنده (تصاویر مربوطه — عین پاسکال)
      this.prisma.file.findMany({
        where: { relatedModel: 'User', relatedId: seller.id, fieldKey: 'gallery' },
        orderBy: { createdAt: 'asc' },
        take: 12,
        select: { url: true, thumbUrl: true },
      }),
      this.prisma.file.findMany({
        where: { relatedModel: 'User', relatedId: seller.id, fieldKey: 'certificate' },
        orderBy: { createdAt: 'asc' },
        take: 8,
        select: { url: true, thumbUrl: true },
      }),
      this.locations.getNames(
        seller.provinceId != null ? [seller.provinceId] : [],
        seller.cityId != null ? [seller.cityId] : [],
      ),
      // میانگین امتیاز سرصفحه پروفایل — فقط از نظرهای تأییدشدهٔ ادمین
      // (قانون انتشار مالک ۲-۱۱؛ pending/rejected در امتیاز عمومی حساب نمی‌شوند)
      // + کامنت‌های پاسکالی (b_comment) هم در مجموع حساب می‌شوند (خاستهٔ مالک
      // ۱۳-۱۱ — نویسندگان ساختگی user_for_b_comment؛ همان ترکیب صفحهٔ نظرات)
      this.prisma.sellerReview.aggregate({
        where: { sellerId: seller.id, status: 'approved' },
        _sum: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.bComment.aggregate({
        where: { sellerId: seller.id },
        _sum: { rating: true },
        _count: { _all: true },
      }),
      sellerThreadIds.length
        ? Promise.all([
            this.prisma.chatMessage.groupBy({
              by: ['threadId'],
              where: { threadId: { in: sellerThreadIds }, senderId: { not: seller.id } },
              _count: { _all: true },
            }),
            this.prisma.chatMessage.groupBy({
              by: ['threadId'],
              where: { threadId: { in: sellerThreadIds }, senderId: seller.id },
              _count: { _all: true },
            }),
          ])
        : [[], []],
    ]);

    const buyerThreads = new Set(chatStats[0].map((g) => g.threadId));
    const sellerReplied = chatStats[1].filter((g) => buyerThreads.has(g.threadId)).length;
    const responseRate =
      buyerThreads.size > 0 ? Math.round((sellerReplied / buyerThreads.size) * 100) : null;

    // مجموع موجودی عرضه — همه با یک واحد نیستند؛ فقط اقلام هم‌واحد ردیف اول
    const totalStock = rows.length ? rows.reduce((a, r) => a + r.stock, 0) : 0;

    return {
      user: {
        id: seller.id,
        userName: seller.userName,
        firstName: seller.firstName,
        lastName: seller.lastName,
        sex: seller.sex,
        // بستهٔ مؤثر (منقضی = ۰) — بج «فروشنده ویژه» پروفایل عمومی به آن وابسته است؛
        // قبلاً هاردکد 0 بود و نشان طلایی هرگز روی پروفایل نمی‌افتاد
        activePakageType: effectivePakageType(seller.activePakageType, seller.packageExpiresAt),
        isVerified: seller.isVerified,
        businessDesc: seller.businessDesc ?? null,
        avatarUrl: avatarFile?.thumbUrl ?? avatarFile?.url ?? null,
        // ── فیلدهای پروفایل کسب‌وکار (embedded myuser_profiles پاسکال) ──
        address: (seller.profile as { address?: string } | null)?.address ?? null,
        // publicPhone حذف شد (امنیت ۱-۱۱): شمارهٔ موبایل هرگز در دیتای عمومی
        // نیست — فقط سرویس اختصاصی getSellerPhone آن را برمی‌گرداند.
        isCompany: Boolean((seller.profile as { isCompany?: boolean } | null)?.isCompany),
        companyName: (seller.profile as { companyName?: string } | null)?.companyName ?? null,
        // صنف کسب‌وکار (خواسته مالک ۳-۱۱) — سوپرمارکت/قنادی/…؛ پایهٔ بازاریابی و تبلیغات
        businessCategory: (seller.profile as { businessCategory?: string } | null)?.businessCategory ?? null,
        gallery: userGallery.map((f) => ({ url: f.url, thumbUrl: f.thumbUrl ?? f.url })),
        certificates: userCertificates.map((f) => ({ url: f.url, thumbUrl: f.thumbUrl ?? f.url })),
        createdAt: fmtDate(seller.createdAt),
        // ── غنی‌سازی پروفایل (پاسکال‌گونه) ──
        online: await this.presence.isOnline(seller.id),
        lastSeenAt: seller.lastSeenAt,
        provinceName: seller.provinceId != null ? locNames.provinces.get(seller.provinceId) ?? null : null,
        cityName: seller.cityId != null ? locNames.cities.get(seller.cityId) ?? null : null,
        reviewSummary: (() => {
          const cnt = reviewAgg._count._all + bCommentAgg._count._all;
          const sum = (reviewAgg._sum.rating ?? 0) + (bCommentAgg._sum.rating ?? 0);
          return { avg: cnt > 0 ? Math.round((sum / cnt) * 10) / 10 : 0, count: cnt };
        })(),
        responseRate,
        productCount: rows.length,
        totalStock,
      },
      products: rows.map((r) => this.toDto(r, gallery.get(r.id) ?? [], names)),
    };
  }

  // ─── جستجو ──────────────────────────────────────────────────────────────────

  /**
   * POST /products/searchSuggestions — پیشنهاد زندهٔ هدر.
   * (۳۱-۱۲) توکنی شد و پیشنهادها دیگر «ناپیدا» نیستند: قبلاً پیشنهاد
   * «قیمت کابل 3در 6 …» ساخته می‌شد ولی جستجوی همان عبارت صفر نتیجه می‌داد
   * (باگ مالک). حالا: نام‌ها با همان موتور توکنی جستجو می‌شوند؛ پیشوند
   * «قیمت» توقفی است و جستجوی پیشنهاد دقیقاً همان آگهی را برمی‌گرداند.
   * محصولات (پرمخاطب‌ترین‌ها) اول، بعد دسته‌های هم‌واژه — سقف ۶.
   */
  async searchSuggestions(typedText: string): Promise<string[]> {
    const q = typedText.trim();
    if (!q) return [];

    const plan = buildSearchPlan(q);
    // واریانت‌های همهٔ توکن‌ها برای تطبیق نام‌های نرمال‌نشده (رقم فارسی و…)
    const forms = plan.tokens.flatMap((t) => tokenVariants(t));

    const [cats, prods] = await Promise.all([
      this.categories.getAllCategories(), // کش‌شده
      this.prisma.product.findMany({
        where: {
          status: 'confirmed',
          ownerPaused: false,
          ...(await this.activeUsers.productVisibleUserWhere()),
          ...(plan.whereAll as Prisma.ProductWhereInput | null),
        },
        select: { productName: true, viewCount: true },
        orderBy: { viewCount: 'desc' },
        take: 8,
      }),
    ]);

    // خروجی: اول «قیمت {نام}»ها (اکنون خودشان قابل‌جستجویند)، بعد دسته‌ها
    const out: string[] = [];
    const seen = new Set<string>();
    for (const p of prods) {
      const label = `قیمت ${p.productName}`;
      if (!seen.has(label)) {
        seen.add(label);
        out.push(label);
      }
      if (out.length >= 4) break;
    }
    const walk = (nodes: Array<{ category_name: string; children: unknown }>): void => {
      for (const n of nodes) {
        // دسته: نامش «هر» فرم/توکنی از پرس‌وجو را داشته باشد (اتوکامپلتِ آزاد)
        if (forms.some((f) => normalizeFa(n.category_name).includes(f)) || n.category_name.includes(q)) {
          if (!seen.has(n.category_name)) {
            seen.add(n.category_name);
            out.push(n.category_name);
          }
        }
        walk(n.children as Array<{ category_name: string; children: unknown }>);
      }
    };
    walk(cats as unknown as Array<{ category_name: string; children: unknown }>);
    return out.slice(0, 6);
  }

  // ─── داخلی ──────────────────────────────────────────────────────────────────

  /** id عددی افزایشی — increment اتمیک روی جدول Counter */
  private async nextProductId(): Promise<number> {
    const counter = await this.prisma.counter.upsert({
      where: { id: 'product' },
      create: { id: 'product', seq: PRODUCT_START_ID },
      update: { seq: { increment: 1 } },
    });
    return counter.seq;
  }

  /**
   * join نام‌ها برای نمایش — سه کوئری دسته‌ای (کاربران/لوکیشن‌ها + درخت کش‌شده دسته‌ها).
   * چون خروجی لیست/جزئیات کش می‌شود، این join فقط روی cache-miss اجرا می‌شود.
   */
  private async hydrateNames(rows: Array<{ userId: string; categoryId: number; subCategoryId: number; provinceId: number | null; cityId: number | null }>): Promise<NameMaps> {
    if (rows.length === 0) return EMPTY_MAPS;

    const userIds = [...new Set(rows.map((r) => r.userId))];
    const provinceIds = [...new Set(rows.map((r) => r.provinceId))].filter((id): id is number => id != null);
    const cityIds = [...new Set(rows.map((r) => r.cityId))].filter((id): id is number => id != null);
    const catIds = [...new Set(rows.flatMap((r) => [r.categoryId, r.subCategoryId]))];

    const [userRows, catMap, locNames] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, userName: true, firstName: true, lastName: true, isVerified: true, avatarUrl: true },
      }),
      this.categories.getNameMap(), // کش‌شده
      this.locations.getNames(provinceIds, cityIds),
    ]);

    const users = new Map(
      userRows.map((u) => [
        u.id,
        { userName: u.userName, firstName: u.firstName, lastName: u.lastName, isVerified: u.isVerified, avatarUrl: u.avatarUrl },
      ]),
    );
    const cats = new Map<number, string>();
    for (const id of catIds) cats.set(id, catMap.get(id)?.category_name ?? '—');

    return { users, cats, provs: locNames.provinces, cities: locNames.cities };
  }

  /** نگاشت ردیف DB → DTO فرانت (camelCase) + عکس‌ها از جدول File + نام‌های join‌شده */
  private toDto(
    p: {
      id: number;
      productName: string;
      slug: string;
      description: string;
      stock: number;
      minSalePrice: number;
      minSaleAmount: number;
      unit: string;
      categoryId: number;
      subCategoryId: number;
      provinceId: number | null;
      cityId: number | null;
      userId: string;
      isLadder: boolean;
      isElevated: boolean;
      hasVideo: boolean;
      isOld: boolean;
      viewCount: number;
      ownerPaused: boolean;
      priceValidityDays?: number | null;
      priceUpdatedAt?: Date | null;
      status: string;
      features: unknown;
      rejectionReasons: unknown;
      // (۲۸-۱۱ دور ۵/۷) شرایط معاملهٔ عمده
      sellerType?: string | null;
      paymentTypes?: string[];
      hasAnalysis?: boolean;
      shipping?: boolean;
      shippingPayer?: string | null;
      commissionSale?: boolean;
      consumerUnitAmount?: number | null;
      consumerUnit?: string | null;
      consumerPrice?: number | null;
      tieredDiscounts?: unknown;
      profitPercent?: number | null;
      createdAt: Date;
      updatedAt: Date;
    },
    gallery: Array<{ url: string; thumbUrl: string | null }>,
    names: NameMaps,
  ): ProductDto {
    const photos = gallery.map((f) => f.url);
    const photoThumbs = gallery.map((f) => f.thumbUrl ?? f.url);
    // دستهٔ آیمچ (۲۶-۱۱) — مشتق از id باسکول زیردسته؛ فالبک با نام باسکول
    // برای دسته‌های تازهٔ ایمپورت‌شدهٔ بیرون از نگاشت id
    const v2Key = v2KeyForBuskol(
      p.subCategoryId,
      names.cats.get(p.subCategoryId) ?? null,
    );
    const v2Path = v2PathForKey(v2Key);
    const features = Array.isArray(p.features)
      ? (p.features as Array<{ key: string; value: string }>)
      : [];
    const rejectionReasons = Array.isArray(p.rejectionReasons)
      ? (p.rejectionReasons as string[])
      : [];
    const seller = names.users.get(p.userId);
    const UNKNOWN = '—';

    return {
      id: p.id,
      productName: p.productName,
      slug: p.slug,
      description: p.description,
      stock: p.stock,
      minSalePrice: p.minSalePrice,
      minSaleAmount: p.minSaleAmount,
      unit: p.unit,
      categoryId: p.categoryId,
      categoryName: names.cats.get(p.categoryId) ?? UNKNOWN,
      subCategoryId: p.subCategoryId,
      subCategoryName: names.cats.get(p.subCategoryId) ?? UNKNOWN,
      v2Key: v2Key ?? null,
      v2Path: v2Path.length ? v2Path : v2Key ? [v2Key] : [],
      v2LeafName: v2Path.at(-1) ?? null,
      provinceId: p.provinceId,
      provinceName: names.provs.get(p.provinceId ?? -1) ?? UNKNOWN,
      cityId: p.cityId,
      cityName: names.cities.get(p.cityId ?? -1) ?? UNKNOWN,
      myuserId: p.userId,
      seller: {
        id: p.userId,
        userName: seller?.userName ?? UNKNOWN,
        firstName: seller?.firstName ?? UNKNOWN,
        lastName: seller?.lastName ?? UNKNOWN,
        activePakageType: 0,
        isVerified: seller?.isVerified ?? false,
        avatarUrl: seller?.avatarUrl ?? null,
      },
      isLadder: p.isLadder,
      isElevated: p.isElevated, // فروشنده ویژه — denorm از بسته فعال (۳۰-۱۰)
      hasVideo: p.hasVideo,
      isOld: p.isOld,
      viewCount: p.viewCount,
      // عدم نمایش موقت (۱۹-۱۱) — پنل «محصولات من» تب «عدم نمایش» را با همین می‌سازد
      ownerPaused: p.ownerPaused === true,
      // اعتبار قیمت + مهر آخرین تغییر + پرچم انقضا (۷-۱۱ دور هفدهم) — پنل
      // «محصولات من» بج «قیمت منقضی شده» را با همین می‌سازد
      // پنجرهٔ اعتبار سقف‌دار (۲۷-۱۲) — مقدارهای زبالهٔ ایمپورتی (۳۶۵۰=۱۰سال)
      // به ۱۵ بریده می‌شوند؛ فرم ویرایش/مدال سریع هم همین مقدار را پیش‌پر می‌کنند
      priceValidityDays: effectivePriceValidityDays(p),
      priceUpdatedAt: fmtDate(p.priceUpdatedAt ?? null),
      priceExpired: isPriceExpired({
        priceUpdatedAt: p.priceUpdatedAt ?? null,
        priceValidityDays: p.priceValidityDays,
      }),
      createdAt: fmtDate(p.createdAt),
      updatedAt: fmtDate(p.updatedAt),
      photos,
      photoThumbs,
      // status همیشه می‌رود — تب‌های «محصولات من» به آن فیلتر می‌شوند
      status: p.status,
      features,
      // (۲۸-۱۱ دور ۵) شرایط معاملهٔ عمده — برای پیش‌پر کردن فرم ویرایش/دیده‌شدن پنل
      sellerType: normSellerType(p.sellerType) ?? p.sellerType ?? null,
      paymentTypes: Array.isArray(p.paymentTypes) ? p.paymentTypes : [],
      hasAnalysis: p.hasAnalysis === true,
      shipping: p.shipping === true,
      shippingPayer:
        p.shipping === true && (p.shippingPayer === 'خریدار' || p.shippingPayer === 'فروشنده')
          ? p.shippingPayer
          : null,
      commissionSale: p.commissionSale === true,
      // (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — null = اعلام‌نشده؛ سود
      // denorm است ولی اگر فرم قدیمی مقدار نفرستاده باشد همین‌جا حساب می‌شود
      consumerUnitAmount: p.consumerUnitAmount ?? null,
      consumerUnit: p.consumerUnit ?? null,
      consumerPrice: p.consumerPrice ?? null,
      tieredDiscounts: normalizeTiers(
        Array.isArray(p.tieredDiscounts)
          ? (p.tieredDiscounts as Array<{ min: number; percent: number; price?: number }>)
          : null,
        p.minSalePrice,
      ),
      profitPercent:
        p.profitPercent != null
          ? p.profitPercent
          : computeProfitPercent(p.minSalePrice, p.consumerPrice, p.consumerUnitAmount),
      ...(p.status !== 'confirmed' ? { rejectionReasons } : {}),
    };
  }
}
