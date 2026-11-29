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

    return { rows, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), segment };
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

    if (segment.startsWith('cat-')) {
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
      cursor: {},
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
