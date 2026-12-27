/**
 * ─── ساختار ثابت بسته‌های اشتراک آیمچ (هاردکد — خواستهٔ مالک ۲۸-۱۲) ─────────────
 *
 * «تعداد و نوع بسته در کد قفل است» — رایگان + برنزی + نقره‌ای + طلایی؛ چیزی
 * کم/زیاد نمی‌شود. ادمین از پنل فقط «اعداد» را عوض می‌کند (قیمت پایه، سهمیهٔ
 * نردبانِ هر ماه، سقف روزانهٔ دسترسی به خریداران — همان سه ستون عددی جدول
 * Plan) و «تخفیف» از همان سیستم کمپین قبلی می‌آید. ساختار، امکانات و متن
 * ردیف‌های کارت قیمت هرگز از DB نمی‌آید تا تخصیص امکاناتِ کنترل‌نشده ممکن
 * نباشد (ریشهٔ خواستهٔ مالک: «ادمین کاملاً مستقل تایپ می‌کرد — اشتباه است»).
 *
 * قواعد پذیرفته‌شدهٔ مالک در همین طراحی:
 *  • ثبت آگهی برای همه نامحدود است (حتی بستهٔ رایگان) — ظرفیت حذف شد.
 *  • درخواست خرید برای همه نامحدود است.
 *  • آمار بازدید/تماس آگهی برای همه بسته‌ها حتی رایگان باز است.
 *  • سهمیهٔ نردبانِ رایگان: برنزی ۱ / نقره‌ای ۲ / طلایی ۳ آگهی در هر ماهِ
 *    اشتراک (شارژ ماهانه — همهٔ محورها از برنز به طلا صعودی می‌مانند)؛
 *    پس از اتمام سهمیه، کاربر به شارژ کیف پول راهنمایی می‌شود.
 *  • دسترسی به خریداران (شمارهٔ درخواست‌های خرید) فقط برای بسته‌های پولی؛
 *    سقف روزانهٔ آشکارسازی شماره (کاربر متمایز/روز) از همین اعداد می‌آید.
 */

/** طول ماه تجاری — هم‌راستا با نردبان و محاسبهٔ انقضای بسته‌ها (۳۰ روز) */
export const PLAN_MONTH_MS = 30 * 86_400_000;

/** ساختار ثابت یک بستهٔ پولی — «اعداد» (amount/ladderQuota/dailyContactLimit)
 *  از DB خوانده می‌شوند (ادمین ویرایش می‌کند)؛ بقیهٔ فیلدها فقط از همین‌جا. */
export interface PlanDef {
  /** کلید ثابت جدول Plan — سفارش‌ها و پرداخت زیبال به همین ارجاع می‌دهند */
  key: 'p2m' | 'p6m' | 'p12m';
  /** سطح بسته روی activePakageType کاربر — ثابت تاریخی (۱/۲/۳) */
  pakageType: 1 | 2 | 3;
  /** نام نمایشی (کارت قیمت، پنل، ادمین) */
  title: string;
  /** مدت اشتراک (ماه تجاری ۳۰ روزه) */
  months: number;
  /** برچسب «پرفروش‌ترین» — فقط نقره‌ای (ثابت) */
  bestSeller: boolean;
  sortOrder: number;
  /** پیش‌فرض قیمت پایه (تومان) — فقط بار اول/ردیف تازه؛ بعدی دست ادمین */
  defaultAmount: number;
  /** پیش‌فرض سهمیهٔ نردبان رایگان در هر ماه اشتراک (آگهی/ماه) */
  defaultLadderQuota: number;
  /** پیش‌فرض سقف روزانهٔ آشکارسازی شمارهٔ کاربران متمایز (خریدار/فروشنده) */
  defaultDailyContactLimit: number;
}

/** بسته‌های پولی — به‌ترتیب سطح؛ هیچ بستهٔ دیگری تعریف/فروش نمی‌شود */
export const PAID_PLAN_DEFS: readonly PlanDef[] = [
  {
    key: 'p2m',
    pakageType: 1,
    title: 'برنزی',
    months: 2,
    bestSeller: false,
    sortOrder: 1,
    defaultAmount: 600_000,
    defaultLadderQuota: 1,
    defaultDailyContactLimit: 10,
  },
  {
    key: 'p6m',
    pakageType: 2,
    title: 'نقره‌ای',
    months: 6,
    bestSeller: true,
    sortOrder: 2,
    defaultAmount: 1_500_000,
    defaultLadderQuota: 2,
    defaultDailyContactLimit: 20,
  },
  {
    key: 'p12m',
    pakageType: 3,
    title: 'طلایی',
    months: 12,
    bestSeller: false,
    sortOrder: 3,
    defaultAmount: 2_400_000,
    defaultLadderQuota: 3,
    defaultDailyContactLimit: 100,
  },
] as const;

/** بستهٔ رایگان — پیش‌فرض همهٔ کاربران؛ در جدول Plan ردیف ندارد */
export const FREE_PLAN_DEF = {
  pakageType: 0,
  title: 'رایگان',
  /** سهمیهٔ تماس روزانهٔ رایگان (کاربر متمایز/روز — Seller/خریدار عادی) */
  dailyContactLimit: 10,
  /** سهمیهٔ نردبان رایگان = ۰ (نردبان فقط از کیف پول) */
  ladderQuota: 0,
} as const;

/** یافتن تعریف ثابت با pakageType (سطح روی کاربر) */
export function planDefByType(pakageType: number): PlanDef | null {
  return PAID_PLAN_DEFS.find((d) => d.pakageType === pakageType) ?? null;
}

/** یافتن تعریف ثابت با کلید جدول Plan */
export function planDefByKey(key: string): PlanDef | null {
  return PAID_PLAN_DEFS.find((d) => d.key === key) ?? null;
}

/** مدت بازگشتی برای محاسبهٔ شروع دورهٔ دارندگان قدیمی (packageStartedAt=null) */
export function fallbackMonthsFor(pakageType: number): number {
  return planDefByType(pakageType)?.months ?? 2;
}

/** نام نمایشی بستهٔ فعال — برای «اشتراک {عنوان}» در پنل/آمار */
export function planTitleFor(pakageType: number): string {
  if (pakageType <= 0) return FREE_PLAN_DEF.title;
  return planDefByType(pakageType)?.title ?? 'ویژه';
}

/** عدد فارسی — ردیف‌های امکانات اعداد را فارسی نشان می‌دهند */
const fa = (n: number): string => n.toLocaleString('fa-IR');

/** ردیف‌های کارت قیمتِ بستهٔ پولی — از اعدادِ زندهٔ DB (ادمین‌پذیر) ساخته می‌شود.
 *  حداکثر ۷ ردیف (قاعدهٔ مینیمال کارت قیمت). */
export function paidPlanFeatureRows(nums: {
  ladderQuota: number;
  dailyContactLimit: number;
}): string[] {
  const rows = [
    'ثبت آگهی نامحدود',
    'ثبت درخواست خرید نامحدود',
    `دسترسی روزانه به ${fa(nums.dailyContactLimit)} خریدار`,
    nums.ladderQuota > 0
      ? `نردبان رایگان: ${fa(nums.ladderQuota)} آگهی در هر ماه`
      : 'نردبان رایگان ندارد',
    'نشان فروشنده ویژه و اولویت نمایش',
    'آمار کامل بازدید و تماس آگهی‌ها',
    'اولویت بررسی و پشتیبانی',
  ];
  return rows.slice(0, 7);
}

/** ردیف‌های کارت بستهٔ رایگان — قابل مقایسه با پولی‌ها (✓/✗ در فرانت) */
export const FREE_PLAN_FEATURE_ROWS: ReadonlyArray<{ label: string; included: boolean }> = [
  { label: 'ثبت آگهی نامحدود', included: true },
  { label: 'ثبت درخواست خرید نامحدود', included: true },
  { label: 'آمار کامل بازدید و تماس آگهی‌ها', included: true },
  { label: `تماس روزانه با تا ${fa(FREE_PLAN_DEF.dailyContactLimit)} کاربر`, included: true },
  { label: 'انتشار آگهی در بازار آیمچ', included: true },
  { label: 'دسترسی به شماره تماس خریداران', included: false },
  { label: 'نشان فروشنده ویژه', included: false },
];

/**
 * پنجرهٔ سهمیهٔ نردبان ماهِ جاری — ماه‌های ۳۰ روزه از شروع دوره.
 * startedAt واقعی در اولویز؛ دارندگان قدیمی (packageStartedAt=null) از انقضا
 * منهای مدت بسته بریده می‌شوند (همان فالبک نمودار «آیمچ من»).
 */
export function ladderQuotaWindow(
  activePakageType: number,
  packageStartedAt: Date | null,
  packageExpiresAt: Date,
  now = new Date(),
): { index: number; windowStart: Date; windowEnd: Date; windowKey: string } | null {
  const def = planDefByType(activePakageType);
  if (!def) return null;
  let startedAt = packageStartedAt;
  if (!startedAt || startedAt >= packageExpiresAt) {
    startedAt = new Date(packageExpiresAt.getTime() - def.months * PLAN_MONTH_MS);
  }
  const month = Math.floor((now.getTime() - startedAt.getTime()) / PLAN_MONTH_MS);
  const index = Math.max(0, Math.min(def.months - 1, month));
  const windowStart = new Date(startedAt.getTime() + index * PLAN_MONTH_MS);
  const rawEnd = new Date(windowStart.getTime() + PLAN_MONTH_MS);
  const windowEnd = rawEnd > packageExpiresAt ? packageExpiresAt : rawEnd;
  return {
    index,
    windowStart,
    windowEnd,
    windowKey: `${startedAt.getTime()}:${index}`,
  };
}
