/**
 * آپدیت قیمت‌ها + شناسایی کاربران جدید پاسکال (۲۱-۱۱، خواستهٔ مالک — «یک تیر
 * برای دو نشان»؛ نوسازی ۲۲-۱۱: کاربران جدید «در دیتابیس» ثبت می‌شوند).
 *
 * هر فراخوانی «اسکن» یک تکهٔ ۱۰۰۰تایی از لیست عمومی جدیدترین آگهی‌های پاسکال
 * را می‌گیرد و از همان دو کار را می‌کند:
 *   ۱) آپدیت قیمت/موجودی/حداقل‌سفارش آگهی‌های موجود در آیمچ — id عددی آگهی
 *      ایمپورت‌شده همان id پاسکال است؛ فقط ردیف‌های «واقعاً متفاوت» آپدیت
 *      می‌شوند (یک select سبک + مقایسه در حافظه + یک دستور update خام —
 *      نه select/save تک‌تکی؛ خواستهٔ مالک: منابع کم، سرعت بالا).
 *   ۲) شناسایی کاربران تازه‌ثبت‌نام پاسکال که هنوز در آیمچ نیستند —
 *      user_info هر آیتم یونیک می‌شود، با bUserName جدول یوزر تطبیق داده
 *      می‌شود و غایب‌ها «همان‌جا در جدول PendingImportUser ثبت می‌شوند»
 *      (خواستهٔ مالک ۲۲-۱۱: یک بار که پیدا شدیم دیگر توی دیتابیس داریمش —
 *      «کاربران در انتظار ایمپورت»؛ بدون موبایل). لیست صفحه از همان جدول
 *      خوانده می‌شود و بین جلسه‌ها/ریفرش‌ها می‌ماند؛ با ایمپورت کامل، رکورد
 *      حذف و کاربر از لیست خارج می‌شود.
 *
 * ادب شبکه (خواستهٔ مالک — «پاسکال تشخیص ندهد ماشین هست و بلاکمون نکند»):
 *   • لیست جدیدترین‌ها «بدون کوکی» گرفته می‌شود — با کوکی، پاسکال نتیجه را با
 *     فعالیت/جستجوی صاحب کوکی هماهنگ می‌کند و آخرین آگهی‌های واقعی نمی‌آید.
 *   • بین دو اسکنِ متوالی حداقل ۵ ثانیه فاصله — فرانت شمارش معکوس را نشان
 *     می‌دهد؛ همین گارد سمت سرور هم هست تا دابل‌کلیک/دو تب نتواند فاصله را
 *     بشکند (وضعیت ماژول-سطح؛ در سرورلس روی نمونهٔ گرم همان پروسه).
 *
 * شمارهٔ موبایل فروشنده (/get_seller_phone_number): کوکی می‌خواهد و پاسکال به
 * هر کوکی فقط ۳۰ شماره می‌دهد (۱-۱۲ — پیش‌تر ۲۰ تصور می‌شد؛ خواستهٔ مالک) —
 * بودجهٔ مصرفی «به‌ازای هر کوکی» در Map جدا شمرده می‌شود (کلید = جفت‌های
 * یادآور user_phone/user_password) تا با N کوکی، N×۳۰ شماره در روز گرفته شود.
 * دکمهٔ «گرفتن موبایل» شماره را روی رکورد PendingImportUser ذخیره می‌کند
 * (خواستهٔ مالک ۲۲-۱۱) تا دکمهٔ ایمپورت بعدی بدون مصرف دوبارهٔ سهمیه، مستقیم
 * سراغ ایمپورت کامل برود.
 *
 * سرورلس‌پسند: هیچ جاب/حلقهٔ بلندی اینجا اجرا نمی‌شود — هر فراخوانی فقط یک
 * تکهٔ کوچک کار می‌کند (≪ تایم‌اوت ۶۰ث ورسل) و فرانت حلقهٔ بچ‌ها را
 * می‌چرخاند؛ تکرار هر تکه idempotent است (مقایسه، بعد آپدیت).
 *
 * ⚠️ اعداد در دستور update خام با {$numberInt} می‌روند تا ستون‌های Int
 * (stock/min_sale_price/min_sale_amount) Int32 بمانند — عدد لختِ EJSON
 * «double» می‌شود و Prisma هنگام خواندن Int همان Int32 را انتظار دارد.
 */

import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { AppError } from '../common/errors/app-error';
import { PascalClient, activeStoreCookie, currentPascalCookie, fetchLegacySidFromProduct, fetchSellerPhoneLegacy, markStoreCookieResult, pascalBudgetKey, pascalConfig, pascalCookieHints, pascalSessionLoggedIn, persistEnvCookie, setPascalCookie, storeStats, upsertStoreCookie, type BkLatestItem, type BkLatestListResp, type BkProfileResp, type BkSellerPhoneResp } from './pascal.client';
import { importerAdminPhone } from './dto';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** فاصلهٔ اجباری بین شروع دو اسکن (گرفتن لیست) — خواستهٔ مالک ۲۱-۱۱ */
const SCAN_MIN_GAP_MS = 5_000;
/** گارد ۵ ثانیه بین گوشی‌گیری‌ها (۱-۱۲-۲ — قانون ۵ ثانیه‌ای باسکول): گرفتن
 *  شماره پشت‌سرهم (مثلاً یکی در هر ثانیه) امضای ماشین است و اکانت را مسدود می‌کند */
const PHONE_FETCH_MIN_GAP_MS = 5_000;
/** سقف کاربران برگشتی هر اسکن — لیست در فرانت بین بچ‌ها یونیک می‌شود */
const NEW_USERS_CAP = 300;
/** سقف آگهی‌های قابل آپدیت در یک اسکن — خواستهٔ مالک ۲۱-۱۲: «۱۰۰۰ به ۱۰هزار
 *  یا بیشتر». تست زندهٔ باسکول (۲۱-۱۲): بازهٔ ۵٬۰۰۰تایی = ۲۲MB جواب می‌دهد؛
 *  حتی ۲۰٬۰۰۰تایی (۹۰MB) هم OK بود ولی سنگین — پیش‌فرض ۵٬۰۰۰ (۵× سریع‌تر)،
 *  با env IMPORTER_SCAN_BATCH قابل تنظیم تا ۲۰٬۰۰۰. */
const BATCH_MAX = Math.max(
  1_000,
  Math.min(Number(process.env.IMPORTER_SCAN_BATCH ?? 5_000) || 5_000, 20_000),
);

/** شمارهٔ داخل پاسخ گوشی‌گیری — {phone} یا {data:{phone}} یا {data:"..."} (۲۳-۱۱) */
function phoneOf(resp: BkSellerPhoneResp | undefined): unknown {
  if (!resp) return undefined;
  if (typeof resp.data === 'object' && resp.data !== null) return resp.data.phone;
  if (typeof resp.data === 'string') return resp.data;
  return resp.phone;
}

/** تاریخ پاسکال «YYYY-MM-DD HH:mm:ss» → Date؛ نامعتبر → null */
function bkDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s.trim().replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** عدد امن از پاسخ پاسکال (ممکن است رشته/غیرواقعی باشد) */
function toCount(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

/** Int32 صریح برای دستور خام — عدد لخت در EJSON double می‌شود */
const int32 = (n: number) => ({ $numberInt: String(Math.floor(n)) });

/**
 * سقف Int32 — ستون‌های عددی آیمچ (stock/min_sale_price/min_sale_amount) در
 * مونگو Int32 هستند و پاسکال گاهی اعداد دیوانه‌وار (مثلاً قیمت ۱۲رقمی با
 * صفر اضافه) می‌دهد. $numberInt خارج از بازه در تبدیل JSON→BSON سمت
 * موتور Prisma می‌ترکند و تا پیش از این «یک رکورد خراب، کل بچ ۵هزارتایی»
 * را با Failed to convert 'JSON' to 'BSON' می‌کُشت (رفع ۳۱-۱۲).
 */
const INT32_MAX = 2_147_483_647;

/** عدد امن پاسکال + پرچم نامعتبریِ خارج از بازهٔ Int32. کلمپ نمی‌کنیم —
 *  قیمتِ قلابی روی سایت بدتر از قیمتِ قدیم است؛ رکورد رد می‌شود. */
function toCount32(v: unknown, fallback = 0): { n: number; invalid: boolean } {
  const x = Number(v);
  if (Number.isFinite(x) && x > INT32_MAX) return { n: fallback, invalid: true };
  return { n: toCount(x, fallback), invalid: false };
}

/** نرمال‌سازی شمارهٔ موبایل پاسکال → ۰۹xxxxxxxxx؛ ناقص → null */
function normalizePhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  // ارقام فارسی/عربی → لاتین
  let s = String(raw)
    .replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) & 0xf))
    .replace(/[\s\-()]/g, '');
  if (/^0098/.test(s)) s = `0${s.slice(4)}`;
  else if (/^98(9\d{9})$/.test(s)) s = `0${s.slice(2)}`;
  else if (/^9\d{9}$/.test(s)) s = `0${s}`;
  return /^0\d{10}$/.test(s) ? s : null;
}

/** کاربر پاسکالِ دیده‌شده در یک اسکن — غایب در آیمچ و تازه‌ثبت‌نام */
export interface ScanNewUser {
  bUserId: number;
  bUserName: string;
  firstName: string;
  lastName: string;
  /** تاریخ ثبت‌نام در پاسکال (ISO) */
  createdAt: string | null;
  isVerified: boolean;
  activePakageType: number;
  /** نمونه‌آگهی برای گرفتن شماره (s_id/p_id) و نمایش */
  sampleProductId: number;
  sampleProductName: string;
  sampleCategory: string | null;
  samplePrice: number;
  /** چند آگهی از او در این بچ دیده شد */
  adsSeen: number;
}

/** رکورد «کاربر در انتظار ایمپورت» — ردیف جدول صفحهٔ آپدیت (۲۲-۱۱) */
export interface PendingImportUserRow {
  bUserId: number;
  bUserName: string;
  firstName: string;
  lastName: string;
  createdAt: string | null;
  isVerified: boolean;
  activePakageType: number;
  /** شمارهٔ موبایل — null یعنی هنوز گرفته نشده (بدون موبایل ثبت شده) */
  phone: string | null;
  phoneTakenAt: string | null;
  sampleProductId: number;
  sampleProductName: string;
  sampleCategory: string | null;
  samplePrice: number;
  adsSeen: number;
  /** آخرین باری که در اسکن دیده شد (ISO) */
  lastSeenAt: string;
  /** تاریخ ثبت رکورد در دیتابیس (ISO) */
  registeredAt: string;
}

export interface ScanResult {
  from: number;
  to: number;
  /** آیتم‌های خام پاسخ پاسکال */
  fetched: number;
  /** بعد از حذف رد/حذف‌شده‌های پاسکال */
  kept: number;
  /** آگهی‌هایی که در آیمچ پیدا شدند */
  inImach: number;
  /** قیمت/موجودی/حداقل‌سفارششان فرق داشت و آپدیت شد */
  updated: number;
  /** در آیمچ بودند ولی هیچ تغییری نداشتند */
  unchanged: number;
  /** ردشده به‌خاطر دادهٔ نامعتبر پاسکال (عدد خارج از بازهٔ Int32) — آپدیت
   *  نشدند تا یک رکورد خراب کل بچ را نسوزاند (۳۱-۱۲) */
  skipped: number;
  /** idهای ردشده — حداکثر ۲۰تا برای نمایش به مالک */
  skippedIds?: number[];
  /** در آیمچ نبودند (آگهی جدید پاسکال) */
  notInImach: number;
  /** کاربران یونیک دیده‌شده در این بچ */
  usersSeen: number;
  /** کاربران غایب در آیمچ (قبل از فیلتر روز) */
  usersMissing: number;
  /** کاربران تازه‌ثبت‌نامِ غایب — همان‌ها در دیتابیس هم ثبت شدند */
  newUsers: ScanNewUser[];
  /** به سقف NEW_USERS_CAP خورد */
  truncated: boolean;
  /** مهر اجرای این تکه */
  at: string;
}

export interface PhoneBudgetInfo {
  limit: number;
  used: number;
  remaining: number;
}

@Injectable()
export class PriceUpdateService {
  private readonly logger = new Logger(PriceUpdateService.name);

  /** گارد ۵ ثانیه بین اسکن‌ها — آخرین باری که «لیست» از پاسکال گرفته شد */
  private lastScanAt = 0;

  /** گارد ۵ ثانیه بین گوشی‌گیری‌ها — آخرین POST گوشی‌گیری به پاسکال (۱-۱۲-۲) */
  private lastPhoneFetchAt = 0;

  /** بودجهٔ شماره‌های موبایل — به‌ازای هر کوکی (۱-۱۲): کلید = جفت‌های یادآور
   *  (user_phone/user_password)؛ سوییچ بین کوکی‌ها شمارنده‌ها را نمی‌ریزد تا با
   *  N کوکی، N×۳۰ شماره در روز گرفته شود */
  private readonly phoneUseByCookie = new Map<string, number>();

  /** روزِ شمارنده‌ها (۱-۱۲) — سهمیه‌های باسکول روزانه‌اند؛ با روز تازه همهٔ
   *  شمارنده‌ها صفر می‌شوند تا بک‌اندِ چندروزه روشن، سهمیه را غلط نگه ندارد */
  private phoneUseDay = new Date().toLocaleDateString('sv');

  constructor(private readonly prisma: PrismaService) {}

  private assertAdmin(adminPhone: string) {
    if (adminPhone !== importerAdminPhone()) {
      throw new ForbiddenException('آپدیت قیمت‌ها فقط برای حساب ادمین در دسترس است');
    }
  }

  private budgetInfo(): PhoneBudgetInfo {
    // روز تازه؟ — ریست سهمیه‌های همهٔ کوکی‌ها (سهمیهٔ باسکول روزانه است)
    const today = new Date().toLocaleDateString('sv');
    if (this.phoneUseDay !== today) {
      this.phoneUseByCookie.clear();
      this.phoneUseDay = today;
    }
    // هویت کوکی = جفت‌های یادآور (user_phone/user_password) — laravel_session با
    // هر پاسخ تمدید می‌شود و نباید سهمیهٔ شماره‌ای را صفر کند (۲۳-۱۱)
    const cookie = pascalBudgetKey();
    const used = this.phoneUseByCookie.get(cookie) ?? 0;
    // ۱-۱۲: باسکول به هر کوکی ۳۰ شماره می‌دهد (نه ۲۰) — خواستهٔ مالک
    const limit = Math.max(1, toCount(process.env.BUSKOOL_PHONE_BUDGET, 30));
    return { limit, used, remaining: Math.max(0, limit - used) };
  }

  /** مصرف یک سهمیه از کوکی فعال — فقط شمارهٔ واقعاً بیرون‌آمده */
  private consumeBudget(): void {
    const key = pascalBudgetKey();
    this.phoneUseByCookie.set(key, (this.phoneUseByCookie.get(key) ?? 0) + 1);
  }

  // ═══════════════════════════ مودال کوکی پنل (۲۳-۱۱ عصر) ═══════════════════════════

  /**
   * ستِ کوکی پاسکال از مودال پنل — خواستهٔ مالک (۲۷-۱۲): «کوکی را از بیرون
   * در همان مودال بده؛ ذخیرش کن و برای شماره‌های بعدی هم از همان استفاده
   * کن — تا وقتی کار می‌کند». هر کسی کوکیِ باسکولِ خودش را می‌دهد.
   *
   * کارها: پاک‌سازیِ متن چسبانده‌شده (هر سبک کپی) → ستِ ران‌تایم در
   * process.env.BUSKOOL_COOKIE (ظرف کوکی بی‌ری‌استارت از مقدار تازه شروع
   * می‌شود) → ذخیرهٔ ماندگار در مخزن buskool-cookie-store.json (تاریخ/سلامت/
   * سشنِ چرخیده — منبع «کوکی فعال» از این به بعد) + خط BUSKOOL_COOKIE در
   * .env برای سازگاری → سنجش زندهٔ لاگین با /api/user. پیستِ دوبارهٔ همان
   * حساب، همان رکورد را زنده می‌کند (سشن تازه جایگزین می‌شود).
   * پاسخ برای فرانت: hints (کدام جفت‌ها هست) + loggedIn + persisted +
   * پیام فارسی جمع‌بندی + کوکی پاک‌شده؛ فرانت بعد از ذخیره، همان عملِ
   * شکست‌خورده را با همین کوکی خودکار تکرار می‌کند.
   */
  async setPascalCookieFromUi(
    adminPhone: string,
    raw: string,
  ): Promise<{
    hints: { hasRemember: boolean; hasSession: boolean; decodedValuesFixed: boolean };
    loggedIn: boolean | null;
    persisted: boolean;
    message: string;
    budget?: PhoneBudgetInfo;
    /** کوکی پاک‌سازی‌شدهٔ نهایی — فرانت لیست چندکوکیه را با همین می‌چیند (۱-۱۲) */
    cookie: string;
  }> {
    this.assertAdmin(adminPhone);
    const text = (raw ?? '').trim();
    if (!text) {
      throw AppError.badRequest('کوکی را در کادر بچسبانید — کل هدر cookie مرورگر', 'BUSKOOL_COOKIE_MISSING');
    }
    const { cookie, hints } = setPascalCookie(text);
    if (!cookie) {
      throw AppError.badRequest(
        'در متن چسبانده‌شده جفت name=value قابل استفاده‌ای نبود — کل هدر cookie مرورگرِ لاگین‌شده را کپی کنید (سه جفت: user_phone و user_password و laravel_session)',
        'BUSKOOL_COOKIE_INVALID',
      );
    }
    const persisted = persistEnvCookie(cookie);
    // مخزن ماندگار (۲۷-۱۲) — این کوکی از این به بعد برای همهٔ شماره‌های
    // بعدی «کوکی فعال» است تا وقتی زنده است؛ سشنِ چرخیده هم در همان رکورد
    // به‌روز می‌شود. پیستِ دوبارهٔ همان حساب = زنده‌کردن همان رکورد.
    const entry = upsertStoreCookie(cookie, { addedBy: adminPhone });
    const loggedIn = await pascalSessionLoggedIn();
    this.logger.log(
      `pascal-cookie از پنل ذخیره شد (remember=${hints.hasRemember} session=${hints.hasSession} loggedIn=${loggedIn} persisted=${persisted} store=${entry ? 'ok' : 'no'})`,
    );
    const parts: string[] = [];
    if (loggedIn === true) parts.push('سشن لاگین شناخته شد ✓');
    else if (loggedIn === false) parts.push('سشن هنوز مهمان است ✗');
    else parts.push('سنجش لاگین ممکن نشد (خطای شبکه)');
    if (!hints.hasRemember) {
      parts.push(
        'جفت‌های یادآور (user_password/user_phone) در متن نبود — بدون آن‌ها سشن ۲ ساعت بعد می‌میرد و دقیقاً همین خطا برمی‌گردد؛ دوباره از Request Headers کپی کنید',
      );
    }
    if (entry) parts.push('ماندگار شد — برای شماره‌های بعدی هم همین کوکی استفاده می‌شود');
    else if (!persisted) parts.push('در فایل .env ذخیره نشد (اجرای غیرلوکال؟) — تا ری‌استارت فقط در حافظه');
    return {
      hints,
      loggedIn,
      persisted,
      message: parts.join('؛ '),
      budget: this.budgetInfo(),
      cookie,
    };
  }

  // ═══════════════════════════ اسکن: آپدیت + شناسایی ═══════════════════════════

  /**
   * اجرای مقاوم دستور خام آپدیت قیمت (۳۱-۱۲): اول همهٔ statementها یک‌جا
   * (رفت‌وبرگشت واحد — الگوی همیشگی)؛ اگر موتور Prisma در تبدیل JSON→BSON
   * روی statementی گیر کرد، نصف می‌کنیم تا تک‌تک — رکورد خراب فقط خودش رد
   * می‌شود (خواستهٔ مالک: «اگر فقط برای یه مورد پیش میاد ردش کنه») و آپدیت
   * بقیه از دست نمی‌رود. آپدیت‌ها idempotent‌اند ($set مقدار تازه) — اجرای
   * دوبارهٔ نیمهٔ سالم بی‌ضرر است.
   */
  private async runUpdatesResilient(
    statements: { q: { _id: number }; u: { $set: Record<string, unknown> } }[],
  ): Promise<{ modified: number; failedIds: number[] }> {
    const run = (stmts: typeof statements) =>
      this.prisma.$runCommandRaw({
        update: 'Product',
        updates: stmts as unknown as Prisma.InputJsonObject[],
        ordered: false,
      });
    const modifiedOf = (r: unknown, fallback: number) =>
      Number(
        (r as { nModified?: number })?.nModified ??
          (r as { modifiedCount?: number })?.modifiedCount ??
          (r as { n?: number })?.n ??
          fallback,
      );

    if (!statements.length) return { modified: 0, failedIds: [] };
    try {
      const r = await run(statements);
      const writeErrors = (r as { writeErrors?: unknown[] }).writeErrors?.length ?? 0;
      if (writeErrors) this.logger.warn(`price-sync: ${writeErrors} statement در مونگو رد شد (writeErrors)`);
      return { modified: modifiedOf(r, statements.length), failedIds: [] };
    } catch (err) {
      // خطای «Failed to convert 'JSON' to 'BSON'» سمت کلاینت است — دستور
      // اصلاً به مونگو نرسیده؛ فقط بخش‌بندی می‌ماند.
      const why = String((err as Error).message)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)[0]
        ?.slice(0, 140);
      this.logger.warn(`price-sync: دستور یکجای آپدیت رد شد (${why}) — بخش‌بندی برای ایزوله‌کردن رکورد خراب`);
    }
    let modified = 0;
    const failedIds: number[] = [];
    const walk = async (stmts: typeof statements): Promise<void> => {
      if (!stmts.length) return;
      try {
        modified += modifiedOf(await run(stmts), stmts.length);
        return;
      } catch {
        /* این تکه خراب است — پایین‌تر شکسته می‌شود */
      }
      if (stmts.length === 1) {
        failedIds.push(stmts[0].q._id);
        return;
      }
      const mid = stmts.length >> 1;
      await walk(stmts.slice(0, mid));
      await walk(stmts.slice(mid));
    };
    await walk(statements);
    return { modified, failedIds };
  }

  /**
   * یک تکه از لیست جدیدترین آگهی‌های پاسکال (بدون کوکی، sort_by=RD):
   * قیمت آگهی‌های موجود را تازه می‌کند و کاربران غایبِ تازه‌ثبت‌نام را
   * برمی‌گرداند. idempotent — اجرای دوبارهٔ همان بازه فقط تغییرات تازه را می‌گیرد.
   */
  async scan(
    adminPhone: string,
    input: { from: number; to: number; updatePrices?: boolean; recentDays?: number },
  ): Promise<ScanResult> {
    this.assertAdmin(adminPhone);
    // بازهٔ [from, to) نیمه‌باز و ۰-بنیاد — بچ اول: 0→5000 (تست زندهٔ ۲۱-۱۲)
    const from = Math.max(0, Math.floor(input.from ?? 0));
    const to = Math.min(Math.max(from + 1, Math.floor(input.to ?? from + BATCH_MAX)), from + BATCH_MAX);
    const updatePrices = input.updatePrices !== false;
    const recentDays = Math.max(0, Math.floor(input.recentDays ?? 10));

    // ── گارد ۵ ثانیه — حتی با دابل‌کلیک/دو تب، فاصلهٔ لیست‌ها شکسته نمی‌شود ──
    const wait = this.lastScanAt + SCAN_MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastScanAt = Date.now();

    const bk = new PascalClient(() => false);
    const resp: BkLatestListResp = await bk.call(
      '/user/get_product_list',
      {
        from_record_number: from,
        to_record_number: to,
        sort_by: 'RD',
        response_rate: false,
        client: 'web',
      },
      { noCookie: true },
    );
    // مهر بعد از پایان دریافت — فاصله از «پایان» قبلی سنجیده می‌شود (محافظه‌کار)
    this.lastScanAt = Date.now();

    const items = (resp?.products ?? []).filter(
      (p) => p?.main && !p.main.is_rejected && !p.main.deleted_at,
    );
    const res: ScanResult = {
      from,
      to,
      fetched: resp?.products?.length ?? 0,
      kept: items.length,
      inImach: 0,
      updated: 0,
      unchanged: 0,
      skipped: 0,
      notInImach: 0,
      usersSeen: 0,
      usersMissing: 0,
      newUsers: [],
      truncated: false,
      at: new Date().toISOString(),
    };
    if (!items.length) return res;

    // ── ۱) آپدیت قیمت آگهی‌های موجود ─────────────────────────────────────────
    // فقط همین ۵ فیلد خوانده می‌شود (خواستهٔ مالک: کل رکورد را نکش بیرون) —
    // userId برای سطر سابقهٔ تغییر لازم است، جزئیات ندارد.
    const existing = await this.prisma.product.findMany({
      where: { id: { in: items.map((it) => it.main.id) } },
      select: { id: true, userId: true, stock: true, minSalePrice: true, minSaleAmount: true },
    });
    const byId = new Map(existing.map((p) => [p.id, p]));
    res.inImach = existing.length;
    res.notInImach = items.length - existing.length;

    if (updatePrices) {
      const nowIso = new Date().toISOString();
      const updates: {
        id: number;
        stock: number;
        price: number;
        amount: number;
        /** مهر قیمت: آخرین به‌روزرسانی خود پاسکال (last_price_update || updated_at) */
        priceAt: string;
        userId: string;
        before: { stock: number; minSalePrice: number; minSaleAmount: number };
      }[] = [];
      /** رکوردهایی که دادهٔ عددی پاسکالشان خارج از بازهٔ Int32 بود (۳۱-۱۲) */
      const skippedInvalid: number[] = [];
      for (const it of items) {
        const cur = byId.get(it.main.id);
        if (!cur) continue;
        const stock = toCount32(it.main.stock, cur.stock);
        const price = toCount32(it.main.min_sale_price, cur.minSalePrice);
        const amount = toCount32(it.main.min_sale_amount, cur.minSaleAmount);
        if (stock.invalid || price.invalid || amount.invalid) {
          skippedInvalid.push(it.main.id);
          continue;
        }
        if (stock.n === cur.stock && price.n === cur.minSalePrice && amount.n === cur.minSaleAmount) continue;
        updates.push({
          id: it.main.id,
          stock: stock.n,
          price: price.n,
          amount: amount.n,
          // همان ادبِ web-import: مهر قیمت از خود پاسکال، نه «الان»
          priceAt: (bkDate(it.main.last_price_update) ?? bkDate(it.main.updated_at) ?? new Date()).toISOString(),
          userId: cur.userId,
          before: { stock: cur.stock, minSalePrice: cur.minSalePrice, minSaleAmount: cur.minSaleAmount },
        });
      }

      // یک دستور update خام با statements — یک رفت‌وبرگشت به Atlas (الگوی
      // fix-identity ۲۰-۱۱؛ آپدیت‌های تکی از ورسل ۱۲تایی/ثانیه بود). اجرای
      // مقاوم (۳۱-۱۲): اگر رکوردی هنوز هم در تبدیل JSON→BSON گیر کند، فقط
      // همان رد می‌شود — دیگر دادهٔ خراب کل بچ را نمی‌سوزاند.
      const statements = updates.map((u) => ({
        q: { _id: u.id },
        u: {
          $set: {
            stock: int32(u.stock),
            min_sale_price: int32(u.price),
            min_sale_amount: int32(u.amount),
            price_updated_at: { $date: u.priceAt },
            updated_at: { $date: nowIso },
          },
        },
      }));
      const { modified, failedIds } = await this.runUpdatesResilient(statements);
      res.updated = modified;
      res.skipped = skippedInvalid.length + failedIds.length;
      if (res.skipped) {
        res.skippedIds = [...skippedInvalid, ...failedIds].slice(0, 20);
        this.logger.warn(
          `price-sync: ${res.skipped} رکورد رد شد (دادهٔ پاسکال خارج از بازهٔ Int32 یا تبدیل BSON ناکام) — idها: ${res.skippedIds.join('، ')}`,
        );
      }
      res.unchanged = Math.max(0, res.inImach - (updates.length - failedIds.length) - skippedInvalid.length);

      // سابقهٔ تغییر (رجوع در اختلاف‌ها — همان الگوی web-import) — فقط برای
      // آپدیت‌های واقعاً اعمال‌شده؛ best-effort، خطایش هرگز آپدیت را خراب نمی‌کند
      const failedSet = new Set(failedIds);
      const applied = updates.filter((u) => !failedSet.has(u.id));
      if (applied.length) {
        try {
          await this.prisma.productEditHistory.createMany({
            data: applied.map((u) => ({
              productId: u.id,
              userId: u.userId,
              action: 'price-sync',
              before: u.before,
              after: { stock: u.stock, minSalePrice: u.price, minSaleAmount: u.amount },
              createdAt: new Date(),
            })),
          });
        } catch (err) {
          this.logger.warn(`price-sync history failed: ${(err as Error).message}`);
        }
      }
    } else {
      res.unchanged = res.inImach;
    }

    // ── ۲) شناسایی کاربران غایبِ تازه‌ثبت‌نام ─────────────────────────────────
    const seen = new Map<number, { user: BkLatestItem['user_info']; adsSeen: number; sample: BkLatestItem['main'] }>();
    for (const it of items) {
      const u = it.user_info;
      if (!u?.id || !u.user_name) continue;
      const prev = seen.get(u.id);
      if (prev) prev.adsSeen++;
      else seen.set(u.id, { user: u, adsSeen: 1, sample: it.main });
    }
    res.usersSeen = seen.size;
    if (!seen.size) return res;

    // تطبیق با آیمچ — کلید bUserName (قاعدهٔ هویت ۲۰-۱۱؛ یوزرنیم آیمچ مستقل است)
    const names = [...seen.values()].map((s) => s.user.user_name);
    const found = await this.prisma.user.findMany({
      where: { bUserName: { in: names } },
      select: { bUserName: true },
    });
    const inImach = new Set(found.map((f) => f.bUserName as string));

    const sinceMs = recentDays > 0 ? Date.now() - recentDays * 86_400_000 : 0;
    const missingAll: ScanNewUser[] = [];
    for (const s of seen.values()) {
      if (inImach.has(s.user.user_name)) continue;
      const createdAt = bkDate(s.user.created_at);
      // فیلتر روز فقط وقتی خواسته شده (۰ = همهٔ غایب‌ها) — پیش‌فرض ۱۰ روز
      if (sinceMs && (!createdAt || createdAt.getTime() < sinceMs)) continue;
      missingAll.push({
        bUserId: s.user.id,
        bUserName: s.user.user_name,
        firstName: (s.user.first_name ?? '').trim(),
        lastName: (s.user.last_name ?? '').trim(),
        createdAt: createdAt?.toISOString() ?? null,
        isVerified: s.user.is_verified === 1,
        activePakageType: toCount(s.user.active_pakage_type),
        sampleProductId: s.sample.id,
        sampleProductName: (s.sample.product_name ?? '').trim(),
        sampleCategory: (s.sample.sub_category_name ?? s.sample.category_name ?? '').trim() || null,
        samplePrice: toCount(s.sample.min_sale_price),
        adsSeen: s.adsSeen,
      });
    }
    res.usersMissing = missingAll.length;
    // مرتب: تازه‌ثبت‌نام‌تر اول — بعد سقف (فرانت بین بچ‌ها یونیک می‌کند)
    missingAll.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    if (missingAll.length > NEW_USERS_CAP) {
      res.newUsers = missingAll.slice(0, NEW_USERS_CAP);
      res.truncated = true;
    } else {
      res.newUsers = missingAll;
    }

    // ── ثبت در دیتابیس: «کاربران در انتظار ایمپورت» (خواستهٔ مالک ۲۲-۱۱) ──
    // یک بار که پیدا شد، دیگر داریمش — رکورد بدون موبایل ساخته می‌شود و
    // لیست صفحه از دیتابیس خوانده می‌شود (ماندگار بین جلسه‌ها). به‌روزرسانی
    // رکورد موجود: فقط داده‌های اسکن (نمونه‌آگهی/تعداد/نام) — موبایلِ گرفته‌شده
    // و مهرش هرگز بازنویسی نمی‌شوند. best-effort: خطای دیتابیس اسکن را
    // نمی‌اندازد (قیمت‌ها همین الان آپدیت شده‌اند؛ رکوردها در اسکن بعدی/دوباره
    // می‌آیند).
    if (missingAll.length) {
      try {
        await this.upsertPending(missingAll);
      } catch (err) {
        this.logger.warn(`pending-upsert failed: ${(err as Error).message}`);
      }
    }
    return res;
  }

  /** ثبت/به‌روزرسانی رکوردهای «در انتظار ایمپورت» — کلید یکتا bUserId.
   *  موبایل گرفته‌شده و مهرش در رکورد موجود حفظ می‌شوند.
   *  موازی قطعه‌ای (۲۰تایی) — با recentDays=0 یک بچ می‌تواند صدها کاربر غایب
   *  داشته باشد و upsertهای پیاپیِ تکی روی Atlas از ورسل کُند می‌شوند. */
  private async upsertPending(users: ScanNewUser[]) {
    const now = new Date();
    const CONCURRENCY = 20;
    for (let i = 0; i < users.length; i += CONCURRENCY) {
      const chunk = users.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map((u) =>
          this.prisma.pendingImportUser.upsert({
            where: { bUserId: u.bUserId },
            create: {
              bUserId: u.bUserId,
              bUserName: u.bUserName,
              firstName: u.firstName,
              lastName: u.lastName,
              bCreatedAt: u.createdAt ? new Date(u.createdAt) : null,
              isVerified: u.isVerified,
              activePakageType: u.activePakageType,
              sampleProductId: u.sampleProductId,
              sampleProductName: u.sampleProductName,
              sampleCategory: u.sampleCategory,
              samplePrice: u.samplePrice,
              adsSeen: u.adsSeen,
              lastSeenAt: now,
            },
            update: {
              bUserName: u.bUserName,
              firstName: u.firstName,
              lastName: u.lastName,
              bCreatedAt: u.createdAt ? new Date(u.createdAt) : undefined,
              isVerified: u.isVerified,
              activePakageType: u.activePakageType,
              sampleProductId: u.sampleProductId,
              sampleProductName: u.sampleProductName,
              sampleCategory: u.sampleCategory,
              samplePrice: u.samplePrice,
              adsSeen: u.adsSeen,
              lastSeenAt: now,
            },
          }),
        ),
      );
    }
  }

  // ═══════════════════════════ لیست انتظار ایمپورت ═══════════════════════════

  /** تعداد ردیف هر صفحه — خواستهٔ مالک ۲۳-۱۱: «صفحه بندی 50 تایی» */
  private static readonly PENDING_PAGE_SIZE = 50;

  /** اختلاف زمانی تهران — UTC+3:30 ثابت (ساعت تابستانی از ۱۴۰۱ لغو شده) */
  private static readonly TEHRAN_OFFSET_MS = 3.5 * 3_600_000;

  /** بازهٔ «روزِ N روز پیش» به وقت UTC — [from, to) همان روز تقویمی تهران
   *  (days=0 امروز، ۱ دیروز، …)؛ مبنای فیلتر روز لیست «در انتظار ایمپورت» */
  private static tehranDayRange(daysAgo: number): { from: Date; to: Date } {
    const tehranNow = new Date(Date.now() + PriceUpdateService.TEHRAN_OFFSET_MS);
    tehranNow.setUTCHours(0, 0, 0, 0); // نیمه‌شب به وقت دیوار تهران
    const dayStart = new Date(tehranNow.getTime() - daysAgo * 86_400_000);
    const from = new Date(dayStart.getTime() - PriceUpdateService.TEHRAN_OFFSET_MS);
    const to = new Date(from.getTime() + 86_400_000);
    return { from, to };
  }

  /**
   * لیست «کاربران در انتظار ایمپورت» (خواستهٔ مالک ۲۲-۱۱) — منبع جدول صفحهٔ
   * آپدیت؛ ماندگار بین جلسه‌ها/ریفرش‌ها.
   *
   * خودترمیمی قبل از خواندن: رکوردهایی که کاربرشان الان در آیمچ است (با ایمپورت
   * کامل، از هر مسیری: تک‌کاربره/لیستی/وب/دیمت) حذف می‌شوند — استاب failedImport
   * حذف نمی‌شود چون کاربر هنوز «کامل» ایمپورت نشده و مالک باید بتواند دوباره
   * ایمپورتش کند (موبایلش هم که گرفته شده حفظ شده — سهمیه دوباره مصرف نمی‌شود).
   */
  async pendingUsers(
    adminPhone: string,
    input: { page?: number; pageSize?: number; days?: number | null } = {},
  ): Promise<{
    users: PendingImportUserRow[];
    total: number;
    page: number;
    pageSize: number;
    pages: number;
    /** فیلتر روز جاری — null یعنی همهٔ روزها */
    days: number | null;
    removedImported: number;
  }> {
    this.assertAdmin(adminPhone);

    // ── خودترمیمی: ایمپورت‌شده‌های کامل را از لیست بگیر ──
    let removedImported = 0;
    const pendings = await this.prisma.pendingImportUser.findMany({
      select: { bUserName: true },
    });
    if (pendings.length) {
      const names = pendings.map((p) => p.bUserName);
      const imported = await this.prisma.user.findMany({
        where: { bUserName: { in: names }, failedImport: false },
        select: { bUserName: true },
      });
      if (imported.length) {
        const del = await this.prisma.pendingImportUser.deleteMany({
          where: { bUserName: { in: imported.map((i) => i.bUserName).filter((n): n is string => !!n) } },
        });
        removedImported = del.count;
      }
    }

    // ── فیلتر روز (خواستهٔ مالک ۲۳-۱۱): ثبت‌نام پاسکال در همان روز تقویمی
    // تهران + صفحه‌بندی ۵۰تایی — days=null یعنی همهٔ روزها؛ رکوردهای بی‌تاریخ
    // فقط در «همه» دیده می‌شوند ──
    const pageSize = Math.min(
      100,
      Math.max(10, Math.floor(input.pageSize ?? PriceUpdateService.PENDING_PAGE_SIZE)),
    );
    const days = input.days == null ? null : Math.max(0, Math.floor(input.days));
    const where: Prisma.PendingImportUserWhereInput = {};
    if (days != null) {
      const { from, to } = PriceUpdateService.tehranDayRange(days);
      where.bCreatedAt = { gte: from, lt: to };
    }
    const total = await this.prisma.pendingImportUser.count({ where });
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(pages, Math.max(1, Math.floor(input.page ?? 1)));

    // مرتب: تازه‌ثبت‌نام‌تر اول — در سورت مونگو nullها در desc خودشان آخر می‌افتند
    const rows = await this.prisma.pendingImportUser.findMany({
      where,
      orderBy: [{ bCreatedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    const users: PendingImportUserRow[] = rows.map((r) => ({
      bUserId: r.bUserId,
      bUserName: r.bUserName,
      firstName: r.firstName,
      lastName: r.lastName,
      createdAt: r.bCreatedAt?.toISOString() ?? null,
      isVerified: r.isVerified,
      activePakageType: r.activePakageType,
      phone: r.phone ?? null,
      phoneTakenAt: r.phoneTakenAt?.toISOString() ?? null,
      sampleProductId: r.sampleProductId,
      sampleProductName: r.sampleProductName,
      sampleCategory: r.sampleCategory ?? null,
      samplePrice: r.samplePrice,
      adsSeen: r.adsSeen,
      lastSeenAt: r.lastSeenAt.toISOString(),
      registeredAt: r.createdAt.toISOString(),
    }));
    return { users, total, page, pageSize, pages, days, removedImported };
  }

  // ═══════════════════════════ شمارهٔ موبایل فروشنده ═══════════════════════════

  /**
   * گرفتن شمارهٔ موبایل یک فروشندهٔ پاسکال — کوکی می‌خواهد؛ هر کوکی فقط ۳۰
   * شماره (محدودیت پاسکول — ۱-۱۲). پاسخ {phone} یا {data:{phone}} هر دو پذیرفته است.
   *
   * ۱-۱۲ — گرفتن گروهی چندکوکیه: فرانت می‌تواند cookie مشخصی را همراه هر
   * درخواست بفرستد؛ همان لحظه «کوکی فعال» می‌شود (پاک‌سازی خودکار + ظرف
   * تازه) و بودجه‌اش جدا از بقیه کوکی‌ها شمرده می‌شود. خالی = کوکی فعال فعلی.
   *
   * دو مکانیزم، به‌ترتیب (۲۳-۱۱ — بازگشت به کد اثبات‌شدهٔ برنامهٔ قدیمی مالک):
   *   ۱) «اندپوینت قدیمی» /get_seller_phone_number با {s_id, p_id,
   *      item:"PRODUCT", client:"web"} و «فقط» هدر Cookie — عین کد
   *      buskoolServices.js که سال‌ها از «سرورِ بدون مرورگر» کار کرد و روزی
   *      ۵۰۰ شماره می‌گرفت: بدون پیش‌درخواست CSRF و بدون گرم‌کردن سشن؛
   *      کوکی‌های یادآور (user_phone/user_password) خودشان کنار همین POST
   *      سشن لاگین را ترمیم می‌کنند. s_id = myuser_id فروشنده (شناسهٔ پروفایل)
   *      و p_id = شناسهٔ یک آگهی او.
   *   ۲) «اندپوینت مرورگر» /get-user-phone-number-for-the-seller با
   *      {user_id, client:"web"} + کوکی + x-csrf-token — همان چیزی که خود
   *      سایت در مرورگر می‌زند (تأیید مالک ۲۲-۱۱).
   *
   * اگر bUserName داده شود (خواستهٔ مالک ۲۲-۱۱ — دکمهٔ «گرفتن موبایل»)، شماره
   * روی رکورد «در انتظار ایمپورت» همان کاربر ذخیره می‌شود تا دفعهٔ بعد ایمپورت
   * بدون مصرف دوبارهٔ سهمیه، مستقیم شروع شود.
   */
  async fetchPhone(
    adminPhone: string,
    input: { sId: number; pId?: number; sProfileId?: number; bUserName?: string; cookie?: string },
  ): Promise<{ phone: string; budget: PhoneBudgetInfo; saved: boolean }> {
    this.assertAdmin(adminPhone);
    // کوکی مشخص همین درخواست؟ — فعالش کن (۱-۲: گرفتن گروهی چندکوکیه)؛
    // سوییچ به کوکی دیگر شمارنده‌های کوکی قبلی در Map حفظ می‌شود.
    // (۲۷-۲) کوکیِ پیست‌شده از مودال هم همین‌جا در مخزن ماندگار می‌نشیند.
    if (input.cookie && input.cookie.trim()) {
      setPascalCookie(input.cookie);
      upsertStoreCookie(input.cookie, { addedBy: adminPhone });
    } else {
      // بدون پارامتر — «کوکی فعال» مخزن ماندگار (تازه‌ترینِ زنده‌ها؛ seed از
      // .env). مخزن خالی/همه-مرده → همین‌جا با پیام روشن رد می‌شود تا مودال
      // کوکی باز شود و کوکی تازه بگیرد (خواستهٔ مالک ۲۷-۲).
      const stored = activeStoreCookie();
      if (stored) {
        if (stored !== pascalConfig().cookie) setPascalCookie(stored);
      } else {
        const stats = storeStats();
        throw AppError.badRequest(
          stats.total > 0
            ? 'کوکی ذخیره‌شدهٔ باسکول دیگر کار نمی‌کند — کوکی تازه را در همین مودال بچسبانید؛ ذخیره می‌شود و برای همهٔ شماره‌های بعدی همین استفاده می‌شود'
            : 'کوکی باسکول ذخیره نشده است — کوکی مرورگرِ لاگین‌شده را در همین مودال بچسبانید؛ ذخیره می‌شود و برای همهٔ شماره‌های بعدی همین استفاده می‌شود',
          'BUSKOOL_COOKIE_MISSING',
        );
      }
    }
    const { cookie } = pascalConfig();
    if (!cookie) {
      throw AppError.badRequest(
        'کوکی پاسکال تنظیم نشده است — کوکی مرورگرِ لاگین‌شدهٔ باسکول را در مودال بچسبانید؛ ماندگار ذخیره می‌شود و برای همهٔ شماره‌های بعدی همین استفاده می‌شود',
        'BUSKOOL_COOKIE_MISSING',
      );
    }
    const budget = this.budgetInfo();
    if (budget.remaining <= 0) {
      throw AppError.badRequest(
        `سهمیهٔ ${budget.limit} شماره‌ای این کوکی پاسکال تمام شده (${budget.used} گرفته شده) — با «تنظیم کوکی» کوکیِ حساب دیگری بدهید (از همان مودال، بدون ری‌استارت) یا با لیست چندکوکی ادامه بدهید`,
        'BUSKOOL_BUDGET_EXHAUSTED',
      );
    }

    // ── گارد ۵ ثانیه بین گوشی‌گیری‌ها (۱-۱۲-۲ — قانون ۵ ثانیه‌ای باسکول):
    // کلیک‌های تندِ پشت‌سرهم (دکمهٔ «گرفتن موبایل» ردیف‌ها)، دابل‌کلیک و دو تب
    // دیگر نمی‌توانند فاصله را بشکنند — درخواست این‌جا صبر می‌کند تا ۵ ثانیه از
    // آخرین گوشی‌گیری گذشته باشد، بعد به پاسکال می‌رود ──
    const gapWait = this.lastPhoneFetchAt + PHONE_FETCH_MIN_GAP_MS - Date.now();
    if (gapWait > 0) await sleep(gapWait);
    this.lastPhoneFetchAt = Date.now();

    const attempts: string[] = [];

    // ── s_id اندپوینت قدیمی (myuser_id فروشنده) — زنجیرهٔ سه‌مرحله‌ای، همه
    // «بدون کوکی» تا ظرف کوکی برای POST گوشی‌گیری دست‌نخورده بماند (مثل
    // برنامهٔ قدیمی: اولین تماسِ همان POST) ──
    let sProfileId = Math.floor(input.sProfileId ?? 0);
    const pId = Math.floor(input.pId ?? 0);
    if (!sProfileId && pId > 0) {
      // (احیای ۲۷-۲) باسکول load_profile_by_user_name را حذف کرده (۴۰۴) و
      // مکانیزم قدیمی بی‌سید شده بود؛ ولی /get_product_by_id هنوز زنده و
      // کاملاً عمومی است — myuser_id همان s_id برنامهٔ قدیمی است و از خودِ
      // نمونه‌آگهیِ رکورد (sampleProductId) بدون کوکی درمی‌آید.
      const fromProduct = await fetchLegacySidFromProduct(pId);
      if (fromProduct > 0) {
        sProfileId = fromProduct;
        attempts.push('s_id از نمونه‌آگهی گرفته شد');
      } else {
        attempts.push(`s_id از نمونه‌آگهی درنیامد (p_id=${pId} — آگهی حذف/ناموجود؟)`);
      }
    }
    if (!sProfileId && input.bUserName) {
      // fallback قدیمی — اگر باسکول اندپوینت پروفایل را برگرداند
      try {
        const bkPub = new PascalClient(() => false);
        const profile = await bkPub.call<BkProfileResp>(
          '/load_profile_by_user_name',
          { user_name: input.bUserName },
          { noCookie: true },
        );
        sProfileId = Math.floor(profile?.profile?.myuser_id ?? 0);
      } catch (err) {
        this.logger.warn(`legacy s_id lookup failed: ${(err as Error).message}`);
      }
    }

    // ── روش ۱: اندپوینت قدیمی — مکانیزم اثبات‌شده از سرور ──
    if (sProfileId > 0 && pId > 0) {
      const r = await fetchSellerPhoneLegacy(sProfileId, pId);
      // مهر بعد از POST واقعی — فاصله از «پایان» سنجیده می‌شود (محافظه‌کار)
      this.lastPhoneFetchAt = Date.now();
      const summary = r.redirectLoc
        ? `${r.status} → ${r.redirectLoc}`
        : `${r.status}${r.code != null ? ` کد ${r.code}` : ''}${r.error && r.code == null ? ` (${r.error})` : ''}`;
      attempts.push(`اندپوینت قدیمی: ${summary}`);
      const phone1 = normalizePhone(phoneOf(r.data));
      if (phone1) {
        // موفقیت واقعی — کوکی زنده است؛ سشنِ چرخیده هم در مخزن ماندگار شود
        markStoreCookieResult(cookie, true, { freshCookie: currentPascalCookie() });
        this.consumeBudget();
        const saved = await this.savePendingPhone(input.bUserName, phone1);
        return { phone: phone1, budget: this.budgetInfo(), saved };
      }
      // شکست کوکی‌مرده (ریدایرکت لاگین/کد ۵) — همین کوکی دیگر «فعال» نشود
      if (r.redirectLoc?.includes('/login') || r.code === 5) {
        markStoreCookieResult(cookie, false, {
          deadReason: r.redirectLoc ? 'login-redirect' : 'code-5',
        });
      }
      if (r.code === 3) {
        // کد ۳ در برنامهٔ قدیمی = برای این فروشنده شماره‌ای آزاد نیست —
        // تلاش بیشتر جواب عوض نمی‌کند
        throw new BadRequestException(
          'پاسکول برای این فروشنده شماره‌ای نشان نمی‌دهد (کد ۳) — با کوکی یا زمان دیگر امتحان کنید',
        );
      }
      // کد ۵ (کوکی نامعتبر/سهمیه)، ریدایرکت و بقیه → روش ۲ هم امتحان می‌شود
    } else {
      attempts.push('اندپوینت قدیمی: شناسهٔ s_id/p_id در دسترس نبود');
    }

    // ── روش ۲: اندپوینت مرورگر — {user_id, client:"web"} + کوکی + CSRF ──
    const bk = new PascalClient(() => false);
    let resp: BkSellerPhoneResp | undefined;
    try {
      resp = await bk.call('/get-user-phone-number-for-the-seller', {
        user_id: Math.floor(input.sId),
        client: 'web',
      });
      // POST اندپوینت مرورگر هم رفت — فاصلهٔ بعدی از «پایان» همین POST
      this.lastPhoneFetchAt = Date.now();
    } catch (err) {
      // پیام تمیز و «دقیق» برای مالک (۲۲-۱۱) — هر علت جای خودش را می‌گوید؛
      // با AppError (کد پایدار) پرتاب می‌شود تا فیلتر مرکزی پیامِ بلند را
      // با «اطلاعات ارسالی معتبر نیست» جایگزین نکند (تلهٔ ۲۰۰ کاراکتر).
      // ۲۳-۱۱: پیام «خود-تشخیص» شد — هر دو تلاش + وضعیت کوکی + سنجش زنده.
      const e = err as Error & { status?: number; redirectLoc?: string };
      const raw = String(e?.message ?? err).replace(/^pascal \S+ failed:\s*/, '');
      if (
        (e?.redirectLoc ?? '').includes('/login') ||
        /^REDIRECT/.test(raw) ||
        raw.includes('HTML_RESPONSE')
      ) {
        // کوکی‌مرده — در مخزن ماندگار علامت بخورد تا «فعال» بعدی همان نباشد
        markStoreCookieResult(cookie, false, { deadReason: 'login-redirect' });
        // سنجهٔ IP خروجی برای خود-تشخیص پیام (۲۶-۱۲) — باسکول لاگین را به IP
        // گره زده؛ مالک باید IP فعلی سرور را در متن خطا ببیند تا کوکی را از همان IP بگیرد
        const egress = await this.probeEgressIp().catch(() => ({ ip: null as string | null }));
        // سنجش زندهٔ وضعیت سشن + نکته‌های کوکی + جمع‌بندی هر دو تلاش
        const authed = await pascalSessionLoggedIn();
        const hints = pascalCookieHints();
        const parts: string[] = [...attempts];
        parts.push(
          `اندپوینت مرورگر: ${e?.redirectLoc ? `ریدایرکت → ${e.redirectLoc}` : raw.slice(0, 80)}`,
        );
        parts.push(
          `کوکی: user_phone ${hints.hasRemember ? '✓' : '✗'}، user_password ${hints.hasRemember ? '✓' : '✗'}، laravel_session ${hints.hasSession ? '✓' : '✗'}`,
        );
        if (hints.decodedValuesFixed) {
          parts.push('مقدارهای رمزگشایی‌شده (کپی از پنل Cookies) شناسایی و خودکار درصدکد شد');
        }
        parts.push(
          `سنجش /api/user: ${authed === true ? 'لاگین شناخته شد' : authed === false ? 'مهمان (۴۰۱)' : 'خطای شبکه'}`,
        );
        parts.push(`IP خروجی بک‌اند: ${egress.ip ?? 'نامشخص'}`);
        if (authed === true) {
          parts.push(
            'سشن لاگین است ولی گوشی‌گیری ریدایرکت می‌خورد — احتمالاً پاسکول درخواست را از این IP/اثر انگشت قبول نمی‌کند؛ از همان ماشینی که لاگینیدید امتحان کنید',
          );
        }
        throw AppError.badRequest(
          `گرفتن شماره نشد — ریشهٔ تأییدشده (۲۶-۱۲): باسکول لاگین را به IP گره زده؛ کوکی فقط از همان IPای که در آن ساخته شده از سمت سرور کار می‌کند. IP خروجی بک‌اند الان: ${egress.ip ?? 'نامشخص'}. با مرورگر از همین IP (همان مسیر اینترنت سرور) به باسکول وارد شوید، بعد F12 → Network → Request Headers → کل مقدار cookie را در مودال بچسبانید؛ کوکی از IP دیگر (موبایل و…) از سرور جواب نمی‌دهد. ⚠️ از پنل Application→Cookies کپی نکنید — مقدارهایش رمزگشایی‌اند (خودکار اصلاح می‌شود). جزئیات: ${parts.join('؛ ')}`,
          'BUSKOOL_COOKIE_INVALID',
        );
      }
      if (e?.status === 419) {
        markStoreCookieResult(cookie, false, { deadReason: 'csrf-419' });
        throw AppError.badRequest(
          `پاسکول ۴۱۹ (توکن CSRF) داد — کوکی را در مودال تازه بچسبانید تا ماندگار ذخیره و همین کار دوباره امتحان شود (${attempts.join('؛ ')})`,
          'BUSKOOL_CSRF',
        );
      }
      if (e?.status === 401) {
        markStoreCookieResult(cookie, false, { deadReason: 'unauthorized-401' });
        throw AppError.badRequest(
          `پاسکول ۴۰۱ داد — کوکی لاگین معتبر نیست؛ کوکی تازه را در مودال بچسبانید تا ماندگار ذخیره و همین کار دوباره امتحان شود (${attempts.join('؛ ')})`,
          'BUSKOOL_UNAUTHORIZED',
        );
      }
      if (e?.status === 423) {
        throw AppError.badRequest(
          'پاسکول نمایش این شماره را فعلاً قفل کرده (۴۲۳) — معمولاً چون همین شماره تازه گرفته شده یا سهمیهٔ نمایش پر است؛ کمی بعد دوباره تلاش کنید',
          'BUSKOOL_LOCKED',
        );
      }
      if (e?.status === 403) {
        throw AppError.badRequest(
          'پاسکول درخواست را بلاک کرد (۴۰۳) — کمی صبر کنید و دوباره تلاش کنید',
          'BUSKOOL_BLOCKED',
        );
      }
      throw AppError.badRequest(
        `گرفتن شماره از پاسکول ناموفق بود: ${raw} (${attempts.join('؛ ')})`,
        'BUSKOOL_PHONE_FAILED',
      );
    }

    // کد فرانت خود پاسکول e.data.phone می‌خواند (chunks/1.js) — {phone}
    // مستقیم هم برای اطمینان پذیرفته است
    const phone = normalizePhone(phoneOf(resp));
    if (!phone) {
      throw new BadRequestException(
        `شماره‌ای در پاسخ پاسکول نبود (${attempts.join('؛ ')}) — پاسخ: ${JSON.stringify(resp).slice(0, 160)}`,
      );
    }

    // موفقیت — کوکی زنده است؛ سشنِ چرخیده هم در مخزن ماندگار شود
    markStoreCookieResult(cookie, true, { freshCookie: currentPascalCookie() });
    // مصرف بودجه — فقط شمارهٔ واقعاً بیرون‌آمده
    this.consumeBudget();
    const saved = await this.savePendingPhone(input.bUserName, phone);
    return { phone, budget: this.budgetInfo(), saved };
  }

  // ═══════════════════════════ آی‌پی عام خروجی (۱-۱۲) ═══════════════════════════

  /**
   * آی‌پی عامِ خروجی همین بک‌اند — همان IPای که باسکول می‌بیند (۱-۱۲ —
   * گرفتن گروهی چندکوکیه). باسکول اگر از یک IP بیشتر از یک کوکی ببیند همهٔ
   * شماره‌ها را بلاک می‌کند؛ فرانت قبل از رفتن روی کوکی بعدی با همین اندپوینت
   * می‌سنجه که IP تازه است و برای هیچ کوکی دیگری استفاده نشده. بک‌اند لوکال
   * = IP مودم/اینترنت خود مالک؛ تعویض مودم/ری‌استارت مودم همان چیزی است که
   * باید عوض شود.
   */
  async myIp(
    adminPhone: string,
  ): Promise<{ ip: string | null; error?: string }> {
    this.assertAdmin(adminPhone);
    return this.probeEgressIp();
  }

  /** سنجهٔ خام IP خروجی بدون گارد ادمین — پیام‌های خود-تشخیص گوشی‌گیری هم
   * همان را می‌گیرند تا مالک IP فعلی سرور را در متن خطا ببیند (۲۶-۱۲) */
  private async probeEgressIp(): Promise<{ ip: string | null; error?: string }> {
    const tries: Array<() => Promise<string | null>> = [
      async () => {
        const r = await fetch('https://api.ipify.org?format=json', {
          signal: AbortSignal.timeout(8_000),
        });
        return String((await r.json())?.ip ?? '');
      },
      async () => {
        const r = await fetch('https://ifconfig.me/ip', {
          headers: { 'User-Agent': 'curl/8.0' },
          signal: AbortSignal.timeout(8_000),
        });
        return (await r.text()).trim();
      },
      async () => {
        const r = await fetch('https://api.myip.com', {
          signal: AbortSignal.timeout(8_000),
        });
        return String((await r.json())?.ip ?? '');
      },
    ];
    const errors: string[] = [];
    for (const t of tries) {
      try {
        const ip = await t();
        if (ip && /^[0-9a-fA-F.:]{3,45}$/.test(ip)) return { ip };
      } catch (err) {
        errors.push((err as Error).message);
      }
    }
    return { ip: null, error: errors.join('؛ ') || 'هیچ سرویس آی‌پی جواب نداد' };
  }

  /** ذخیرهٔ شماره روی رکورد «در انتظار ایمپورت» — best-effort؛ شکستش گرفتن
   *  شماره را خراب نمی‌کند (فرانت شماره را دارد و با همان ایمپورت را شروع می‌کند) */
  private async savePendingPhone(bUserName: string | undefined, phone: string): Promise<boolean> {
    if (!bUserName) return false;
    try {
      const upd = await this.prisma.pendingImportUser.updateMany({
        where: { bUserName },
        data: { phone, phoneTakenAt: new Date() },
      });
      return upd.count > 0;
    } catch (err) {
      this.logger.warn(`pending phone-save failed: ${(err as Error).message}`);
      return false;
    }
  }

  /** ثبت دستی شمارهٔ موبایل روی رکورد «در انتظار ایمپورت» (خواستهٔ مالک
   *  ۲۴-۱۱): وقتی گرفتن خودکار از پاسکال به هر دلیلی نشد، شماره را مالک
   *  دستی از باسکول می‌گیرد و در مودال وارد می‌کند؛ اینجا اول در دیتابیس
   *  ذخیره می‌شود و بعد فرانت بلافاصله ایمپورت کامل را شروع می‌کند —
   *  بدون مصرف سهمیهٔ ۲۰تایی کوکی. */
  async setPendingPhone(
    adminPhone: string,
    input: { bUserName: string; phone: string },
  ): Promise<{ saved: boolean; phone: string; at: string }> {
    this.assertAdmin(adminPhone);
    const bUserName = (input.bUserName ?? '').trim().replace(/^@/, '');
    if (!bUserName) {
      throw AppError.badRequest('یوزرنیم پاسکال لازم است', 'PENDING_USER_REQUIRED');
    }
    const phone = normalizePhone(input.phone);
    if (!phone) {
      throw AppError.badRequest(
        'شمارهٔ موبایل معتبر نیست — ۱۱ رقم و با ۰۹ شروع شود (مثل ۰۹۱۲۳۴۵۶۷۸۹)؛ ارقام فارسی هم می‌نویسید خودکار تبدیل می‌شود',
        'PHONE_INVALID',
      );
    }
    const upd = await this.prisma.pendingImportUser.updateMany({
      where: { bUserName },
      data: { phone, phoneTakenAt: new Date() },
    });
    if (upd.count === 0) {
      throw AppError.badRequest(
        `رکورد «در انتظار ایمپورت» برای @${bUserName} پیدا نشد — شاید همین الان ایمپورت شده و از لیست خارج شده؛ لیست را تازه کنید`,
        'PENDING_NOT_FOUND',
      );
    }
    this.logger.log(`pending phone-set manual @${bUserName} (بدون مصرف سهمیهٔ کوکی)`);
    return { saved: true, phone, at: new Date().toISOString() };
  }

  // ═══════════════════════════ استخراج تک‌کاربر ═══════════════════════════

  /**
   * پیش‌ایمپورت یک یوزرنیم پاسکال (خواستهٔ مالک ۲۱-۱۱): اول چک دیتابیس با
   * bUserName (هویت پاسکالی، نه یوزرنیم آیمچ) — از قبل موجود = بدون هیچ تماس
   * با پاسکال «موجود» برمی‌گردد؛ غایب = شماره‌اش از پاسکال گرفته می‌شود تا
   * فرانت بلافاصله همان ایمپورت تک‌کاربرهٔ همیشگی را با شمارهٔ واقعی شروع کند.
   */
  async extractUser(
    adminPhone: string,
    input: { userName: string },
  ): Promise<{
    exists: boolean;
    phone?: string;
    budget?: PhoneBudgetInfo;
    imach?: { id: string; userName: string; bVerified: boolean };
    note?: string;
  }> {
    this.assertAdmin(adminPhone);
    const userName = input.userName.trim().replace(/^@/, '');
    if (!userName) throw new BadRequestException('یوزرنیم پاسکال را وارد کنید');

    // ۱) از قبل در آیمچ؟ — قبل از هر تماس با پاسکال (خواستهٔ مالک)
    const existing = await this.prisma.user.findFirst({
      where: { bUserName: userName },
      select: { id: true, userName: true, bVerified: true },
    });
    if (existing) {
      return {
        exists: true,
        imach: { id: existing.id, userName: existing.userName, bVerified: existing.bVerified },
        note: 'این کاربر از قبل در آیمچ است — شماره‌اش هم گرفته نمی‌شود',
      };
    }

    // ۲) پروفایل پاسکال — s_id (user_info.id) برای اندپوینت مرورگر و
    // myuser_id (profile.myuser_id) برای اندپوینت قدیمی گوشی‌گیری (۲۳-۱۱)
    const bk = new PascalClient(() => false);
    const profile = await bk.call<{
      user_info?: { id: number; user_name?: string };
      profile?: { myuser_id?: number } | null;
    }>('/load_profile_by_user_name', {
      user_name: userName,
    });
    const sId = profile?.user_info?.id;
    if (!sId || !profile?.user_info?.user_name) {
      throw new BadRequestException(`کاربر پاسکال @${userName} پیدا نشد`);
    }
    const sProfileId = profile?.profile?.myuser_id;

    // ۳) نمونه‌آگهی — سنجش «چیزی برای ایمپورت دارد» + p_id اندپوینت قدیمی
    // گوشی‌گیری (s_id + p_id همان مکانیزم برنامهٔ قدیمی؛ ۲۳-۱۱)
    const list = await bk.call<{ products?: { main: { id: number; myuser_id?: number } }[] }>('/get_product_list_by_user_name', {
      user_name: userName,
      status: 2,
      is_public: true,
      from_record_number: 0,
      to_record_number: 20,
    });
    const hasProduct = list?.products?.find((p) => p?.main?.id);
    if (!hasProduct) {
      throw new BadRequestException(`@${userName} آگهی عمومی ندارد — چیزی برای ایمپورت نیست`);
    }
    const samplePid = hasProduct.main.id;
    const sampleSid = hasProduct.main.myuser_id ?? sProfileId ?? 0;

    // ۴) شمارهٔ موبایل (با کوکی + بودجه) — سپس فرانت startSingle را می‌زند.
    // خطای کوکی/شبکه همان‌جا پیام دقیق می‌شود؛ بودجه فقط شمارهٔ واقعی مصرف می‌کند.
    // bUserName هم پاس می‌شود تا اگر همین کاربر در لیست «در انتظار ایمپورت»
    // هست، شماره‌اش روی رکوردش ذخیره شود (سهمیه دوباره مصرف نشود).
    const { phone, budget } = await this.fetchPhone(adminPhone, {
      sId,
      sProfileId: sampleSid || sProfileId,
      pId: samplePid,
      bUserName: userName,
    });
    return { exists: false, phone, budget };
  }
}
