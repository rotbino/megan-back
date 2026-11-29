import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { bkPackageTitle } from './b-user-data';

/**
 * داشبورد گزارش آگهی‌ها — پشت صفحهٔ «دیتا ایمپورت → داشبورد گزارش».
 *
 * سه اندپوینت:
 *  · overview — همهٔ آمار داشبورد در یک پاسخ (کش ۲ دقیقه‌ای در حافظه تا
 *    چارت‌ها با هر بار باز شدن صفحه کل کلاستر را نکوبند)؛
 *  · users?segment=… — دریل‌داون: کاربرانِ هر تکهٔ نمودار (بستهٔ فعال،
 *    بدون آگهی، سطل‌های «چند آگهی» و…) با صفحه‌بندی؛
 *  · ads?segment=… — دریل‌داون آگهی‌ها (وضعیت‌ها، بدون عکس، دستهٔ × و…).
 *
 * همهٔ اعداد مستقیم از aggregationهای مونگو می‌آیند — همان اعدادی که در
 * ممیزی‌های scripts/imach-listings-audit استخراج شدند، حالا همیشه زنده.
 */

const DAY_MS = 86_400_000;
const OVERVIEW_TTL_MS = 2 * 60_000;

/** کش عمومی overview — تا با هر باز شدن داشبورد کلاستر نکوبیده شود */
let overviewCache: { at: number; data: ReportsOverview } | null = null;

interface BucketDef {
  /** کلید segment برای دریل‌داون (ads-3-5 و…) */
  key: string;
  label: string;
  from: number | null;
  to: number | null;
}

/** سطل‌های هیستوگرام «آگهی به ازای کاربر» — از ۱ بالا (سطل ۰ جدا حساب می‌شود) */
const AD_BUCKETS: BucketDef[] = [
  { key: 'ads-1', label: '۱ آگهی', from: 1, to: 1 },
  { key: 'ads-2', label: '۲ آگهی', from: 2, to: 2 },
  { key: 'ads-3-5', label: '۳ تا ۵', from: 3, to: 5 },
  { key: 'ads-6-10', label: '۶ تا ۱۰', from: 6, to: 10 },
  { key: 'ads-11-20', label: '۱۱ تا ۲۰', from: 11, to: 20 },
  { key: 'ads-21-50', label: '۲۱ تا ۵۰', from: 21, to: 50 },
  { key: 'ads-51-100', label: '۵۱ تا ۱۰۰', from: 51, to: 100 },
  { key: 'ads-100plus', label: 'بیش از ۱۰۰', from: 101, to: null },
];

export interface ReportsOverview {
  generatedAt: string;
  kpis: {
    users: number;
    products: number;
    photos: number;
    buyRequests: number;
    adsPerUser: number;
    sellersWithAds: number;
    sellersWithoutAds: number;
    avgProductsPerActiveSeller: number;
    avgPhotosPerAd: number;
  };
  users: {
    bySource: { key: string; label: string; count: number }[];
    premiumPascal: number;
    premiumPackages: { packageType: number; title: string; count: number }[];
    neverLoggedIn: number;
    contacted: number;
    cameAfterContact: number;
    failed: number;
    selfImported: number;
    needsMigration: number;
    needsIdentityFix: number;
  };
  adsPerUser: { key: string; label: string; from: number | null; to: number | null; users: number }[];
  products: {
    byStatus: { key: string; label: string; count: number }[];
    byOwnerSource: { key: 'pascal' | 'native'; label: string; count: number }[];
    ownerLoggedIn: number;
    withoutPhotos: number;
    editedByUser: number;
    isOld: number;
    hasVideo: number;
    isLadder: number;
    isElevated: number;
    priceStaleness: { fresh6m: number; mid6to12m: number; older1y: number; noStamp: number };
  };
  topCategories: { id: number; name: string; count: number }[];
  timeline: { month: string; products: number; users: number }[];
}

export interface ReportUserRow {
  id: string;
  userName: string;
  bUserName: string | null;
  name: string;
  phone: string;
  avatarUrl: string | null;
  isActive: boolean;
  failedImport: boolean;
  importSource: string | null;
  isPremium: boolean;
  packageTitle: string | null;
  productsCount: number;
  createdAt: string | null;
  lastLoginAt: string | null;
  contactedAt: string | null;
  /** فقط سگمنت price-update-* — آخرین مهر قیمتِ آگهی‌های به‌روزشده در پنجره */
  lastPriceUpdateAt?: string | null;
  /** فقط سگمنت price-update-* — تعداد آگهی‌های به‌روزشده در پنجره */
  priceUpdatedCount?: number;
}

/* ─── گزارش‌های پراکندگی و آپدیت قیمت (۳۰-۱۱) ─── */

/** ردیف پراکندگی جغرافیایی — استان (سطح کشور) یا شهر (سطح استان) */
export interface GeoNodeRow {
  id: number;
  name: string;
  users: number;
  /** درصد نسبت به دامنهٔ سطح (کشور یا همان استان) */
  userPercent: number;
  ads: number;
  adPercent: number;
}

export interface GeoReport {
  level: 'province' | 'city';
  /** سطح city: استانِ دریل‌شده */
  province: { id: number; name: string } | null;
  rows: GeoNodeRow[];
  /** کاربر/آگهی بدون استان (سطح کشور) یا بدون شهر معتبر (سطح استان) */
  unknown: { users: number; ads: number };
  totals: { users: number; ads: number; scopeLabel: string };
}

/** ردیف پراکندگی دسته‌ای — گروه اصلی یا زیرگروه */
export interface CategoryNodeRow {
  id: number;
  name: string;
  ads: number;
  /** درصد نسبت به دامنهٔ والد (همهٔ گروه‌ها یا زیردرشت گرهٔ دریل‌شده) */
  adPercent: number;
  /** فروشندهٔ یکتا با حداقل ۱ آگهی در زیردرخت */
  users: number;
  userPercent: number;
  /** فرزند مستقیم — دریل عمیق‌تر ممکن است */
  childrenCount: number;
}

export interface CategoryReport {
  level: 'root' | 'node';
  node: { id: number; name: string } | null;
  /** مسیر از ریشه تا گرهٔ دریل‌شده (بردار نان) */
  path: { id: number; name: string }[];
  rows: CategoryNodeRow[];
  /** آگهی بدون دسته/خارج از درخت */
  unknown: number;
  totals: { ads: number; users: number };
}

export interface PriceUpdatesReport {
  generatedAt: string;
  totalProducts: number;
  /** پنجره‌های تجمعی ۱..۱۲ ماه اخیر */
  buckets: { months: number; count: number; percent: number }[];
}

export interface ReportAdRow {
  id: number;
  name: string;
  status: string;
  statusLabel: string;
  categoryId: number | null;
  categoryName: string | null;
  ownerUserName: string | null;
  ownerBUserName: string | null;
  ownerLastLoginAt: string | null;
  minSalePrice: number;
  stock: number;
  viewCount: number;
  isOld: boolean;
  isLadder: boolean;
  isElevated: boolean;
  photosCount: number;
  createdAt: string | null;
  priceUpdatedAt: string | null;
}

export interface ReportsPage<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  segment: string;
}

/** عضو یک تکهٔ نمودار (دسته/پنجرهٔ قیمت) — id هگز ObjectId کاربر */
interface MemberRow {
  id: string;
  /** فقط price-update — جدیدترین مهر قیمت کاربر در پنجره */
  last: string | null;
  /** تعداد آگهی زیردرشت/به‌روزشدهٔ کاربر */
  n: number;
}

/* ─── برچسب‌های ثابت ─── */
const STATUS_LABELS: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  rejected: 'ردشده',
  deleted: 'حذف‌شده',
};

const SOURCE_LABELS: Record<string, string> = {
  pascal: 'ایمپورت از باسکول',
  native: 'ثبت‌نام خودی',
  stub: 'استاب کامنت‌ها',
  daymat: 'ایمپورت از دیمت',
};

function toIso(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string' && v) return v;
  if (v && typeof v === 'object') {
    const d = (v as { $date?: unknown }).$date;
    if (typeof d === 'string') return d;
    if (d instanceof Date) return d.toISOString();
  }
  return null;
}

/** ObjectId در EJSON به شکل {$oid} می‌آید — رشتهٔ یکتای قابل‌لینک */
function toId(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') {
    const oid = (v as { $oid?: unknown }).$oid;
    if (typeof oid === 'string') return oid;
  }
  return String(v);
}

function facetCount(f: Record<string, unknown>, key: string): number {
  const arr = (f[key] ?? []) as { n?: number }[];
  return Number(arr[0]?.n ?? 0);
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /* ═════════════════════════ overview ═════════════════════════ */

  async overview(force = false): Promise<ReportsOverview> {
    if (!force && overviewCache && Date.now() - overviewCache.at < OVERVIEW_TTL_MS) {
      return overviewCache.data;
    }
    const data = await this.computeOverview();
    overviewCache = { at: Date.now(), data };
    return data;
  }

  private async computeOverview(): Promise<ReportsOverview> {
    /* ── ۱) هستهٔ کاربران — همهٔ فیلدهای خودِ سند User (بدون lookup) ── */
    const usersRows = (await this.run<UserFacet>('User', [
      {
        $facet: {
          total: [{ $count: 'n' }],
          pascal: [{ $match: { b_user_name: { $ne: null } } }, { $count: 'n' }],
          native: [
            { $match: { b_user_name: null, 'profile.bStub': { $ne: true } } },
            { $count: 'n' },
          ],
          stub: [{ $match: { 'profile.bStub': true } }, { $count: 'n' }],
          daymat: [{ $match: { import_source: 'daymat' } }, { $count: 'n' }],
          premiumPascal: [{ $match: { 'b.premium.isPremium': true } }, { $count: 'n' }],
          premiumPackages: [
            { $match: { 'b.premium.isPremium': true } },
            { $group: { _id: '$b.premium.packageType', n: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
          neverLoggedIn: [{ $match: { last_login_at: null } }, { $count: 'n' }],
          contacted: [{ $match: { 'b.contactedAt': { $ne: null } } }, { $count: 'n' }],
          cameAfterContact: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $gt: [{ $ifNull: ['$b.contactedAt', ''] }, ''] },
                    { $gt: ['$last_login_at', { $toDate: '$b.contactedAt' }] },
                  ],
                },
              },
            },
            { $count: 'n' },
          ],
          failed: [{ $match: { failed_import: true } }, { $count: 'n' }],
          needsMigration: [{ $match: { b_user_name: { $ne: null }, b: null } }, { $count: 'n' }],
          needsIdentityFix: [
            {
              $match: {
                $or: [
                  { $expr: { $eq: ['$user_name', '$b_user_name'] } },
                  { user_name: { $regex: '^bk-f-' } },
                  { user_name: { $regex: '^bk-c-' } },
                ],
              },
            },
            { $count: 'n' },
          ],
          perMonth: [
            { $match: { created_at: { $ne: null } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$created_at' } }, n: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ])) as UserFacet[];
    const usersAgg = this.first<UserFacet>(usersRows);

    /* ── ۲) ایمپورت خودی — شمارش یوزرهای یکتا با جلسهٔ done (بدون lookup!) ── */
    const selfAgg = await this.run<{ n?: number }>('WebImportSession', [
      { $match: { status: 'done' } },
      { $group: { _id: '$user_id' } },
      { $count: 'n' },
    ]);

    /* ── ۳) آگهی به ازای فروشنده — از سمت Product (بدون lookup سرِ کاربر) ── */
    const adsPerOwnerRows = (await this.run<AdsPerOwnerFacet>('Product', [
      { $group: { _id: '$user_id', n: { $sum: 1 } } },
      {
        $facet: {
          owners: [{ $count: 'n' }],
          buckets: [
            {
              $bucket: {
                groupBy: '$n',
                boundaries: [1, 2, 3, 6, 11, 21, 51, 101, 1e9],
                default: 'other',
                output: { count: { $sum: 1 } },
              },
            },
          ],
        },
      },
    ])) as AdsPerOwnerFacet[];
    const adsPerOwnerAgg = this.first<AdsPerOwnerFacet>(adsPerOwnerRows);

    /* ── ۴) هستهٔ آگهی‌ها — همهٔ فیلدهای خودِ سند Product ── */
    const now = new Date();
    const d6 = new Date(now.getTime() - 182 * DAY_MS).toISOString();
    const d12 = new Date(now.getTime() - 365 * DAY_MS).toISOString();
    const productsRows = (await this.run<ProductFacet>('Product', [
      {
        $facet: {
          total: [{ $count: 'n' }],
          byStatus: [{ $group: { _id: '$status', n: { $sum: 1 } } }],
          isOld: [{ $match: { is_old: true } }, { $count: 'n' }],
          hasVideo: [{ $match: { has_video: true } }, { $count: 'n' }],
          isLadder: [{ $match: { is_ladder: true } }, { $count: 'n' }],
          isElevated: [{ $match: { is_elevated: true } }, { $count: 'n' }],
          stale: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                fresh6m: {
                  $sum: { $cond: [{ $gte: ['$price_updated_at', { $date: d6 }] }, 1, 0] },
                },
                mid6to12m: {
                  $sum: {
                    $cond: [
                      { $and: [{ $lt: ['$price_updated_at', { $date: d6 }] }, { $gte: ['$price_updated_at', { $date: d12 }] }] },
                      1,
                      0,
                    ],
                  },
                },
                older1y: {
                  $sum: { $cond: [{ $lt: ['$price_updated_at', { $date: d12 }] }, 1, 0] },
                },
                noStamp: { $sum: { $cond: [{ $eq: ['$price_updated_at', null] }, 1, 0] } },
              },
            },
          ],
          perMonth: [
            { $match: { created_at: { $ne: null } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$created_at' } }, n: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ])) as ProductFacet[];
    const productsAgg = this.first<ProductFacet>(productsRows);

    /* ── ۵) آگهی‌ها بر اساس مالک — پاسکالی/خودی + ورودِ مالک ── */
    const ownerRows = (await this.run<OwnerFacet>('Product', [
      {
        $lookup: {
          from: 'User',
          localField: 'user_id',
          foreignField: '_id',
          pipeline: [{ $project: { b_user_name: 1, last_login_at: 1 } }],
          as: 'o',
        },
      },
      { $addFields: { _ob: { $arrayElemAt: ['$o.b_user_name', 0] }, _oll: { $arrayElemAt: ['$o.last_login_at', 0] } } },
      {
        $facet: {
          pascal: [{ $match: { _ob: { $ne: null } } }, { $count: 'n' }],
          native: [{ $match: { _ob: null } }, { $count: 'n' }],
          ownerLoggedIn: [{ $match: { _oll: { $ne: null } } }, { $count: 'n' }],
        },
      },
    ])) as OwnerFacet[];
    const ownerAgg = this.first<OwnerFacet>(ownerRows);

    /* ── ۶) پوشش عکس/ویرایش — از سمت File و تاریخچه (بدون lookup سرِ آگهی) ── */
    const photosRows = (await this.run<PhotosFacet>('File', [
      { $match: { related_model: 'Product', field_key: 'gallery' } },
      {
        $facet: {
          photos: [{ $count: 'n' }],
          productsWithPhotos: [{ $group: { _id: '$related_id' } }, { $count: 'n' }],
        },
      },
    ])) as PhotosFacet[];
    const photosAgg = this.first<PhotosFacet>(photosRows);

    const editsAgg = await this.run<{ n?: number }>('ProductEditHistory', [
      { $match: { action: 'edit' } },
      { $group: { _id: '$product_id' } },
      { $count: 'n' },
    ]);

    /* ── ۷) ۱۰ دستهٔ برتر (برگ) — group + نام ── */
    const topCatsRaw = (await this.run<TopCatRow>('Product', [
      { $group: { _id: '$sub_category_id', n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'Category',
          let: { cid: '$_id' },
          pipeline: [{ $match: { $expr: { $eq: ['$_id', '$$cid'] } } }, { $project: { category_name: 1 } }],
          as: 'c',
        },
      },
      { $addFields: { cname: { $arrayElemAt: ['$c.category_name', 0] } } },
      { $project: { _id: 1, n: 1, cname: 1 } },
    ])) as TopCatRow[];

    /* ── ۸) شمارنده‌های سایر جداول برای KPI ── */
    const [buyRequests] = await Promise.all([
      this.prisma.buyRequest.count(),
    ]);

    /* ── مونتاژ ── */
    const totalUsers = facetCount(usersAgg as unknown as Record<string, unknown>, 'total');
    const totalProducts = facetCount(productsAgg as unknown as Record<string, unknown>, 'total');
    const sellersWithAds = facetCount(adsPerOwnerAgg as unknown as Record<string, unknown>, 'owners');
    const photos = facetCount(photosAgg as unknown as Record<string, unknown>, 'photos');
    const productsWithPhotos = facetCount(photosAgg as unknown as Record<string, unknown>, 'productsWithPhotos');
    const editedByUser = Number(editsAgg[0]?.n ?? 0);
    const selfImported = Number(selfAgg[0]?.n ?? 0);

    const bucketRows = ((adsPerOwnerAgg.buckets ?? []) as { _id: unknown; count?: number }[]);
    const bucketByRange = new Map<string, number>();
    for (const b of bucketRows) {
      const idx = bucketIndexForId(b._id);
      if (idx >= 0 && AD_BUCKETS[idx]) bucketByRange.set(AD_BUCKETS[idx].key, Number(b.count ?? 0));
    }
    const adsPerUser: ReportsOverview['adsPerUser'] = [
      {
        key: 'no-ads',
        label: 'بدون آگهی',
        from: 0,
        to: 0,
        users: Math.max(0, totalUsers - sellersWithAds),
      },
      ...AD_BUCKETS.map((b) => ({
        key: b.key,
        label: b.label,
        from: b.from,
        to: b.to,
        users: bucketByRange.get(b.key) ?? 0,
      })),
    ];

    const statusRows = ((productsAgg.byStatus ?? []) as { _id?: string | null; n?: number }[])
      .filter((r) => r._id)
      .map((r) => ({ key: String(r._id), label: STATUS_LABELS[String(r._id)] ?? String(r._id), count: Number(r.n ?? 0) }))
      .sort((a, b) => b.count - a.count);

    const staleRow = ((productsAgg.stale ?? []) as Record<string, number | null>[])[0] ?? {};

    const pkgRows = ((usersAgg.premiumPackages ?? []) as { _id?: number; n?: number }[])
      .map((r) => ({ packageType: Number(r._id ?? 0), count: Number(r.n ?? 0) }))
      .filter((r) => r.packageType > 0 && r.count > 0);

    const timeline = mergeTimelines(
      (usersAgg.perMonth ?? []) as { _id?: string; n?: number }[],
      (productsAgg.perMonth ?? []) as { _id?: string; n?: number }[],
    );

    return {
      generatedAt: new Date().toISOString(),
      kpis: {
        users: totalUsers,
        products: totalProducts,
        photos,
        buyRequests,
        adsPerUser: totalUsers > 0 ? round2(totalProducts / totalUsers) : 0,
        sellersWithAds,
        sellersWithoutAds: Math.max(0, totalUsers - sellersWithAds),
        avgProductsPerActiveSeller: sellersWithAds > 0 ? round2(totalProducts / sellersWithAds) : 0,
        avgPhotosPerAd: totalProducts > 0 ? round2(photos / totalProducts) : 0,
      },
      users: {
        bySource: [
          { key: 'pascal', label: SOURCE_LABELS.pascal, count: facetCount(usersAgg as unknown as Record<string, unknown>, 'pascal') },
          { key: 'native', label: SOURCE_LABELS.native, count: facetCount(usersAgg as unknown as Record<string, unknown>, 'native') },
          { key: 'stub', label: SOURCE_LABELS.stub, count: facetCount(usersAgg as unknown as Record<string, unknown>, 'stub') },
          { key: 'daymat', label: SOURCE_LABELS.daymat, count: facetCount(usersAgg as unknown as Record<string, unknown>, 'daymat') },
        ].filter((s) => s.count > 0),
        premiumPascal: facetCount(usersAgg as unknown as Record<string, unknown>, 'premiumPascal'),
        premiumPackages: pkgRows.map((r) => ({
          packageType: r.packageType,
          title: bkPackageTitle(r.packageType),
          count: r.count,
        })),
        neverLoggedIn: facetCount(usersAgg as unknown as Record<string, unknown>, 'neverLoggedIn'),
        contacted: facetCount(usersAgg as unknown as Record<string, unknown>, 'contacted'),
        cameAfterContact: facetCount(usersAgg as unknown as Record<string, unknown>, 'cameAfterContact'),
        failed: facetCount(usersAgg as unknown as Record<string, unknown>, 'failed'),
        selfImported,
        needsMigration: facetCount(usersAgg as unknown as Record<string, unknown>, 'needsMigration'),
        needsIdentityFix: facetCount(usersAgg as unknown as Record<string, unknown>, 'needsIdentityFix'),
      },
      adsPerUser,
      products: {
        byStatus: statusRows,
        byOwnerSource: [
          { key: 'pascal', label: 'مالکِ پاسکالی', count: facetCount(ownerAgg as unknown as Record<string, unknown>, 'pascal') },
          { key: 'native', label: 'مالکِ خودی', count: facetCount(ownerAgg as unknown as Record<string, unknown>, 'native') },
        ],
        ownerLoggedIn: facetCount(ownerAgg as unknown as Record<string, unknown>, 'ownerLoggedIn'),
        withoutPhotos: Math.max(0, totalProducts - productsWithPhotos),
        editedByUser,
        isOld: facetCount(productsAgg as unknown as Record<string, unknown>, 'isOld'),
        hasVideo: facetCount(productsAgg as unknown as Record<string, unknown>, 'hasVideo'),
        isLadder: facetCount(productsAgg as unknown as Record<string, unknown>, 'isLadder'),
        isElevated: facetCount(productsAgg as unknown as Record<string, unknown>, 'isElevated'),
        priceStaleness: {
          fresh6m: Number(staleRow.fresh6m ?? 0),
          mid6to12m: Number(staleRow.mid6to12m ?? 0),
          older1y: Number(staleRow.older1y ?? 0),
          noStamp: Number(staleRow.noStamp ?? 0),
        },
      },
      topCategories: topCatsRaw.map((r) => ({
        id: Number(r._id ?? 0),
        name: String(r.cname ?? `دستهٔ ${r._id}`),
        count: Number(r.n ?? 0),
      })),
      timeline,
    };
  }

  /* ═════════════════ دریل‌داون: کاربران هر تکه ═════════════════ */

  async users(segment: string, page = 1, pageSize = 20): Promise<ReportsPage<ReportUserRow>> {
    page = Math.max(1, Math.floor(page));
    pageSize = Math.min(100, Math.max(5, Math.floor(pageSize)));

    const filter: Record<string, unknown> = {};
    let adsRange: { gte: number | null; lte: number | null } | null = null;
    /** حالت عضو (cat-user / price-update) — فهرست ازپیش‌محاسبه‌شده، صفحه‌بندی JS و $in */
    let members: MemberRow[] | null = null;

    if (segment.startsWith('geo-p-')) {
      const pid = Number(segment.slice(6));
      if (!Number.isFinite(pid)) throw new NotFoundException('شناسهٔ استان نامعتبر');
      filter.province_id = pid;
    } else if (segment.startsWith('geo-c-')) {
      const cid = Number(segment.slice(6));
      if (!Number.isFinite(cid)) throw new NotFoundException('شناسهٔ شهر نامعتبر');
      filter.city_id = cid;
    } else if (segment.startsWith('cat-user-')) {
      const catId = Number(segment.slice(9));
      if (!Number.isFinite(catId)) throw new NotFoundException('شناسهٔ دسته نامعتبر');
      // مرتب با «بیشترین آگهیِ زیردرشت» — بدون lookup سنگین per-user
      members = await this.catUserMembers(catId);
    } else if (segment.startsWith('price-update-')) {
      const m = Number(segment.slice(13));
      if (!Number.isInteger(m) || m < 1 || m > 12) throw new NotFoundException('پنجرهٔ ماهانهٔ نامعتبر (۱..۱۲)');
      // مرتب از جدیدترین مهر قیمت به قدیمی‌ترین (خواستهٔ مالک)
      members = await this.priceUpdateMembers(m);
    } else
    switch (segment) {
      case 'premium-active':
        filter['b.premium.isPremium'] = true;
        break;
      case 'package-1':
      case 'package-2':
      case 'package-3':
        filter['b.premium.packageType'] = Number(segment.split('-')[1]);
        break;
      case 'pascal':
        filter.b_user_name = { $ne: null };
        break;
      case 'native':
        filter.$and = [{ b_user_name: null }, { 'profile.bStub': { $ne: true } }];
        break;
      case 'stub':
        filter['profile.bStub'] = true;
        break;
      case 'daymat':
        filter.import_source = 'daymat';
        break;
      case 'never-login':
        filter.last_login_at = null;
        break;
      case 'logged-in':
        filter.last_login_at = { $ne: null };
        break;
      case 'contacted':
        filter['b.contactedAt'] = { $ne: null };
        break;
      case 'came-after-contact':
        filter.$and = [
          { last_login_at: { $ne: null } },
          {
            $expr: {
              $and: [
                { $gt: [{ $ifNull: ['$b.contactedAt', ''] }, ''] },
                { $gt: ['$last_login_at', { $toDate: '$b.contactedAt' }] },
              ],
            },
          },
        ];
        break;
      case 'failed':
        filter.failed_import = true;
        break;
      case 'self-imported':
        // جلسهٔ «ایمپورت از وب» کامل‌شده با دست خود کاربر — بعد از $lookup
        // ساخته و فیلتر می‌شود (پایپ‌لاین پایین‌تر)
        break;
      case 'no-ads':
        adsRange = { gte: 0, lte: 0 };
        break;
      case 'with-ads':
        adsRange = { gte: 1, lte: null };
        break;
      default: {
        const b = AD_BUCKETS.find((x) => x.key === segment);
        if (b) {
          adsRange = { gte: b.from ?? 0, lte: b.to };
        } else {
          throw new NotFoundException(`سگمنت ناشناخته: ${segment}`);
        }
      }
    }

    /* حالت عضو: صفحه‌بندی روی فهرست مرتب‌شده در JS و $in مستقیم روی _id —
       به‌جای lookup per-user که روی ۵۵ هزار کاربر ~۲۰ ثانیه طول می‌کشید */
    let memberTotal = 0;
    let memberPage: MemberRow[] = [];
    if (members) {
      memberTotal = members.length;
      memberPage = members.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);
      filter._id = { $in: memberPage.map((x) => ({ $oid: x.id })) };
    }

    const pipeline: Record<string, unknown>[] = [
      { $match: filter },
      {
        $lookup: {
          from: 'Product',
          let: { uid: '$_id' },
          pipeline: [{ $match: { $expr: { $eq: ['$user_id', '$$uid'] } } }, { $count: 'n' }],
          as: '_pc',
        },
      },
      { $addFields: { productsCount: { $ifNull: [{ $arrayElemAt: ['$_pc.n', 0] }, 0] } } },
      // ایمپورت خودی — فیلد ساختگی بعد از lookup (مثل صفحهٔ مدیریت کاربران)
      ...(segment === 'self-imported'
        ? [
            {
              $lookup: {
                from: 'WebImportSession',
                let: { uid: '$_id' },
                pipeline: [
                  { $match: { $expr: { $eq: ['$user_id', '$$uid'] }, status: 'done' } },
                  { $limit: 1 },
                ],
                as: '_wic',
              },
            },
            { $match: { $expr: { $gt: [{ $size: { $ifNull: ['$_wic', []] } }, 0] } } },
          ]
        : []),
      ...(adsRange
        ? [
            {
              $match: {
                $expr: {
                  $and: [
                    ...(adsRange.gte !== null ? [{ $gte: ['$productsCount', adsRange.gte] }] : []),
                    ...(adsRange.lte !== null ? [{ $lte: ['$productsCount', adsRange.lte] }] : []),
                  ],
                },
              },
            },
          ]
        : []),
      {
        $facet: {
          rows: [
            { $sort: { productsCount: -1, _id: 1 } },
            { $skip: (page - 1) * pageSize },
            { $limit: pageSize },
            {
              $project: {
                _id: 1,
                phone: 1,
                user_name: 1,
                b_user_name: 1,
                first_name: 1,
                last_name: 1,
                avatar_url: 1,
                is_active: 1,
                failed_import: 1,
                import_source: 1,
                created_at: 1,
                last_login_at: 1,
                'b.premium': 1,
                'b.contactedAt': 1,
                productsCount: 1,
              },
            },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ];

    const agg = await this.run<Record<string, unknown>>('User', pipeline);
    const facet = this.first<Record<string, unknown>>(agg);
    const rawRows = (facet.rows ?? []) as Record<string, unknown>[];
    const total = Number(((facet.total ?? []) as { n?: number }[])[0]?.n ?? 0);

    const rows: ReportUserRow[] = rawRows.map((r) => {
      const b = (r.b ?? {}) as {
        premium?: { isPremium?: boolean; packageType?: number } | null;
        contactedAt?: string | null;
      };
      return {
        id: toId(r._id),
        userName: String(r.user_name ?? ''),
        bUserName: (r.b_user_name as string) ?? null,
        name: `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim(),
        phone: String(r.phone ?? ''),
        avatarUrl: (r.avatar_url as string) ?? null,
        isActive: r.is_active !== false,
        failedImport: r.failed_import === true,
        importSource: (r.import_source as string) ?? null,
        isPremium: b.premium?.isPremium === true,
        packageTitle: b.premium?.packageType ? bkPackageTitle(Number(b.premium.packageType)) : null,
        productsCount: Number(r.productsCount ?? 0),
        createdAt: toIso(r.created_at),
        lastLoginAt: toIso(r.last_login_at),
        contactedAt: b.contactedAt ?? null,
      };
    });

    /* حالت عضو — ترتیب مطابق فهرست مرتب‌شده + اطلاعات مهر قیمت/تعداد زیردرشت */
    if (members) {
      const idx = new Map(memberPage.map((m, i) => [m.id, i]));
      rows.sort((a, b) => (idx.get(a.id) ?? 0) - (idx.get(b.id) ?? 0));
      const info = new Map(memberPage.map((m) => [m.id, m]));
      for (const row of rows) {
        const m = info.get(row.id);
        row.lastPriceUpdateAt = m?.last ?? null;
        row.priceUpdatedCount = m?.n ?? 0;
      }
      return { rows, total: memberTotal, page, pageSize, pageCount: Math.max(1, Math.ceil(memberTotal / pageSize)), segment };
    }

    return { rows, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), segment };
  }

  /** زیردرخت دسته برای سگمنت‌های users/ads — با اعتبارسنجی وجود گره */
  private async subtreeForSegment(catId: number): Promise<number[]> {
    const tree = await this.loadCatTree();
    if (!tree.byId.has(catId)) throw new NotFoundException('دسته یافت نشد');
    return this.subtreeIds(tree, catId);
  }

  /** فهرست کاربرانِ یک زیردرخت دسته + تعداد آگهی‌ایشان در همان زیردرشت — از pairs کش‌شده، بدون کوئری اضافه */
  private async catUserMembers(catId: number): Promise<MemberRow[]> {
    const sub = await this.subtreeForSegment(catId);
    const subSet = new Set(sub);
    const raw = await this.loadCatRaw();
    const counts = new Map<string, number>();
    for (const p of raw.pairs) {
      if (!subSet.has(p.c)) continue;
      const id = toId(p.u);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([id, n]) => ({ id, n, last: null }))
      .sort((a, b) => b.n - a.n);
  }

  /** کاربرانِ به‌روزشدهٔ قیمت در پنجرهٔ m ماه — مرتب از جدیدترین مهر قیمت به قدیمی‌ترین (کش ۲ دقیقه) */
  private readonly priceMembersCache = new Map<number, { at: number; members: MemberRow[] }>();

  private async priceUpdateMembers(m: number): Promise<MemberRow[]> {
    const hit = this.priceMembersCache.get(m);
    if (hit && Date.now() - hit.at < OVERVIEW_TTL_MS) return hit.members;
    const agg = await this.run<{ _id?: unknown; last?: unknown; n?: number }>('Product', [
      { $match: { price_updated_at: { $gte: { $date: monthCutoff(new Date(), m).toISOString() } } } },
      { $group: { _id: '$user_id', last: { $max: '$price_updated_at' }, n: { $sum: 1 } } },
    ]);
    /* ادغام بر اساس هگز — user_id ممکن است رشته و ObjectId ذخیره شده باشد */
    const byUser = new Map<string, MemberRow>();
    for (const r of agg) {
      if (r._id == null) continue;
      const id = toId(r._id);
      if (!id || id === 'null' || id === 'undefined') continue;
      const last = toIso(r.last);
      const n = Number(r.n ?? 0);
      const cur = byUser.get(id);
      if (!cur) byUser.set(id, { id, last, n });
      else {
        cur.n += n;
        if ((last ?? '') > (cur.last ?? '')) cur.last = last;
      }
    }
    const members = [...byUser.values()].sort((a, b) => (b.last ?? '').localeCompare(a.last ?? ''));
    this.priceMembersCache.set(m, { at: Date.now(), members });
    return members;
  }

  /* ═════════════════ دریل‌داون: آگهی‌های هر تکه ═════════════════ */

  async ads(segment: string, page = 1, pageSize = 20): Promise<ReportsPage<ReportAdRow>> {
    page = Math.max(1, Math.floor(page));
    pageSize = Math.min(100, Math.max(5, Math.floor(pageSize)));

    const now = new Date();
    const filter: Record<string, unknown> = {};
    let needOwner = false;
    let needEdits = false;
    let needPhotos = false;
    let catId: number | null = null;

    if (segment.startsWith('cat-tree-')) {
      const treeId = Number(segment.slice(9));
      if (!Number.isFinite(treeId)) throw new NotFoundException('شناسهٔ دسته نامعتبر');
      filter.sub_category_id = { $in: await this.subtreeForSegment(treeId) };
    } else if (segment.startsWith('geo-p-')) {
      const pid = Number(segment.slice(6));
      if (!Number.isFinite(pid)) throw new NotFoundException('شناسهٔ استان نامعتبر');
      filter.province_id = pid;
    } else if (segment.startsWith('geo-c-')) {
      const cid = Number(segment.slice(6));
      if (!Number.isFinite(cid)) throw new NotFoundException('شناسهٔ شهر نامعتبر');
      filter.city_id = cid;
    } else if (segment.startsWith('cat-')) {
      catId = Number(segment.slice(4));
      if (!Number.isFinite(catId)) throw new NotFoundException('شناسهٔ دسته نامعتبر');
      filter.sub_category_id = catId;
    } else {
      switch (segment) {
        case 'status-pending':
          filter.status = 'pending';
          break;
        case 'status-confirmed':
          filter.status = 'confirmed';
          break;
        case 'status-rejected':
          filter.status = 'rejected';
          break;
        case 'status-deleted':
          filter.status = 'deleted';
          break;
        case 'is-old':
          filter.is_old = true;
          break;
        case 'is-new':
          filter.is_old = false;
          break;
        case 'has-video':
          filter.has_video = true;
          break;
        case 'ladder':
          filter.is_ladder = true;
          break;
        case 'elevated':
          filter.is_elevated = true;
          break;
        case 'no-photos':
          needPhotos = true;
          break;
        case 'has-photos':
          needPhotos = true;
          break;
        case 'edited':
          needEdits = true;
          break;
        case 'price-stale-1y':
          filter.price_updated_at = { $ne: null, $lt: { $date: new Date(now.getTime() - 365 * DAY_MS).toISOString() } };
          break;
        case 'owner-logged-in':
          needOwner = true;
          break;
        case 'owner-pascal':
          needOwner = true;
          break;
        case 'owner-native':
          needOwner = true;
          break;
        default:
          throw new NotFoundException(`سگمنت ناشناخته: ${segment}`);
      }
    }

    const pre: Record<string, unknown>[] = [];
    if (needOwner) {
      pre.push({
        $lookup: {
          from: 'User',
          localField: 'user_id',
          foreignField: '_id',
          pipeline: [{ $project: { b_user_name: 1, last_login_at: 1 } }],
          as: 'o',
        },
      });
      pre.push({ $addFields: { _ob: { $arrayElemAt: ['$o.b_user_name', 0] }, _oll: { $arrayElemAt: ['$o.last_login_at', 0] } } });
      if (segment === 'owner-logged-in') pre.push({ $match: { _oll: { $ne: null } } });
      if (segment === 'owner-pascal') pre.push({ $match: { _ob: { $ne: null } } });
      if (segment === 'owner-native') pre.push({ $match: { _ob: null } });
    }
    if (needEdits) {
      pre.push({
        $lookup: {
          from: 'ProductEditHistory',
          let: { pid: '$_id' },
          pipeline: [{ $match: { $expr: { $eq: ['$product_id', '$$pid'] }, action: 'edit' } }, { $limit: 1 }],
          as: '_ed',
        },
      });
      pre.push({ $match: { $expr: { $gt: [{ $size: { $ifNull: ['$_ed', []] } }, 0] } } });
    }
    if (needPhotos) {
      pre.push({
        $lookup: {
          from: 'File',
          let: { pid: { $toString: '$_id' } },
          pipeline: [
            { $match: { related_model: 'Product', field_key: 'gallery' } },
            { $match: { $expr: { $eq: ['$related_id', '$$pid'] } } },
            { $limit: 1 },
          ],
          as: '_ph',
        },
      });
      pre.push({
        $match: {
          $expr:
            segment === 'no-photos'
              ? { $eq: [{ $size: { $ifNull: ['$_ph', []] } }, 0] }
              : { $gt: [{ $size: { $ifNull: ['$_ph', []] } }, 0] },
        },
      });
    }

    const pipeline: Record<string, unknown>[] = [
      { $match: filter },
      ...pre,
      {
        $facet: {
          rows: [
            { $sort: { created_at: -1, _id: 1 } },
            { $skip: (page - 1) * pageSize },
            { $limit: pageSize },
            {
              $lookup: {
                from: 'Category',
                let: { cid: '$sub_category_id' },
                pipeline: [{ $match: { $expr: { $eq: ['$_id', '$$cid'] } } }, { $project: { category_name: 1 } }],
                as: 'c',
              },
            },
            {
              $lookup: {
                from: 'User',
                localField: 'user_id',
                foreignField: '_id',
                pipeline: [{ $project: { user_name: 1, b_user_name: 1, last_login_at: 1 } }],
                as: 'o',
              },
            },
            {
              $lookup: {
                from: 'File',
                let: { pid: { $toString: '$_id' } },
                pipeline: [
                  { $match: { related_model: 'Product', field_key: 'gallery' } },
                  { $match: { $expr: { $eq: ['$related_id', '$$pid'] } } },
                  { $count: 'n' },
                ],
                as: '_ph',
              },
            },
            {
              $project: {
                _id: 1,
                product_name: 1,
                status: 1,
                sub_category_id: 1,
                cname: { $arrayElemAt: ['$c.category_name', 0] },
                ownerUserName: { $arrayElemAt: ['$o.user_name', 0] },
                ownerBUserName: { $arrayElemAt: ['$o.b_user_name', 0] },
                ownerLastLogin: { $arrayElemAt: ['$o.last_login_at', 0] },
                min_sale_price: 1,
                stock: 1,
                view_count: 1,
                is_old: 1,
                is_ladder: 1,
                is_elevated: 1,
                created_at: 1,
                price_updated_at: 1,
                photosCount: { $ifNull: [{ $arrayElemAt: ['$_ph.n', 0] }, 0] },
              },
            },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ];

    const agg = await this.run<Record<string, unknown>>('Product', pipeline);
    const facet = this.first<Record<string, unknown>>(agg);
    const rawRows = (facet.rows ?? []) as Record<string, unknown>[];
    const total = Number(((facet.total ?? []) as { n?: number }[])[0]?.n ?? 0);

    const rows: ReportAdRow[] = rawRows.map((r) => ({
      id: Number(r._id ?? 0),
      name: String(r.product_name ?? ''),
      status: String(r.status ?? 'pending'),
      statusLabel: STATUS_LABELS[String(r.status ?? 'pending')] ?? String(r.status ?? ''),
      categoryId: (r.sub_category_id as number) ?? null,
      categoryName: (r.cname as string) ?? null,
      ownerUserName: (r.ownerUserName as string) ?? null,
      ownerBUserName: (r.ownerBUserName as string) ?? null,
      ownerLastLoginAt: toIso(r.ownerLastLogin),
      minSalePrice: Number(r.min_sale_price ?? 0),
      stock: Number(r.stock ?? 0),
      viewCount: Number(r.view_count ?? 0),
      isOld: r.is_old === true,
      isLadder: r.is_ladder === true,
      isElevated: r.is_elevated === true,
      photosCount: Number(r.photosCount ?? 0),
      createdAt: toIso(r.created_at),
      priceUpdatedAt: toIso(r.price_updated_at),
    }));

    return { rows, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), segment };
  }

  /* ═════════════════ پراکندگی جغرافیایی (۳۰-۱۱) ═════════════════ */

  private geoProvinceCache: { at: number; data: GeoReport } | null = null;
  private readonly geoCityCache = new Map<number, { at: number; data: GeoReport }>();

  /** پراکندگی کاربران و آگهی‌ها — سطح استان (بدون آرگومان) یا شهرهای یک استان */
  async geo(provinceId?: number, force = false): Promise<GeoReport> {
    if (provinceId == null) {
      if (!force && this.geoProvinceCache && Date.now() - this.geoProvinceCache.at < OVERVIEW_TTL_MS) {
        return this.geoProvinceCache.data;
      }
      const data = await this.computeGeo();
      this.geoProvinceCache = { at: Date.now(), data };
      return data;
    }
    const hit = this.geoCityCache.get(provinceId);
    if (!force && hit && Date.now() - hit.at < OVERVIEW_TTL_MS) return hit.data;
    const data = await this.computeGeo(provinceId);
    this.geoCityCache.set(provinceId, { at: Date.now(), data });
    return data;
  }

  private async computeGeo(provinceId?: number): Promise<GeoReport> {
    /* نام‌ها از کالکشن Location — id عددی پاسکال → نام فارسی */
    const provRows = await this.run<{ buskool_id?: number; name?: string }>('Location', [
      { $match: { type: 'province' } },
      { $project: { buskool_id: 1, name: 1 } },
    ]);
    const provNames = new Map<number, string>();
    for (const r of provRows) provNames.set(Number(r.buskool_id), String(r.name ?? '؟'));

    if (provinceId == null) {
      /* ── سطح کشور: گروه‌بندی مستقیم روی User/Product ── */
      const [usersByProv, adsByProv] = await Promise.all([
        this.run<{ _id?: number | null; n?: number }>('User', [{ $group: { _id: '$province_id', n: { $sum: 1 } } }]),
        this.run<{ _id?: number | null; n?: number }>('Product', [{ $group: { _id: '$province_id', n: { $sum: 1 } } }]),
      ]);
      const usersMap = new Map<number, number>();
      const adsMap = new Map<number, number>();
      let unknownUsers = 0;
      let unknownAds = 0;
      let totalUsers = 0;
      let totalAds = 0;
      for (const r of usersByProv) {
        const n = Number(r.n ?? 0);
        totalUsers += n;
        if (r._id == null) unknownUsers += n;
        else usersMap.set(Number(r._id), n);
      }
      for (const r of adsByProv) {
        const n = Number(r.n ?? 0);
        totalAds += n;
        if (r._id == null) unknownAds += n;
        else adsMap.set(Number(r._id), n);
      }
      const rows: GeoNodeRow[] = [];
      for (const id of new Set([...usersMap.keys(), ...adsMap.keys()])) {
        const name = provNames.get(id);
        const users = usersMap.get(id) ?? 0;
        const ads = adsMap.get(id) ?? 0;
        if (!name) {
          unknownUsers += users;
          unknownAds += ads;
          continue;
        }
        rows.push({
          id,
          name,
          users,
          userPercent: totalUsers ? round2((users / totalUsers) * 100) : 0,
          ads,
          adPercent: totalAds ? round2((ads / totalAds) * 100) : 0,
        });
      }
      rows.sort((a, b) => b.users - a.users);
      return {
        level: 'province',
        province: null,
        rows,
        unknown: { users: unknownUsers, ads: unknownAds },
        totals: { users: totalUsers, ads: totalAds, scopeLabel: 'کل کشور' },
      };
    }

    /* ── سطح استان: شهرهای همان استان ── */
    const provName = provNames.get(provinceId);
    if (!provName) throw new NotFoundException('استان یافت نشد');

    const cityRows = await this.run<{ buskool_id?: number; name?: string }>('Location', [
      { $match: { type: 'city', parent_id: `province:${provinceId}` } },
      { $project: { buskool_id: 1, name: 1 } },
    ]);
    const cityNames = new Map<number, string>();
    for (const r of cityRows) cityNames.set(Number(r.buskool_id), String(r.name ?? '؟'));

    const [usersByCity, adsByCity] = await Promise.all([
      this.run<{ _id?: number | null; n?: number }>('User', [
        { $match: { province_id: provinceId } },
        { $group: { _id: '$city_id', n: { $sum: 1 } } },
      ]),
      this.run<{ _id?: number | null; n?: number }>('Product', [
        { $match: { province_id: provinceId } },
        { $group: { _id: '$city_id', n: { $sum: 1 } } },
      ]),
    ]);
    const usersMap = new Map<number, number>();
    const adsMap = new Map<number, number>();
    let unknownUsers = 0;
    let unknownAds = 0;
    let totalUsers = 0;
    let totalAds = 0;
    for (const r of usersByCity) {
      const n = Number(r.n ?? 0);
      totalUsers += n;
      if (r._id == null) unknownUsers += n;
      else usersMap.set(Number(r._id), n);
    }
    for (const r of adsByCity) {
      const n = Number(r.n ?? 0);
      totalAds += n;
      if (r._id == null) unknownAds += n;
      else adsMap.set(Number(r._id), n);
    }
    const rows: GeoNodeRow[] = [];
    for (const id of new Set([...usersMap.keys(), ...adsMap.keys()])) {
      const name = cityNames.get(id);
      const users = usersMap.get(id) ?? 0;
      const ads = adsMap.get(id) ?? 0;
      if (!name) {
        unknownUsers += users;
        unknownAds += ads;
        continue;
      }
      rows.push({
        id,
        name,
        users,
        userPercent: totalUsers ? round2((users / totalUsers) * 100) : 0,
        ads,
        adPercent: totalAds ? round2((ads / totalAds) * 100) : 0,
      });
    }
    rows.sort((a, b) => b.users - a.users);
    return {
      level: 'city',
      province: { id: provinceId, name: provName },
      rows,
      unknown: { users: unknownUsers, ads: unknownAds },
      totals: { users: totalUsers, ads: totalAds, scopeLabel: `استان ${provName}` },
    };
  }

  /* ═════════════════ پراکندگی دسته‌ای (۳۰-۱۱) ═════════════════ */

  private catTreeCache: {
    at: number;
    byId: Map<number, CatNode>;
    childrenOf: Map<number, number[]>;
    rootIds: number[];
  } | null = null;

  /** خلاصهٔ خام برای همهٔ دامنه‌های دسته‌ای — آگهی به‌ازای دستهٔ برگ + زوج یکتای (دستهٔ، کاربر) */
  private catRawCache: {
    at: number;
    adsByCat: Map<number, number>;
    pairs: { c: number; u: unknown }[];
    unknownAds: number;
  } | null = null;

  private readonly catReportCache = new Map<string, { at: number; data: CategoryReport }>();

  /** درخت دسته — کم‌تغییر، ۱۰ دقیقه کش */
  private async loadCatTree() {
    if (this.catTreeCache && Date.now() - this.catTreeCache.at < 10 * 60_000) return this.catTreeCache;
    const rows = await this.run<{ _id?: number; parent_id?: number | null; category_name?: string }>('Category', [
      { $project: { parent_id: 1, category_name: 1 } },
    ]);
    const byId = new Map<number, CatNode>();
    for (const r of rows) byId.set(Number(r._id), { id: Number(r._id), parentId: r.parent_id ?? null, name: String(r.category_name ?? '؟') });
    const childrenOf = new Map<number, number[]>();
    const rootIds: number[] = [];
    for (const node of byId.values()) {
      if (node.parentId == null || !byId.has(node.parentId)) rootIds.push(node.id);
      else {
        const arr = childrenOf.get(node.parentId) ?? [];
        arr.push(node.id);
        childrenOf.set(node.parentId, arr);
      }
    }
    this.catTreeCache = { at: Date.now(), byId, childrenOf, rootIds };
    return this.catTreeCache;
  }

  private async loadCatRaw() {
    if (this.catRawCache && Date.now() - this.catRawCache.at < OVERVIEW_TTL_MS) return this.catRawCache;
    const tree = await this.loadCatTree();
    const [adsAgg, pairsAgg] = await Promise.all([
      this.run<{ _id?: number | null; n?: number }>('Product', [{ $group: { _id: '$sub_category_id', n: { $sum: 1 } } }]),
      this.run<{ c?: number | null; u?: unknown }>('Product', [
        { $match: { sub_category_id: { $ne: null } } },
        { $group: { _id: { c: '$sub_category_id', u: '$user_id' } } },
        { $project: { c: '$_id.c', u: '$_id.u' } },
      ]),
    ]);
    const adsByCat = new Map<number, number>();
    let unknownAds = 0;
    for (const r of adsAgg) {
      const n = Number(r.n ?? 0);
      if (r._id == null || !tree.byId.has(Number(r._id))) unknownAds += n;
      else adsByCat.set(Number(r._id), n);
    }
    /* نرمال‌سازی user_id به هگز — برخی محصولات user_id را رشته و برخی ObjectId
       ذخیره کرده‌اند؛ بدون نرمال یک کاربر دوبار شمرده می‌شد. همین‌جا
       (دسته، کاربر) یکتا هم می‌شود. */
    const seen = new Set<string>();
    const pairs: { c: number; u: string }[] = [];
    for (const r of pairsAgg) {
      const c = Number(r.c);
      const u = toId(r.u);
      if (!tree.byId.has(c) || !u || u === 'null' || u === 'undefined') continue;
      const key = `${c}|${u}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ c, u });
    }
    this.catRawCache = { at: Date.now(), adsByCat, pairs, unknownAds };
    return this.catRawCache;
  }

  /** کل زیردرخت یک گره (خودش + همهٔ نوادگان) — برای فیلتر $in و جمع‌های دسته‌ای */
  private subtreeIds(tree: { childrenOf: Map<number, number[]> }, rootId: number): number[] {
    const out: number[] = [];
    const stack = [rootId];
    while (stack.length) {
      const id = stack.pop() as number;
      out.push(id);
      for (const c of tree.childrenOf.get(id) ?? []) stack.push(c);
    }
    return out;
  }

  /** پراکندگی کاربران (فروشندهٔ یکتا) و آگهی‌ها روی گروه‌های اصلی — با دریل به زیرگروه‌ها */
  async categories(categoryId?: number): Promise<CategoryReport> {
    const tree = await this.loadCatTree();
    const raw = await this.loadCatRaw();
    if (categoryId != null && !tree.byId.has(categoryId)) throw new NotFoundException('دسته یافت نشد');

    const cacheKey = categoryId == null ? 'root' : String(categoryId);
    const hit = this.catReportCache.get(cacheKey);
    if (hit && Date.now() - hit.at < OVERVIEW_TTL_MS) return hit.data;

    /* دامنهٔ والد: سطح ریشه = کل درخت شناخته‌شده؛ سطح گره = زیردرخت همان گره */
    const scopeIds = categoryId == null ? [...tree.byId.keys()] : this.subtreeIds(tree, categoryId);
    const scopeSet = new Set(scopeIds);
    const scopeAds = scopeIds.reduce((a, id) => a + (raw.adsByCat.get(id) ?? 0), 0);
    const scopeUsers = new Set(raw.pairs.filter((p) => scopeSet.has(p.c)).map((p) => p.u)).size;

    const childIds = categoryId == null ? tree.rootIds : tree.childrenOf.get(categoryId) ?? [];
    const rows: CategoryNodeRow[] = childIds
      .map((cid) => {
        const sub = this.subtreeIds(tree, cid);
        const subSet = new Set(sub);
        const ads = sub.reduce((a, id) => a + (raw.adsByCat.get(id) ?? 0), 0);
        const users = new Set(raw.pairs.filter((p) => subSet.has(p.c)).map((p) => p.u)).size;
        return {
          id: cid,
          name: tree.byId.get(cid)?.name ?? '؟',
          ads,
          adPercent: scopeAds ? round2((ads / scopeAds) * 100) : 0,
          users,
          userPercent: scopeUsers ? round2((users / scopeUsers) * 100) : 0,
          childrenCount: tree.childrenOf.get(cid)?.length ?? 0,
        };
      })
      .filter((r) => r.ads > 0 || r.users > 0);

    /* مسیر از ریشه تا گرهٔ دریل‌شده */
    const path: { id: number; name: string }[] = [];
    let cur = categoryId == null ? null : (tree.byId.get(categoryId) ?? null);
    while (cur) {
      path.unshift({ id: cur.id, name: cur.name });
      cur = cur.parentId != null ? (tree.byId.get(cur.parentId) ?? null) : null;
    }

    const data: CategoryReport = {
      level: categoryId == null ? 'root' : 'node',
      node: categoryId == null ? null : { id: categoryId, name: tree.byId.get(categoryId)?.name ?? '؟' },
      path,
      rows,
      unknown: raw.unknownAds,
      totals: { ads: scopeAds, users: scopeUsers },
    };
    this.catReportCache.set(cacheKey, { at: Date.now(), data });
    return data;
  }

  /* ═════════════════ آپدیت قیمت‌ها (۳۰-۱۱) ═════════════════ */

  private priceUpdatesCache: { at: number; data: PriceUpdatesReport } | null = null;

  /** پنجره‌های تجمعی ۱..۱۲ ماه اخیر — چند آگهی قیمتش به‌روزشده و چند درصد از کل */
  async priceUpdates(force = false): Promise<PriceUpdatesReport> {
    if (!force && this.priceUpdatesCache && Date.now() - this.priceUpdatesCache.at < OVERVIEW_TTL_MS) {
      return this.priceUpdatesCache.data;
    }
    const now = new Date();
    const facet: Record<string, unknown> = { total: [{ $count: 'n' }] };
    for (let m = 1; m <= 12; m++) {
      facet[`w${m}`] = [
        { $match: { price_updated_at: { $gte: { $date: monthCutoff(now, m).toISOString() } } } },
        { $count: 'n' },
      ];
    }
    const agg = await this.run<Record<string, unknown>>('Product', [{ $facet: facet }]);
    const f = this.first<Record<string, unknown>>(agg);
    const total = facetCount(f, 'total');
    const buckets: { months: number; count: number; percent: number }[] = [];
    for (let m = 1; m <= 12; m++) {
      const count = facetCount(f, `w${m}`);
      buckets.push({ months: m, count, percent: total ? round2((count / total) * 100) : 0 });
    }
    const data: PriceUpdatesReport = { generatedAt: now.toISOString(), totalProducts: total, buckets };
    this.priceUpdatesCache = { at: Date.now(), data };
    return data;
  }

  /* ═════════════════ ابزارها ═════════════════ */

  /**
   * اجرای aggregation خام — خروجی $runCommandRaw شبیه {cursor:{firstBatch:[…]}}
   * است؛ اینجا مستقیم firstBatch برگردانده می‌شود:
   *  · برای $facet → آرایهٔ تک‌عضوی [facetObject]
   *  · برای aggregation ساده → آرایهٔ ردیف‌ها
   */
  private async run<T>(collection: string, pipeline: Record<string, unknown>[]): Promise<T[]> {
    const res = (await this.prisma.$runCommandRaw({
      aggregate: collection,
      pipeline: pipeline as unknown as Prisma.InputJsonObject[],
      // batchSize بزرگ — پیش‌فرض firstBatch فقط ~۱۰۱ سند اول است و درخت/زوج‌های
      // دسته‌ای (۷۰۰ دسته / ~۶۲هزار زوج) ناقص می‌شد
      cursor: { batchSize: 200_000 },
    })) as unknown as { cursor?: { firstBatch?: T[] } };
    return res?.cursor?.firstBatch ?? [];
  }

  /** شیء facet اول از aggregationهای $facet-دار */
  private first<T>(rows: T[]): T {
    return (rows[0] ?? {}) as T;
  }
}

/* ─── تایپ‌های داخلی خروجی aggregation ─── */
interface UserFacet {
  total?: { n?: number }[];
  pascal?: { n?: number }[];
  native?: { n?: number }[];
  stub?: { n?: number }[];
  daymat?: { n?: number }[];
  premiumPascal?: { n?: number }[];
  premiumPackages?: { _id?: number; n?: number }[];
  neverLoggedIn?: { n?: number }[];
  contacted?: { n?: number }[];
  cameAfterContact?: { n?: number }[];
  failed?: { n?: number }[];
  needsMigration?: { n?: number }[];
  needsIdentityFix?: { n?: number }[];
  perMonth?: { _id?: string; n?: number }[];
}
interface AdsPerOwnerFacet {
  owners?: { n?: number }[];
  buckets?: { _id: unknown; count?: number }[];
}
interface ProductFacet {
  total?: { n?: number }[];
  byStatus?: { _id?: string | null; n?: number }[];
  isOld?: { n?: number }[];
  hasVideo?: { n?: number }[];
  isLadder?: { n?: number }[];
  isElevated?: { n?: number }[];
  stale?: Record<string, number | null>[];
  perMonth?: { _id?: string; n?: number }[];
}
interface OwnerFacet {
  pascal?: { n?: number }[];
  native?: { n?: number }[];
  ownerLoggedIn?: { n?: number }[];
}
interface PhotosFacet {
  photos?: { n?: number }[];
  productsWithPhotos?: { n?: number }[];
}
interface TopCatRow {
  _id?: number;
  n?: number;
  cname?: string | null;
}

/* ─── کمکی‌ها ─── */

/** قطع ماهانهٔ دقیق تقویمی — «n ماه اخیر» (بدون تقریب ۳۰ روزه) */
function monthCutoff(now: Date, months: number): Date {
  const d = new Date(now.getTime());
  d.setMonth(d.getMonth() - months);
  return d;
}

/** گرهٔ درخت دسته — فقط برای محاسبات دسته‌ای در حافظه */
interface CatNode {
  id: number;
  parentId: number | null;
  name: string;
}

function bucketIndexForId(id: unknown): number {
  // boundaries: [1, 2, 3, 6, 11, 21, 51, 101, 1e9] → ایندکس سطل
  const n = Number(id);
  if (!Number.isFinite(n)) return -1;
  if (n === 1) return 0;
  if (n === 2) return 1;
  if (n < 6) return 2; // 3-5
  if (n < 11) return 3; // 6-10
  if (n < 21) return 4; // 11-20
  if (n < 51) return 5; // 21-50
  if (n < 101) return 6; // 51-100
  return 7; // 101+
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function mergeTimelines(
  users: { _id?: string; n?: number }[],
  products: { _id?: string; n?: number }[],
): { month: string; products: number; users: number }[] {
  const months = new Map<string, { products: number; users: number }>();
  for (const r of products) {
    if (r._id) months.set(r._id, { products: Number(r.n ?? 0), users: 0 });
  }
  for (const r of users) {
    if (!r._id) continue;
    const cur = months.get(r._id) ?? { products: 0, users: 0 };
    cur.users = Number(r.n ?? 0);
    months.set(r._id, cur);
  }
  return [...months.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([month, v]) => ({ month, ...v }));
}
