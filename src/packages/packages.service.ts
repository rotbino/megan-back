import { Injectable, Logger } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Prisma } from '@prisma/client';
import type { Plan } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { CacheService } from '../common/cache/cache.module';
import { AppError } from '../common/errors/app-error';
import { UploadsService } from '../uploads/uploads.service';
import { wallet as walletEnv } from '../common/config/env';
import type { AuthUser } from '../common/guards';
import type { GetPackageOrdersDto } from './dto';
import {
  PAID_PLAN_DEFS,
  FREE_PLAN_DEF,
  PLAN_MONTH_MS,
  fallbackMonthsFor,
  ladderQuotaWindow,
  paidPlanFeatureRows,
  planDefByKey,
  planDefByType,
  planTitleFor,
} from './plan-defs';

/**
 * ─── بسته‌های اشتراک آیمچ (عضویت فروشنده ویژه) ───────────────────────────────
 *
 * مدل درآمدی (بازطراحی مالک ۲۸-۱۲ — ساختار در کد قفل شد):
 *  • ساختار و «تعداد» بسته‌ها فقط از src/packages/plan-defs.ts می‌آید:
 *    رایگان (پیش‌فرض همه) + برنزی ۲ماهه + نقره‌ای ۶ماهه + طلایی ۱۲ماهه.
 *  • جدول Plan فقط «اعدادِ قابل ویرایش ادمین» را نگه می‌دارد: قیمت پایه،
 *    سهمیهٔ نردبان رایگان هر ماه و سقف روزانهٔ دسترسی به خریداران.
 *  • ادمین دیگر بسته نمی‌سازد/حذف نمی‌کند و متن امکانات را تایپ نمی‌کند.
 *
 * قواعد پذیرفته‌شدهٔ مالک در این طراحی:
 *  • ثبت آگهی و درخواست خرید برای «همه» نامحدود است (ظرفیت حذف شد).
 *  • آمار بازدید/تماس آگهی برای همه باز است (حتی بستهٔ رایگان).
 *  • سهمیهٔ نردبان رایگان: برنزی ۱ / نقره‌ای ۲ / طلایی ۳ آگهی در هر ماه
 *    اشتراک — پس از اتمام، کاربر به شارژ کیف پول راهنمایی می‌شود.
 *  • دسترسی به خریداران (شمارهٔ درخواست‌های خرید) فقط برای بسته‌های پولی؛
 *    سقف روزانهٔ آشکارسازی شماره از همان اعداد پلن می‌آید.
 *
 * کمپین فروش (خواسته مالک ۳۱-۱۰ + ۹-۱۱) — بدون تغییر:
 *  • زمانی — درصد ثابت تا تاریخ پایان (مثلاً جشنواره ۵۰٪ آغاز فعالیت).
 *  • تعدادی — پله‌ای بر اساس شمار خریداران؛ تخفیف جاری از purchaseCount
 *    محاسبه می‌شود و ادمین می‌تواند manualDiscountPercent را دستی ست کند.
 *  • کاربران جدید (۹-۱۱) — بیننده‌محور: هر کاربر تا N روز پس از ثبت‌نام
 *    (createdAt + newUserDays) و تا M خرید بسته، درصد تخفیف دارد؛ پایان
 *    پنجره یا پر شدن سهمیه = حذف تخفیف همان کاربر. مهلت شخصی به‌صورت
 *    شمارشگر معکوس در صفحه قیمت‌ها نمایش داده می‌شود.
 *  • عنوان/شعار کمپین بالای بسته‌ها در صفحه قیمت‌ها نمایش داده می‌شود؛
 *    قیمت نهایی = قیمت پایه × (۱ − درصد تخفیف جاری).
 *
 * پرداخت: کارت‌به‌کارت + فیش (عین B9) → تأیید ادمین در /admin/packages/* →
 * activePakageType کاربر روی پلن تنظیم و packageExpiresAt تمدید می‌شود
 * (خرید در حین بسته فعال = رزرو — امتداد از انقضای فعلی؛ مالکان فعلی از
 * جشنواره‌ها محروم نمی‌شوند).
 */

/** ماه تجاری ۳۰ روزه — از plan-defs (هم‌راستا با نردبان و انقضای بسته‌ها) */
const MONTH_MS = PLAN_MONTH_MS;

/** حداکثر تراکنش‌های برگشتی در تاریخچه */
const ORDERS_LIMIT = 100;

const OID_RE = /^[0-9a-fA-F]{24}$/;

/** پله کمپین تعدادی — to=null یعنی تا پایان کمپین */
export interface CampaignTier {
  from: number;
  to: number | null;
  percent: number;
}

/** شمار مؤثر خریداران — بیشینهٔ خرید واقعی و عدد دستی/نمایشی ادمین
 *  (خواسته مالک ۳۱-۱۰: «بتونم الکی ست کنم چند نفر خریدن»). */
export function effectivePurchaseCount(
  real: number,
  manual: number | null | undefined,
): number {
  return Math.max(real, manual ?? 0);
}

/** گیرهٔ درصد در بازهٔ ۰ تا ۱۰۰ */
function clampPercent(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

/** شکل امن خوانده‌شده tiers از Json */
export function readTiers(raw: unknown): CampaignTier[] {
  if (!Array.isArray(raw)) return [];
  const tiers: CampaignTier[] = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue;
    const o = t as Record<string, unknown>;
    const from = Number(o.from);
    const percent = Number(o.percent);
    const to = o.to == null ? null : Number(o.to);
    if (!Number.isFinite(from) || !Number.isFinite(percent)) continue;
    if (to != null && !Number.isFinite(to)) continue;
    if (from < 1 || percent < 0 || percent > 100) continue;
    if (to != null && to < from) continue;
    tiers.push({ from, to, percent: Math.round(percent) });
  }
  return tiers.sort((a, b) => a.from - b.from);
}

/**
 * بسته مؤثر — انقضای گذشته/نبودِ بسته = رایگان (۰).
 * تابع خالص و بدون وابستگی تا products/buy-requests هم بدون حلقه ماژول
 * بتوانند گیت‌های ظرفیت/خریداران را دقیقاً مثل پنل محاسبه کنند.
 */
export function effectivePakageType(
  activePakageType: number,
  packageExpiresAt: Date | null | undefined,
): number {
  if (!activePakageType || activePakageType <= 0) return 0;
  if (!packageExpiresAt) return 0;
  return packageExpiresAt.getTime() > Date.now() ? activePakageType : 0;
}

/** ردیف بسته برای خروجی عمومی — قیمت پایه + تخفیف جاری + قیمت نهایی.
 *  ساختار (عنوان/مدت/سطح/ردیف‌ها) از کد؛ اعداد (قیمت) از DB. */
export interface PublicPlan {
  key: string;
  title: string;
  months: number;
  /** قیمت پایه (خط‌خورده در UI اگر تخفیف فعال باشد) */
  amount: number;
  /** درصد تخفیف جاری کمپین — ۰ = بدون کمپین */
  discountPercent: number;
  /** قیمت نهایی قابل پرداخت = amount × (۱ − discountPercent) */
  finalAmount: number;
  pakageType: number;
  bestSeller: boolean;
  features: string[];
  /** سهمیهٔ نردبان رایگان در هر ماه اشتراک (آگهی/ماه) — نمایش پنل */
  ladderQuota: number;
  /** سقف روزانهٔ آشکارسازی شماره (کاربر متمایز/روز) */
  dailyContactLimit: number;
}

/** کمپین فعال + تخفیف جاری — شکل خروجی عمومی */
export interface ActiveCampaignInfo {
  id: string;
  title: string;
  description: string | null;
  type: 'time' | 'quantity' | 'new_user';
  /** درصد جاری — در تعدادی از پله/override دستی، در زمانی همان discountPercent؛
   *  در کاربران جدید: درصد مؤثر «همین بیننده» (مهمان = درصد تبلیغ‌شده، کاربر
   *  واجد شرایط = درصد کمپین، کاربر نا‌موجود/تمام‌شده = ۰) */
  discountPercent: number;
  endsAt: Date | null;
  /** شمار مؤثر خریداران (بیشینهٔ واقعی/دستی) — عددی که به کاربر نمایش داده می‌شود */
  purchaseCount: number;
  /** پله جاری (فقط تعدادی) + ظرفیت باقی‌مانده برای گزارش «فقط N نفر جا داره» */
  currentTier: {
    from: number;
    to: number | null;
    percent: number;
    boughtInTier: number;
    /** جاهای باقی‌مانده همین پله — null = بی‌پایان (تا پایان کمپین) */
    spotsLeft: number | null;
  } | null;
  tiers: CampaignTier[];
  /** درصد عمومی پس از اتمام پله‌های محدود — تا پایان کمپین (خواسته مالک ۳۱-۱۰) */
  finalPercent: number | null;
  /** نوع کاربران جدید — طول پنجره پس از ثبت‌نام (روز)؛ بقیه انواع = null */
  newUserDays: number | null;
  /** نوع کاربران جدید — سقف خرید بسته با تخفیف برای هر کاربر */
  newUserMaxPurchases: number | null;
  /** مهلت شخصی همین کاربر (createdAt + newUserDays) — مبنا شمارشگر معکوس؛
   *  مهمان یا نوع غیر کاربران‌جدید = null (خواسته مالک ۹-۱۱) */
  userDeadline: Date | null;
  /** خریدهای باقی‌مانده همین کاربر با تخفیف — مهمان/نوع دیگر = null */
  userPurchasesLeft: number | null;
  /** آیا همین بیننده الان مشمول تخفیف است؟ (مهمان = false) */
  userEligible: boolean;
}

/** وضعیت کاربر برای کمپین کاربران جدید — محاسبهٔ مشترک getPlans/createPackageOrder */
export interface NewUserContext {
  /** مهلت شخصی = createdAt کاربر + newUserDays روز */
  deadline: Date;
  /** پنجره باز است؟ (الان < مهلت) */
  windowOpen: boolean;
  /** خریدهای ثبت‌شده همین کاربر در همین کمپین (ردشده‌ها برنمی‌گردند) */
  used: number;
  /** سقف خرید با تخفیف */
  maxPurchases: number;
  /** خرید باقی‌مانده با تخفیف */
  purchasesLeft: number;
  /** واجد شرایط = پنجره باز + خرید باقی‌مانده */
  eligible: boolean;
}

/** پنجرهٔ شخصی کمپین کاربران جدید — خالص و تست‌پذیر (خواسته مالک ۹-۱۱) */
export function resolveNewUserWindow(
  campaign: { newUserDays: number | null; newUserMaxPurchases: number | null },
  userCreatedAt: Date,
  purchasesUsed: number,
  now = new Date(),
): NewUserContext {
  const days = Math.max(1, campaign.newUserDays ?? 7);
  const maxPurchases = Math.max(1, campaign.newUserMaxPurchases ?? 1);
  const deadline = new Date(userCreatedAt.getTime() + days * 86_400_000);
  const windowOpen = deadline.getTime() > now.getTime();
  const used = Math.max(0, purchasesUsed);
  const purchasesLeft = Math.max(0, maxPurchases - used);
  return {
    deadline,
    windowOpen,
    used,
    maxPurchases,
    purchasesLeft,
    eligible: windowOpen && purchasesLeft > 0,
  };
}

/** ورودی اعمال بستهٔ خریداری‌شده با پرداخت آنلاین (زیبال) — snapshot لحظه درخواست */
export interface ApplyPaidPackageInput {
  userId: string;
  /** پلن از DB (یا ساخت SEED برای پلن حذف‌شده بین درخواست و پرداخت) */
  plan: Pick<Plan, 'id' | 'key' | 'title' | 'months' | 'pakageType'>;
  amount: number;
  baseAmount: number;
  discountPercent: number;
  campaignId: string | null;
  campaignTitle: string | null;
  trackId: string;
  paidAt: Date;
  /** سند OnlinePayment همزمان در همان تراکنش علامت می‌خورد (گارد یک‌بارمصرف) */
  zibal: {
    paymentId: string;
    zibalStatus: number | null;
    result: number;
    refNumber: string | null;
    cardNumber: string | null;
  };
}

@Injectable()
export class PackagesService {
  private readonly logger = new Logger(PackagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly cache: CacheService,
  ) {}

  // ─── بسته‌ها (جدول Plan — فقط اعدادِ ادمین) ─────────────────────────────

  /** هم‌گام‌سازی ردیف‌های بسته با ساختار ثابت کد (۲۸-۱۲): برای هر تعریف،
 *  ردیف DB موجود نیست → با اعداد پیش‌فرض ساخته می‌شود؛ موجود ولی بدون
 *  اعداد تازه (null) → فقط همان فیلدهای null پر می‌شوند (مقدارهای
 *  ویرایش‌شدهٔ ادمین هرگز بازنویسی نمی‌شوند). ردیف‌های قدیمیِ خارج از
 *  تعریف (ساخته‌شدهٔ قبل از قفل‌شدن ساختار) دست نمی‌خورند و فقط در
 *  تاریخچهٔ سفارش‌های قبلی معنادارند — فروش/نمایش دیگر صدا زده نمی‌شوند. */
  private async syncPlanRows(): Promise<void> {
    for (const def of PAID_PLAN_DEFS) {
      const existing = await this.prisma.plan.findUnique({ where: { key: def.key } });
      if (!existing) {
        await this.prisma.plan
          .create({
            data: {
              key: def.key,
              title: def.title,
              months: def.months,
              pakageType: def.pakageType,
              amount: def.defaultAmount,
              bestSeller: def.bestSeller,
              features: [],
              isActive: true,
              sortOrder: def.sortOrder,
              ladderQuota: def.defaultLadderQuota,
              dailyContactLimit: def.defaultDailyContactLimit,
            },
          })
          .catch(async (err) => {
            // دو بوتِ موازی هر دو ردیف ساختند (PK key) — ردیف حریف کافی است
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return;
            throw err;
          });
        continue;
      }
      const patch: { ladderQuota?: number; dailyContactLimit?: number } = {};
      if (existing.ladderQuota == null) patch.ladderQuota = def.defaultLadderQuota;
      if (existing.dailyContactLimit == null) patch.dailyContactLimit = def.defaultDailyContactLimit;
      if (Object.keys(patch).length > 0) {
        await this.prisma.plan.update({ where: { id: existing.id }, data: patch });
      }
    }
  }

  /** ردیف‌های DB برای بسته‌های تعریف‌شده در کد — به‌ترتیب سطح؛ ردیفِ غایب سینک
   *  می‌شود (public: ادمین از همین یک منبع، ساختار+اعداد را می‌بیند). */
  async defPlanRows() {
    await this.syncPlanRows();
    const rows = await this.prisma.plan.findMany({
      where: { key: { in: PAID_PLAN_DEFS.map((d) => d.key) } },
    });
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return PAID_PLAN_DEFS.map((def) => {
      const row = byKey.get(def.key);
      // سینک تضمین می‌کند ردیف هست — این فالبک فقط برای کامل‌بودن تیپ است
      return {
        def,
        row: row ?? {
          id: '',
          key: def.key,
          title: def.title,
          months: def.months,
          amount: def.defaultAmount,
          pakageType: def.pakageType,
          bestSeller: def.bestSeller,
          features: null,
          isActive: true,
          sortOrder: def.sortOrder,
          soldCount: 0,
          ladderQuota: def.defaultLadderQuota,
          dailyContactLimit: def.defaultDailyContactLimit,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };
    });
  }

  /** یافتن بسته با key — فعال یا غیرفعال (برای تاریخچه سفارش‌ها) */
  async findPlanByKey(key: string) {
    return this.prisma.plan.findUnique({ where: { key } });
  }

  /** اعدادِ زندهٔ یک ردیف Plan (fallback پیش‌فرض کد) — سهمیهٔ نردبان + سقف تماس */
  static planNumbers(row: {
    key: string;
    ladderQuota: number | null;
    dailyContactLimit: number | null;
  }): { ladderQuota: number; dailyContactLimit: number } {
    const def = planDefByKey(row.key);
    return {
      ladderQuota: row.ladderQuota ?? def?.defaultLadderQuota ?? 0,
      dailyContactLimit: row.dailyContactLimit ?? def?.defaultDailyContactLimit ?? 0,
    };
  }
  // ─── کمپین‌ها ─────────────────────────────────────────────────────────────

  /** کمپین فعالِ جاری — جدیدترین کمپینِ فعال که شروع شده و منقضی نشده */
  async activeCampaign() {
    const now = new Date();
    return this.prisma.salesCampaign.findFirst({
      where: {
        isActive: true,
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** پله جاری کمپین تعدادی بر اساس شمار خرید — خرید بعدی = count+1 */
  static tierFor(tiers: CampaignTier[], nextBuyerIndex: number): CampaignTier | null {
    for (const t of tiers) {
      if (nextBuyerIndex >= t.from && (t.to == null || nextBuyerIndex <= t.to)) return t;
    }
    return null;
  }

  /**
   * گزارش پله جاری برای شمار مؤثر خریداران — شامل جاهای باقی‌مانده
   * (خواسته مالک ۳۱-۱۰: «بنویسه ۹ نفر خریدن و تخفیف ۷۰٪ فقط یک نفر جا داره»).
   * بعد از اتمام پله‌های محدود، اگر finalPercent تعریف شده باشد پلهٔ عمومی
   * «تا پایان کمپین» سنتز می‌شود.
   */
  static tierReport(
    tiers: CampaignTier[],
    finalPercent: number | null,
    count: number,
  ): ActiveCampaignInfo['currentTier'] {
    if (tiers.length === 0) return null;
    let tier = PackagesService.tierFor(tiers, count + 1);
    if (!tier && finalPercent != null) {
      const lastTo = tiers[tiers.length - 1].to ?? 0;
      tier = { from: lastTo + 1, to: null, percent: clampPercent(finalPercent) };
    }
    if (!tier) return null;
    const boughtInTier = Math.max(0, count - (tier.from - 1));
    const spotsLeft = tier.to == null ? null : Math.max(0, tier.to - count);
    return { ...tier, boughtInTier, spotsLeft };
  }

  /** درصد تخفیف جاری کمپین — override دستی مقدم بر محاسبه پله‌ای.
   *  شمار خریداران مؤثر = بیشینهٔ واقعی/دستی است تا فوریت دستی ادمین هم
   *  روی تعیین پله خرید بعدی اثر بگذارد. */
  currentPercent(
    campaign: {
      type: string;
      discountPercent: number;
      manualDiscountPercent: number | null;
      finalPercent?: number | null;
      manualPurchaseCount?: number | null;
      tiers: Prisma.JsonValue | null;
    },
    purchaseCount: number,
  ): number {
    if (campaign.manualDiscountPercent != null) {
      return clampPercent(campaign.manualDiscountPercent);
    }
    if (campaign.type === 'quantity') {
      const count = effectivePurchaseCount(purchaseCount, campaign.manualPurchaseCount);
      const tier = PackagesService.tierFor(readTiers(campaign.tiers), count + 1);
      if (tier) return tier.percent;
      // بعد از اتمام تعداد همهٔ پله‌های محدود → درصد عمومی تا پایان کمپین
      // (خواسته مالک ۳۱-۱۰)؛ اگر تعریف نشده باشد تخفیف پله‌ای تمام می‌شود.
      return campaign.finalPercent != null ? clampPercent(campaign.finalPercent) : 0;
    }
    return clampPercent(campaign.discountPercent);
  }

  /** شکل عمومی کمپین فعال — برای getPlans و getMyPackage.
   *  کمپین کاربران جدید «بیننده‌محور» است: درصد و مهلت برای هر کاربر جدا
   *  محاسبه می‌شود (خواسته مالک ۹-۱۱) — userCtx از resolveNewUserContext. */
  private campaignInfo(
    c: {
      id: string;
      title: string;
      description: string | null;
      type: string;
      discountPercent: number;
      manualDiscountPercent: number | null;
      finalPercent: number | null;
      manualPurchaseCount: number | null;
      endsAt: Date | null;
      tiers: Prisma.JsonValue | null;
      purchaseCount: number;
      newUserDays: number | null;
      newUserMaxPurchases: number | null;
    } | null,
    userCtx: NewUserContext | null = null,
  ): ActiveCampaignInfo | null {
    if (!c) return null;
    const tiers = readTiers(c.tiers);
    const count = effectivePurchaseCount(c.purchaseCount, c.manualPurchaseCount);
    const isNewUser = c.type === 'new_user';

    // درصد جاری:
    //  • کاربران جدید → درصد تبلیغ‌شده برای مهمان/واجد شرایط، صفر برای ناموجود
    //  • بقیه انواع → محاسبهٔ عمومی قبلی
    const percent = isNewUser
      ? userCtx
        ? userCtx.eligible
          ? this.currentPercent(c, count)
          : 0
        : this.currentPercent(c, count)
      : this.currentPercent(c, count);
    const currentTier =
      c.type === 'quantity' ? PackagesService.tierReport(tiers, c.finalPercent, count) : null;
    return {
      id: c.id,
      title: c.title,
      description: c.description,
      type: isNewUser ? 'new_user' : c.type === 'quantity' ? 'quantity' : 'time',
      discountPercent: percent,
      endsAt: c.endsAt,
      purchaseCount: count,
      currentTier,
      tiers,
      finalPercent: c.finalPercent ?? null,
      newUserDays: isNewUser ? (c.newUserDays ?? 7) : null,
      newUserMaxPurchases: isNewUser ? (c.newUserMaxPurchases ?? 1) : null,
      userDeadline: isNewUser && userCtx ? userCtx.deadline : null,
      userPurchasesLeft: isNewUser && userCtx ? userCtx.purchasesLeft : null,
      userEligible: Boolean(isNewUser && userCtx?.eligible),
    };
  }

  /** پنجرهٔ شخصی کمپین کاربران جدید برای یک کاربر مشخص — null = مهمان/کاربر
   *  ناموجود/کمپین از نوع دیگر. خریدهای ردشده سهمیه را پس نمی‌دهند (ادمین
   *  ملاک فیش واریز شده است، نه تأیید نهایی). */
  async resolveNewUserContext(
    campaign: { id: string; type: string; newUserDays: number | null; newUserMaxPurchases: number | null } | null,
    userId: string | null | undefined,
  ): Promise<NewUserContext | null> {
    if (!campaign || campaign.type !== 'new_user' || !userId) return null;
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { createdAt: true },
    });
    if (!me) return null;
    const used = await this.prisma.packageOrder.count({
      where: { userId, campaignId: campaign.id, status: { not: 'rejected' } },
    });
    return resolveNewUserWindow(campaign, me.createdAt, used);
  }

  // ─── عمومی ────────────────────────────────────────────────────────────────

  /** POST /packages/getPlans — عمومی: بسته‌ها (با تخفیف جاری) + کمپین + کارت واریز.
   *  توکن «اختیاری» است: با ورود کاربر، کمپین کاربران جدید بیننده‌محور می‌شود
   *  (درصد مؤثر + مهلت شخصی برای شمارشگر معکوس — خواسته مالک ۹-۱۱).
   *  ساختار بسته‌ها از کد؛ قیمت/سهمیه‌ها از اعداد DB (ادمین‌پذیر). */
  async getPlans(user?: { id: string } | null) {
    const [pairs, campaign] = await Promise.all([this.defPlanRows(), this.activeCampaign()]);
    const userCtx = await this.resolveNewUserContext(campaign, user?.id);
    const info = this.campaignInfo(campaign, userCtx);
    const percent = info?.discountPercent ?? 0;

    const publicPlans: PublicPlan[] = pairs.map(({ def, row }) => {
      const nums = PackagesService.planNumbers(row);
      return {
        key: def.key,
        title: def.title,
        months: def.months,
        amount: row.amount,
        discountPercent: percent,
        finalAmount: Math.round((row.amount * (100 - percent)) / 100),
        pakageType: def.pakageType,
        bestSeller: def.bestSeller,
        features: paidPlanFeatureRows(nums),
        ladderQuota: nums.ladderQuota,
        dailyContactLimit: nums.dailyContactLimit,
      };
    });

    return {
      plans: publicPlans,
      campaign: info,
      cardNumber: walletEnv.CARD_NUMBER,
      cardOwner: walletEnv.CARD_OWNER,
      free: {
        /** ثبت آگهی برای همه نامحدود است (خواسته مالک ۲۸-۱۲) */
        productCapacity: -1,
        canSeeBuyers: false,
        unlimitedBuyRequests: true,
        dailyCallLimit: FREE_PLAN_DEF.dailyContactLimit,
      },
    };
  }

  /** بسته فعال + امکانات مؤثر کاربر — تک منبع گیت‌های سمت کلاینت */
  private async myPackage(userId: string) {
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        activePakageType: true,
        packageExpiresAt: true,
        packageStartedAt: true,
      },
    });
    if (!me) throw AppError.notFound('حساب کاربری یافت نشد.');

    const active = effectivePakageType(me.activePakageType, me.packageExpiresAt);
    const pendingCount = await this.prisma.packageOrder.count({
      where: { userId, status: 'pending' },
    });
    return { me, active, pendingCount };
  }

  /** POST /packages/getMyPackage — وضعیت بسته من (پنل + گیت صفحات + نمودار دایره‌ای).
   *  از ۲۸-۱۲: ثبت آگهی نامحدود؛ سهمیهٔ تماس و سهمیهٔ نردبانِ ماه جاری از
   *  اعداد زندهٔ پلن می‌آیند تا فرانت هر جا لازم شد کاربر را درست راهنمایی کند. */
  async getMyPackage(userId: string) {
    const { me, active, pendingCount } = await this.myPackage(userId);
    const expiresAt =
      me.packageExpiresAt && me.packageExpiresAt > new Date() ? me.packageExpiresAt : null;

    // دوره جاری برای نمودار دایره‌ای «آیمچ من»: کل = انقضا − شروع.
    // startedAt قدیمی‌ها null است → از سطح بسته برش می‌زنیم (۲/۶/۱۲ ماه).
    let startedAt = me.packageStartedAt;
    let totalDays: number | null = null;
    if (expiresAt) {
      const fallbackMonths = fallbackMonthsFor(me.activePakageType);
      if (!startedAt || startedAt >= expiresAt) {
        startedAt = new Date(expiresAt.getTime() - fallbackMonths * MONTH_MS);
      }
      totalDays = Math.max(
        1,
        Math.round((expiresAt.getTime() - startedAt.getTime()) / 86_400_000),
      );
    }
    const daysLeft = expiresAt
      ? Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 86_400_000))
      : null;

    // اعداد زندهٔ پلن جاری — سهمیهٔ تماس + سهمیهٔ نردبان ماه جاری
    let dailyContactLimit: number = FREE_PLAN_DEF.dailyContactLimit;
    let ladder: {
      quotaMonthly: number;
      usedThisMonth: number;
      leftThisMonth: number;
      windowEndsAt: Date | null;
    } = { quotaMonthly: 0, usedThisMonth: 0, leftThisMonth: 0, windowEndsAt: null };

    if (active > 0 && expiresAt) {
      const plan = await this.prisma.plan.findFirst({
        where: { pakageType: active },
        select: { key: true, ladderQuota: true, dailyContactLimit: true },
      });
      const nums = plan
        ? PackagesService.planNumbers(plan)
        : {
            ladderQuota: planDefByType(active)?.defaultLadderQuota ?? 0,
            dailyContactLimit: planDefByType(active)?.defaultDailyContactLimit ?? 0,
          };
      dailyContactLimit = nums.dailyContactLimit;

      const win = ladderQuotaWindow(active, me.packageStartedAt, expiresAt);
      if (win && nums.ladderQuota > 0) {
        const use = await this.prisma.ladderQuotaUse.findUnique({ where: { id: userId } });
        const used = use && use.windowKey === win.windowKey ? use.used : 0;
        ladder = {
          quotaMonthly: nums.ladderQuota,
          usedThisMonth: used,
          leftThisMonth: Math.max(0, nums.ladderQuota - used),
          windowEndsAt: win.windowEnd,
        };
      }
    }

    return {
      /** ۰=رایگان ۱=برنزی ۲=نقره‌ای ۳=طلایی (مؤثر — انقضا لحاظ شده) */
      pakageType: active,
      isActive: active > 0,
      expiresAt,
      startedAt: active > 0 ? startedAt : null,
      totalDays,
      daysLeft,
      planTitle: planTitleFor(active),
      pendingCount,
      features: {
        /** ثبت آگهی برای همه نامحدود است (خواسته مالک ۲۸-۱۲) */
        productCapacity: -1,
        canSeeBuyers: active > 0,
        unlimitedBuyRequests: true,
        /** سهمیهٔ تماس روزانه — کاربرهای متمایز (امنیت ۱-۱۱) از اعداد پلن */
        dailyCallLimit: dailyContactLimit,
        /** آمار بازدید/تماس برای همه باز است (خواسته مالک ۲۸-۱۲) */
        stats: true,
        /** سهمیهٔ نردبان رایگان ماه جاری اشتراک (۰ = بستهٔ رایگان) */
        ladder,
      },
    };
  }

  /** POST /packages/createPackageOrder (multipart: planKey + receipt) — فیش خرید بسته.
   *  تخفیف کمپین جاری snapshot می‌شود؛ مبلغ قابل پرداخت = قیمت نهایی. */
  async createPackageOrder(user: AuthUser, req: FastifyRequest) {
    // ۱) بسته + فیش — فقط این دو فیلد پذیرفته می‌شوند (عین B9)
    const { fields, files } = await this.uploads.readMultipartMulti(req, ['receipt']);
    const planKey = (fields.planKey || '').trim();
    const plan = await this.findPlanByKey(planKey);
    // (۲۸-۱۲) فقط بسته‌های تعریف‌شده در کد فروخته می‌شوند — ردیف‌های قدیمیِ
    // ادمین (خارج از ساختار ثابت) در خرید کارت‌به‌کارت هم پذیرفته نمی‌شوند
    if (!plan || !plan.isActive || !planDefByKey(plan.key)) {
      throw AppError.badRequest('بسته انتخابی نامعتبر است.', 'PACKAGE_INVALID');
    }
    const receipt = files.get('receipt');
    if (!receipt) {
      throw AppError.badRequest('تصویر فیش واریزی الزامی است.', 'RECEIPT_MISSING');
    }

    // تخفیف کمپین جاری — snapshot روی سفارش.
    // کمپین کاربران جدید بیننده‌محور است: اگر پنجرهٔ شخصی کاربر بسته شده یا
    // سهمیهٔ خریدش پر شده باشد، تخفیف همین کاربر صفر است (خواسته مالک ۹-۱۱).
    const campaign = await this.activeCampaign();
    const basePercent = campaign
      ? this.currentPercent(campaign, campaign.purchaseCount)
      : 0;
    const isNewUserCampaign = campaign?.type === 'new_user';

    // ۲) سفارش (ردیف مرجع) → ۳) چسباندن فیش با جبران کامل در خطا
    //    شمارنده‌های جذب (کمپین + بسته) اتمیک با سفارش بالا می‌روند.
    //    برای کاربران جدید درصد داخل تراکنش دوباره چک می‌شود تا دو سفارش
    //    هم‌زمان نتوانند یک سهمیه را دوبار خرج کنند.
    const order = await this.prisma.$transaction(async (tx) => {
      let percent = basePercent;
      if (isNewUserCampaign && campaign) {
        const me = await tx.user.findUnique({
          where: { id: user.id },
          select: { createdAt: true },
        });
        const used = await tx.packageOrder.count({
          where: { userId: user.id, campaignId: campaign.id, status: { not: 'rejected' } },
        });
        const ctx = resolveNewUserWindow(
          campaign,
          me?.createdAt ?? new Date(0),
          used,
        );
        percent = ctx.eligible ? basePercent : 0;
      }
      const finalAmount = Math.round((plan.amount * (100 - percent)) / 100);
      const created = await tx.packageOrder.create({
        data: {
          userId: user.id,
          planKey: plan.key,
          months: plan.months,
          amount: finalAmount,
          baseAmount: plan.amount,
          discountPercent: percent,
          campaignId: campaign?.id ?? null,
          campaignTitle: percent > 0 && campaign ? campaign.title : null,
        },
      });
      if (campaign) {
        await tx.salesCampaign.update({
          where: { id: campaign.id },
          data: { purchaseCount: { increment: 1 } },
        });
      }
      await tx.plan.update({
        where: { id: plan.id },
        data: { soldCount: { increment: 1 } },
      });
      return created;
    });

    try {
      await this.uploads.upload(
        user,
        { model: 'PackageOrder', modelId: order.id, fieldKey: 'receipt', replace: true },
        receipt,
      );
    } catch (err) {
      await this.uploads.removeAllForModel('PackageOrder', order.id).catch(() => undefined);
      // جبران شمارنده‌ها + سفارش (هرکدام مستقل — خطای یکی نباید بقیه را بگذراند)
      await this.prisma.packageOrder.delete({ where: { id: order.id } }).catch(() => undefined);
      if (campaign) {
        await this.prisma.salesCampaign
          .update({ where: { id: campaign.id }, data: { purchaseCount: { decrement: 1 } } })
          .catch(() => undefined);
      }
      await this.prisma.plan
        .update({ where: { id: plan.id }, data: { soldCount: { decrement: 1 } } })
        .catch(() => undefined);
      throw err;
    }

    return {
      orderId: order.id,
      planKey: plan.key,
      months: plan.months,
      amount: order.amount,
      baseAmount: plan.amount,
      discountPercent: order.discountPercent,
      status: 'pending' as const,
    };
  }

  /** POST /packages/getMyPackageOrders — سفارش‌های خودم + وضعیت فیش‌ها */
  async getMyPackageOrders(userId: string) {
    const rows = await this.prisma.packageOrder.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: ORDERS_LIMIT,
    });

    const orderIds = rows.map((r) => r.id);
    const files = orderIds.length
      ? await this.prisma.file.findMany({
          where: { relatedModel: 'PackageOrder', relatedId: { in: orderIds }, fieldKey: 'receipt' },
          select: { relatedId: true, url: true, thumbUrl: true },
        })
      : [];
    const fileMap = new Map(files.map((f) => [f.relatedId!, f]));

    return {
      items: rows.map((r) => {
        const receipt = fileMap.get(r.id);
        return {
          id: r.id,
          status: r.status,
          planKey: r.planKey,
          months: r.months,
          amount: r.amount,
          baseAmount: r.baseAmount,
          discountPercent: r.discountPercent,
          campaignTitle: r.campaignTitle,
          /** روش پرداخت (۱۷-۱۲) — card = فیش؛ zibal = آنلاین (بج UI «پرداخت آنلاین») */
          method: r.method,
          rejectionReason: r.status === 'rejected' ? r.rejectionReason : null,
          reviewedAt: r.reviewedAt,
          startsAt: r.startsAt,
          expiresAt: r.expiresAt,
          createdAt: r.createdAt,
          receipt: receipt ? { url: receipt.url, thumbUrl: receipt.thumbUrl } : null,
        };
      }),
    };
  }

  // ─── ادمین (از AdminPackagesService مصرف می‌شود) ────────────────────────────

  /** POST /admin/packages/getPackageOrders — صف بررسی فیش‌های بسته */
  async getPackageOrders(dto: GetPackageOrdersDto) {
    const page = Math.max(1, dto.page ?? 1);
    const perPage = Math.min(50, Math.max(1, dto.perPage ?? 20));
    const where = { ...(dto.status ? { status: dto.status } : {}) };

    const [total, rows] = await Promise.all([
      this.prisma.packageOrder.count({ where }),
      this.prisma.packageOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
    ]);

    const userIds = [...new Set(rows.map((r) => r.userId))];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, phone: true, userName: true, firstName: true, lastName: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const orderIds = rows.map((r) => r.id);
    const files = orderIds.length
      ? await this.prisma.file.findMany({
          where: { relatedModel: 'PackageOrder', relatedId: { in: orderIds }, fieldKey: 'receipt' },
          select: { id: true, relatedId: true, url: true, thumbUrl: true },
        })
      : [];
    const fileMap = new Map(files.map((f) => [f.relatedId!, f]));

    return {
      total,
      page,
      perPage,
      items: rows.map((r) => {
        const u = userMap.get(r.userId);
        const receipt = fileMap.get(r.id);
        return {
          id: r.id,
          status: r.status,
          planKey: r.planKey,
          months: r.months,
          amount: r.amount,
          baseAmount: r.baseAmount,
          discountPercent: r.discountPercent,
          campaignTitle: r.campaignTitle,
          rejectionReason: r.rejectionReason,
          reviewedAt: r.reviewedAt,
          startsAt: r.startsAt,
          expiresAt: r.expiresAt,
          createdAt: r.createdAt,
          user: {
            id: r.userId,
            phone: u?.phone ?? '',
            user_name: u?.userName ?? '',
            first_name: u?.firstName ?? '',
            last_name: u?.lastName ?? '',
          },
          receipt: receipt ?? null,
        };
      }),
    };
  }

  /**
   * POST /admin/packages/reviewPackageOrder — تأیید → اعمال/تمدید بسته؛ رد → دلیل.
   * تمدید/رزرو = امتداد از انقضای زنده فعلی (اگر بسته فعال دارد)، وگرنه از الان.
   * packageStartedAT روی مبنا ست می‌شود تا نمودار دایره‌ای «آیمچ من» دوره را
   * کامل نشان دهد.
   */
  async reviewPackageOrder(
    admin: AuthUser,
    dto: { orderId: string; approve: boolean; rejectionReason?: string },
  ) {
    if (!OID_RE.test(dto.orderId)) {
      throw AppError.notFound('سفارش بسته یافت نشد.');
    }
    const order = await this.prisma.packageOrder.findUnique({ where: { id: dto.orderId } });
    if (!order) throw AppError.notFound('سفارش بسته یافت نشد.');
    if (order.status !== 'pending') {
      throw AppError.conflict('این سفارش قبلاً بررسی شده است.', 'ALREADY_REVIEWED');
    }

    // بسته از DB (یا تعریف ثابت کد) — سفارش‌های قدیمی هم پوشیده می‌شوند
    let plan = await this.findPlanByKey(order.planKey);
    if (!plan) {
      const def = planDefByKey(order.planKey);
      if (!def) throw AppError.badRequest('پلن این سفارش معتبر نیست.', 'PACKAGE_INVALID');
      plan = {
        key: def.key,
        title: def.title,
        months: def.months,
        pakageType: def.pakageType,
        amount: def.defaultAmount,
        id: '',
        bestSeller: def.bestSeller,
        features: null,
        isActive: true,
        sortOrder: def.sortOrder,
        soldCount: 0,
        ladderQuota: def.defaultLadderQuota,
        dailyContactLimit: def.defaultDailyContactLimit,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    const reason = dto.rejectionReason?.trim();
    if (!dto.approve && !reason) {
      throw AppError.badRequest('دلیل رد شدن را وارد کنید.', 'REASON_REQUIRED');
    }

    if (dto.approve) {
      // مبنا: انقضای زنده فعلی (تمدید/رزرو) یا اکنون (بسته تازه)
      const now = new Date();
      const buyer = await this.prisma.user.findUnique({
        where: { id: order.userId },
        select: { packageExpiresAt: true },
      });
      const base =
        buyer?.packageExpiresAt && buyer.packageExpiresAt > now ? buyer.packageExpiresAt : now;
      const expiresAt = new Date(base.getTime() + plan.months * MONTH_MS);

      const [updated] = await this.prisma.$transaction([
        this.prisma.packageOrder.update({
          where: { id: order.id },
          data: {
            status: 'approved',
            reviewedBy: admin.id,
            reviewedAt: now,
            startsAt: base,
            expiresAt,
          },
        }),
        this.prisma.user.update({
          where: { id: order.userId },
          data: {
            activePakageType: plan.pakageType,
            packageExpiresAt: expiresAt,
            packageStartedAt: base,
          },
        }),
        // فروشنده ویژه شد — همه آگهی‌های تاییدشده‌اش elevated می‌شوند تا در
        // سورت «مرتبط‌ترین» بالاتر از رقبا دیده شوند (خواسته مالک ۳۰-۱۰)
        this.prisma.product.updateMany({
          where: { userId: order.userId, status: 'confirmed' },
          data: { isElevated: true },
        }),
      ]);
      // کش لیست‌ها بیات شود — ترتیب نمایش عوض شده
      this.cache.invalidateTag('products');

      // درآمد کارشناس فروش (خواستهٔ مالک ۱-۱۲): خریدار بسته اگر زیرمجموعهٔ
      // کارشناسی است، سهمِ درصدی کارشناس ثبت می‌شود و کیف پولش بالا می‌رود
      // + اطلاع‌رسانی. خطا هرگز تأیید بسته را نمی‌شکند (after-the-fact).
      await this.rewardReferrer(order.userId, order.amount ?? plan.amount, `${plan.title ?? 'بسته'} — ${order.months ?? 1} ماهه`)
        .catch((err) => this.logger?.error?.('referrer reward failed', err));

      return { id: updated.id, status: updated.status, expiresAt, startsAt: base };
    }

    const updated = await this.prisma.packageOrder.update({
      where: { id: order.id },
      data: { status: 'rejected', rejectionReason: reason, reviewedBy: admin.id, reviewedAt: new Date() },
    });
    return { id: updated.id, status: updated.status };
  }

  /**
   * اعمال «بلافاصله» بستهٔ خریداری‌شده با پرداخت آنلاین زیبال (۱۷-۱۲) — همان
   * اثر تأیید ادمین در reviewPackageOrder، بدون فیش و بدون بازبینی:
   *  • رزرو/تمدید: شروع از انقضای زندهٔ فعلی (اگر بستهٔ فعال دارد) وگرنه الان؛
   *  • ردیف PackageOrder تازهٔ approved با method='zibal' — «سفارش‌های بستهٔ من»
   *    و سهمیهٔ کمپین کاربران جدید همان شمارش قبلی را می‌بینند؛
   *  • آگهی‌های تأییدشدهٔ مالک elevated + کش products باطل؛
   *  • شمارنده‌های soldCount/purchaseCount کمپین بالا می‌روند (updateMany تا
   *    حذف پلن/کمپین در فاصلهٔ پرداخت، اعمال را نشکند)؛
   *  • پورسانت کارشناس معرف (rewardReferrer) عین تأیید ادمین ثبت می‌شود.
   * گارد یک‌بارمصرف: آپدیت شرطی OnlinePayment (فقط سند pending) در همین تراکنش —
   * P2025 یعنی درخواست موازی همین پرداخت را اعمال کرده؛ کل تراکنش غلتش می‌خورد.
   */
  async applyPaidPackageOrder(
    input: ApplyPaidPackageInput,
  ): Promise<{ orderId: string; startsAt: Date; expiresAt: Date }> {
    const now = input.paidAt;

    // مبنا: انقضای زندهٔ فعلی (رزرو/تمدید) یا اکنون — عین reviewPackageOrder
    const buyer = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: { packageExpiresAt: true },
    });
    const base =
      buyer?.packageExpiresAt && buyer.packageExpiresAt > now ? buyer.packageExpiresAt : now;
    const expiresAt = new Date(base.getTime() + input.plan.months * MONTH_MS);
    const z = input.zibal;

    const [, order] = await this.prisma.$transaction([
      // ۱) سند پرداخت — فقط اگر هنوز pending است (گارد یک‌بارمصرف؛ P2025 → rollback)
      this.prisma.onlinePayment.update({
        where: { id: z.paymentId, status: 'pending' },
        data: {
          status: 'paid',
          zibalStatus: z.zibalStatus ?? null,
          result: z.result,
          refNumber: z.refNumber,
          cardNumber: z.cardNumber,
          paidAt: now,
          verifiedAt: now,
          appliedAt: now,
        },
      }),
      // ۲) ردیف سفارش تازه — مستقیم approved (پرداخت آنلاین = تأیید فوری)
      this.prisma.packageOrder.create({
        data: {
          userId: input.userId,
          planKey: input.plan.key,
          months: input.plan.months,
          amount: input.amount,
          baseAmount: input.baseAmount,
          discountPercent: input.discountPercent,
          campaignId: input.campaignId,
          campaignTitle: input.discountPercent > 0 ? input.campaignTitle : null,
          status: 'approved',
          reviewedAt: now,
          startsAt: base,
          expiresAt,
          method: 'zibal',
          trackId: input.trackId,
        },
      }),
      // ۳) فعال‌سازی/تمدید بسته روی کاربر
      this.prisma.user.update({
        where: { id: input.userId },
        data: {
          activePakageType: input.plan.pakageType,
          packageExpiresAt: expiresAt,
          packageStartedAt: base,
        },
      }),
      // ۴) فروشنده ویژه شد — آگهی‌های تأییدشده elevated (عین تأیید ادمین)
      this.prisma.product.updateMany({
        where: { userId: input.userId, status: 'confirmed' },
        data: { isElevated: true },
      }),
      // ۵) شمارنده‌ها — updateMany: حذف پلن/کمپین وسط پرداخت crash نمی‌دهد
      this.prisma.plan.updateMany({
        where: { id: input.plan.id },
        data: { soldCount: { increment: 1 } },
      }),
      ...(input.campaignId
        ? [
            this.prisma.salesCampaign.updateMany({
              where: { id: input.campaignId },
              data: { purchaseCount: { increment: 1 } },
            }),
          ]
        : []),
    ]);

    // سورت «مرتبط‌ترین» elevated تازه را باید ببیند
    this.cache.invalidateTag('products');

    // سهم کارشناس فروشِ معرف — عین تأیید ادمین؛ خطا اعمال را نمی‌شکند
    await this.rewardReferrer(
      input.userId,
      input.amount,
      `${input.plan.title ?? 'بسته'} — ${input.plan.months} ماهه`,
    ).catch((err) => this.logger?.error?.('referrer reward failed', err));

    return { orderId: order.id, startsAt: base, expiresAt };
  }

  /** سهم کارشناس فروشِ معرفِ خریدار بسته — CrmEarning + اطلاع‌رسانی */
  private async rewardReferrer(buyerId: string, sourceAmount: number, sourceTitle: string): Promise<void> {
    const buyer = await this.prisma.user.findUnique({
      where: { id: buyerId },
      select: { id: true, referredById: true, firstName: true, lastName: true, phone: true },
    });
    if (!buyer?.referredById) return;

    // معرف باید کارشناس فروش فعال باشد (کد رفرال کارشناسان است)
    const supporter = await this.prisma.crmSupporter.findFirst({
      where: { userId: buyer.referredById, isActive: true },
      select: { id: true, name: true, commissionPercent: true },
    });
    if (!supporter) return;

    const percent = Math.max(0, Math.min(90, supporter.commissionPercent));
    if (percent <= 0) return;
    const amount = Math.round((sourceAmount * percent) / 100);
    if (amount <= 0) return;

    await this.prisma.crmEarning.create({
      data: {
        supporterId: supporter.id,
        userId: buyer.id,
        sourceAmount,
        percent,
        amount,
        sourceTitle,
      },
    });
    await this.prisma.crmNotification.create({
      data: {
        supporterId: supporter.id,
        type: 'EARNING',
        title: 'درآمد تازه از زیرمجموعه',
        body: `${buyer.firstName || buyer.lastName || buyer.phone} بسته «${sourceTitle}» خرید — ${amount.toLocaleString('fa-IR')} تومان به کیف پول شما اضافه شد.`,
      },
    }).catch(() => undefined);
  }
}
