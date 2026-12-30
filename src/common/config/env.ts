/**
 * پیکربندی محیط — یک‌بار در بوت لود و اعتبارسنجی می‌شود (fail-fast).
 * dotenv با override چون سندباکس/پلتفرم ممکن است DATABASE_URL پیش‌فرض داشته باشد.
 *
 * روی ورسل (سرورلس) فایل .env اصلاً لود نمی‌شود: متغیرهای ست‌شده در پنل
 * ورسل منبع حقیقت‌اند. اگر .env همراه باندل تابع بیاید و با override لود
 * شود، PORT پلتفرم را با PORT=4000 لوکال له می‌کند و تابع روی پورت اشتباه
 * listen می‌کند (FUNCTION_INVOCATION_FAILED).
 */
import dotenv from 'dotenv';
const isVercel = !!process.env.VERCEL;
if (!isVercel) dotenv.config({ path: '.env', override: true });

/** متغیرهای الزامی غایب — همه با هم جمع و یک‌بار گزارش می‌شوند */
const missingRequired: string[] = [];

function required(name: string, value: string | undefined, minLen = 1): string {
  if (!value || value.length < minLen) {
    missingRequired.push(name + (minLen > 1 ? ` (حداقل ${minLen} نویسه)` : ''));
    return '' as string;
  }
  return value;
}

function exitIfMissing(): void {
  if (!missingRequired.length) return;
  console.error('مگان: متغیرهای محیطی الزامی ست نشده‌اند:');
  for (const item of missingRequired) console.error(`  - ${item}`);
  if (isVercel) {
    console.error(
      'در ورسل این‌ها را در Settings → Environment Variables ست کنید (برای Production و Preview) و Redeploy بگیرید.',
    );
  } else {
    console.error('مقادیر را در فایل .env پروژه ست کنید.');
  }
  process.exit(1);
}

function num(name: string, value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    console.error(`Invalid environment: ${name} must be a number`);
    process.exit(1);
  }
  return parsed;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value === 'true' || value === '1';
}

/**
 * پروفایل اجرا — «کلید واحد» سوییچ لوکال/ابر (خواسته مالک: کار آفلاین):
 *   APP_PROFILE=local → دیتابیس مونگوی لوکال + ذخیرهٔ فایل روی دیسک ./uploads
 *                        (آدرس Atlas و کلیدهای آروان در .env نادیده گرفته می‌شوند)
 *   APP_PROFILE=cloud → رفتار کامل امروز: Atlas + آروان (پیش‌فرض)
 * مقادیر جایگزین لوکال با LOCAL_* قابل تنظیم‌اند؛ برای جزئیات docs/LOCAL-DEV.md.
 */
export type AppProfile = 'local' | 'cloud';
export const profile: AppProfile = process.env.APP_PROFILE === 'local' ? 'local' : 'cloud';
export const isLocalProfile = profile === 'local';

/**
 * در پروفایل local، DATABASE_URL ابری نادیده گرفته می‌شود و مونگوی لوکال
 * (پارس‌پک) وصل می‌شود؛ آدرس اطلس برای مهاجرت به ATLAS_SOURCE_URL منتقل
 * می‌شود (admin/atlas-transfer آن را می‌خواند) — سایت از این به بعد فقط
 * دیتای منتقل‌شدهٔ لوکال را می‌بیند (خواستهٔ مالک ۲۰-۱۲).
 */
function resolveDatabaseUrl(): string {
  if (isLocalProfile) {
    // مهاجرت: آدرس اطلس را حفظ کن تا atlas-transfer بتواند ادامه بدهد
    if (process.env.DATABASE_URL && process.env.DATABASE_URL !== localDbUrl()) {
      process.env.ATLAS_SOURCE_URL = process.env.ATLAS_SOURCE_URL || process.env.DATABASE_URL;
    }
    return process.env.LOCAL_DATABASE_URL || localDbUrl();
  }
  return required('DATABASE_URL', process.env.DATABASE_URL);
}

/** آدرس مونگوی لوکال پارس‌پک — PARS_MONGO_URL + PARS_MONGO_DB
 *  (با URL parse، نه regex — نسخهٔ regex می‌برید hostname را هم و آدرس
 *  غلط «mongodb://megan_online_db» می‌ساخت → Prisma هیچ‌وقت وصل نمی‌شد
 *  و لاگین ادمین در لودینگ می‌ماند؛ ۲۰-۱۲) */
function localDbUrl(): string {
  const db = process.env.PARS_MONGO_DB || 'megan_online_db';
  const raw = (process.env.PARS_MONGO_URL || 'mongodb://127.0.0.1:27017').trim();
  try {
    const u = new URL(raw);
    // بدون مسیر (یا فقط /) → نام دیتابیس را اضافه کن؛ مسیر هست → همان
    if (!u.pathname || u.pathname === '/') {
      u.pathname = `/${db}`;
      return u.toString().replace(/\/$/, '');
    }
    return raw.replace(/\/+$/, '');
  } catch {
    // آدرس غیراستاندارد — ساده بچسبان
    return `${raw.replace(/\/+$/, '')}/${db}`;
  }
}

const DATABASE_URL = resolveDatabaseUrl();
// مهم: Prisma از env("DATABASE_URL") مستقیمِِ process.env می‌خواند، نه از این
// آبجکت — مقدار مؤثر را برمی‌گردانیم تا سوییچ پروفایل به کلاینت Prisma هم
// برسد (در پروفایل cloud مقدار یکسان است و نوشتنش بی‌اثر است).
process.env.DATABASE_URL = DATABASE_URL;

export const env = Object.freeze({
  PORT: num('PORT', process.env.PORT, 4000),
  HOST: process.env.HOST || '0.0.0.0',
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL,
  JWT_SECRET: required('JWT_SECRET', process.env.JWT_SECRET, 16),
  /** «30d» | «15m» | «3600» — عمر توکن دسترسی. (۳۰-۱۲ بازنگری مالک —
   *  «لاگین تلگرامی»: با هر بیلد/ری‌استارت کسی نباید دوباره لاگین کند؛
   *  توکن دسترسی از این پس ۳۰ روز است و رفرشِ سُرخورد ۳۶۵ روزه پشتش است —
   *  کاربر تا خودش «خروج» نزند لاگین می‌ماند. ابطالِ فوری هم از طریق
   *  sessions_revoked_at و رفرش‌توکن‌های DB لحظه‌ای است (ری‌استارت بی‌اثر) */
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '30d',
  /** عمر رفرش‌توکن (روز) — با هر تمدید دوباره ۳۶۵ روز می‌شود (سُرخورد) */
  REFRESH_TOKEN_TTL_DAYS: num('REFRESH_TOKEN_TTL_DAYS', process.env.REFRESH_TOKEN_TTL_DAYS, 365),
  CORS_ORIGINS: process.env.CORS_ORIGINS || '*',
  // سندباکس/توسعه روشن؛ در پروداکشن به‌جز با opt-in صریح خاموش (B11)
  SWAGGER_ENABLED: bool(process.env.SWAGGER_ENABLED, process.env.NODE_ENV !== 'production'),
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || '',
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || '',
  VAPID_SUBJECT: process.env.VAPID_SUBJECT || 'mailto:support@imach.ir',
});

// بعد از ارزیابی کل آبجکت env — همهٔ required()ها اجرا شده‌اند؛ حالا اگر
// چیزی غایب بود با یک پیام جمع‌بندی‌شده خارج می‌شویم (نه اولین مورد).
exitIfMissing();

/**
 * کد ثابت OTP — تا وقتی پنل پیامکی نداریم (خواسته مالک: «فعلا کد 1234»).
 * مقدار غیرخالی → همیشه همان کد صادر می‌شود؛ با رسیدن پنل پیامک، این کلید را
 * از .env خالی/حذف کنید تا کد تصادفی ۴ رقمی واقعی صادر شود. هیچ جریان دیگری عوض نمی‌شود.
 */
export const OTP_FIXED_CODE = (process.env.OTP_FIXED_CODE || '').trim();

// ─── پنل ادمین (فاز A1 — جدایی کامل از احراز کاربر عادی) ────────────────────
export const adminEnv = Object.freeze({
  /** راز JWT ادمین — جدا از کاربران؛ خالی → از JWT_SECRET مشتق می‌شود */
  JWT_SECRET: process.env.ADMIN_JWT_SECRET || '',
  /** عمر توکن ادمین — کوتاه؛ بدون refresh، انقضا = ورود مجدد */
  JWT_EXPIRES_IN: process.env.ADMIN_JWT_EXPIRES_IN || '12h',
  /** بوت‌استرپ ادمین پیش‌فرض — فقط اگر وجود نداشته باشد ساخته می‌شود.
   * رمز اولیه فقط از env می‌آید؛ اگر ست نشده بود رمز تصادفی قوی تولید و
   * یک‌بار در لاگ بوت چاپ می‌شود. هیچ رمز پیش‌فرضی در کد نیست (رفع باگ ۴). */
  DEFAULT_USERNAME: process.env.ADMIN_DEFAULT_USERNAME || '',
  DEFAULT_PASSWORD: process.env.ADMIN_DEFAULT_PASSWORD || '',
});

/** راز مؤثر JWT ادمین — جدا از راز کاربران (حتی بدون env صریح) */
export function adminJwtSecret(): string {
  return adminEnv.JWT_SECRET || `${env.JWT_SECRET}:admin-scope`;
}

export const isProd = env.NODE_ENV === 'production';
export const isDev = !isProd;

/** «7d» → 604800 (ثانیه) — قالبی که @nestjs/jwt می‌فهمد */
export function jwtExpiresInSeconds(spec = env.JWT_EXPIRES_IN): number {
  const match = /^(\d+)\s*(s|m|h|d)?$/i.exec(spec.trim());
  if (!match) return 900; // پیش‌فرض امن: ۱۵ دقیقه
  const value = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  const mult = unit === 'm' ? 60 : unit === 'h' ? 3600 : unit === 'd' ? 86_400 : 1;
  return value * mult;
}

// ─── Storage (files) ─────────────────────────────────────────────────────────
// بایت‌ها روی object storage آروان (سازگار S3) زندگی می‌کنند؛ درایور local برای
// توسعه/خودمیزبانی — سوییچ با یک env، نه بازنویسی.
export const storage = Object.freeze({
  /** «arvan» (S3-compatible) | «local» (دیسک زیر UPLOAD_PATH)
 *  پروفایل local درایور را به «local» مجبور می‌کند (سوییچ آفلاین). */
  DRIVER: (() => {
    // روی ورسل دیسک تابع readonly است — درایور local هم آپلود را می‌شکست هم
    // سرو فایل را؛ اگر خواسته شده باشد با هشدار نادیده گرفته می‌شود.
    const wanted = isLocalProfile ? 'local' : process.env.STORAGE_DRIVER || 'arvan';
    if (isVercel && wanted === 'local') {
      console.warn('مگان: STORAGE_DRIVER=local روی ورسل پشتیبانی نمی‌شود (دیسک readonly) — درایور arvan اعمال شد.');
      return 'arvan';
    }
    return wanted;
  })(),
  MAX_FILE_SIZE: num('MAX_FILE_SIZE', process.env.MAX_FILE_SIZE, 5 * 1024 * 1024),
  /** فقط درایور local */
  UPLOAD_PATH: process.env.UPLOAD_PATH || './uploads',
  /**
   * پروفایل local: PUBLIC_BASE_URL (پشت پروکسی مثل https://imach.ir) یا
   * پیش‌فرض خود API — هم URLهای File و هم fastifyStatic از این پیروی می‌کنند.
   * کلاهک: در پروفایل local هم PUBLIC_BASE_URL صریح را بگذار (خواستهٔ
   * مالک ۲۰-۱۲: URLها روی سرور واقعی حل شوند).
   */
  PUBLIC_BASE_URL: isLocalProfile
    ? process.env.PUBLIC_BASE_URL || process.env.LOCAL_PUBLIC_BASE_URL || `http://localhost:${env.PORT}`
    : process.env.PUBLIC_BASE_URL || '',
  ARVAN_ENDPOINT: process.env.ARVAN_ENDPOINT || '',
  ARVAN_REGION: process.env.ARVAN_REGION || '',
  ARVAN_ACCESS_KEY: process.env.ARVAN_ACCESS_KEY || '',
  ARVAN_SECRET_KEY: process.env.ARVAN_SECRET_KEY || '',
  ARVAN_BUCKET_NAME: process.env.ARVAN_BUCKET_NAME || '',

  /**
   * آینهٔ لوکال درایور ابری (خواستهٔ مالک ۱۳-۱۱، سپس خاموش ۱۵-۱۱): هر بایت
   * که روی آروان می‌نشیند با همان کلید زیر UPLOAD_PATH هم کپی می‌شد. مالک
   * ۱۵-۱۱ خواست تصاویر اصلاً روی سیستمش ننشینند (سرعت + دیسک) — پیش‌فرض
   * خاموش؛ با STORAGE_MIRROR_LOCAL=true دوباره روشن می‌شود. روی ورسل هم
   * همیشه خاموش است (دیسک فقط-خواندنی). با واترمارکِ خاموش، نسخهٔ ابری
   * خودش «سورس تمیز» است — پس آینه دیگر نقشی هم ندارد.
   */
  MIRROR_LOCAL: bool(process.env.STORAGE_MIRROR_LOCAL, false),

  /**
   * (۳۰-۱۲) ذخیرهٔ دوگانه روی درایور local — هر بایت هم روی دیسک پارس‌پک
   * هم روی باکت آروان می‌نشیند: آروان «اصلِ» جریان آپلود است (تا موفق نشود
   * ثبت ادامه نمی‌یابد)؛ دیسک همان لحظه موازی نوشته می‌شود و هیچ تاخیری
   * اضافه نمی‌کند. پارس‌پک فقط بک‌آپ نیست — با سوییچ IMAGE_SOURCE فرانت
   * ممکن است روزی کامل به آن برگردیم؛ پس ردیف‌های تازه همیشه باید هر دو
   * نسخه را داشته باشند (خواستهٔ مالک ۳۰-۱۲). URLها از این پس نسبی
   * (/uploads/…) ذخیره می‌شوند تا سوییچر نمایش رویشان کار کند.
   * پیش‌فرض روشن (خاموش: STORAGE_DUAL_ARVAN=false)؛ در پروفایل local
   * (دستگاه توسعه/لوکال مالک) همیشه خاموش است — باکت آروان فقط پروداکشن.
   */
  DUAL_ARVAN: !isLocalProfile && bool(process.env.STORAGE_DUAL_ARVAN, true),

  /**
   * واترمارک تصاویر آگهی — پیش‌فرض خاموش (تصمیم مالک ۱۵-۱۱): «از این به
   * بعد واترمارک نگذاریم، بعداً اگر نیاز شد همه رو باهم واترمارک می‌کنیم» —
   * چون نام سایت هنوز قطعی نشده، واترمارکِ الان دوباره‌سازی می‌شد. برای
   * واترمارک‌کردن انبوه بعدی: scripts/watermark-product-images.mjs (اول از
   * همه نسخهٔ تمیز را به یک پیشوند خصوصی آروان کپی کنید). با
   * WATERMARK_ENABLED=true دوباره روشن می‌شود (ابر واترمارک‌دار، آینهٔ
   * لوکال تمیز — اگر آینه هم روشن باشد).
   */
  WATERMARK_ENABLED: bool(process.env.WATERMARK_ENABLED, false),
});

/** فایل‌های staged (relatedId=null) قدیمی‌تر از این — توسط reaper حذف می‌شوند. */
export const FILES_STAGING_TTL_DAYS = num('FILES_STAGING_TTL_DAYS', process.env.FILES_STAGING_TTL_DAYS, 7);

// ─── Wallet (B9) ─────────────────────────────────────────────────────────────
// کارت واریز کارت‌به‌کارت و مالکش — نمایشی در UI شارژ؛ با کارت واقعی فقط .env عوض می‌شود.
export const wallet = Object.freeze({
  CARD_NUMBER: process.env.WALLET_CARD_NUMBER || '6037-9975-1234-5678',
  CARD_OWNER: process.env.WALLET_CARD_OWNER || 'سعید یوسفی',
});

// ─── درگاه پرداخت آنلاین زیبال (IPG — پرداخت‌یار) ────────────────────────────
// روش اصلی پرداخت سایت (۱۷-۱۲): شارژ کیف پول + خرید بسته اشتراک.
// سندباکس: ZIBAL_SANDBOX=1 → مرچنت آزمایشی «zibal» (درگاه شبیه‌سازی).
// کد مرچنت از .env هم بازنویسی‌پذیر است تا تعویض درگاه بدون تغییر کد ممکن باشد.
export const zibal = Object.freeze({
  MERCHANT: process.env.ZIBAL_MERCHANT || '6b219e3455436f0c848c4cf3',
  SANDBOX: bool(process.env.ZIBAL_SANDBOX, false),
  /** دامنهٔ عمومی سایت — callbackUrl و ریدایرکت به صفحهٔ نتیجه */
  WEB_URL: (process.env.PUBLIC_WEB_URL ?? 'https://imach.ir').replace(/\/+$/, ''),
});

// ─── فرانت مگان‌وب + راز وبهوک ابطال کش (on-demand revalidation — ۲۲-۱۲) ────
// بعد از حذف/«عدم نمایش»/تغییر وضعیت آگهی، بک‌اند POST /api/revalidate فرانت
// را صدا می‌زند تا صفحهٔ عمومی همان آگهی بلافاصله تازه شود (رفع شکایت مالک:
// «آگهی حذف شده بود ولی انگار کش‌شده دوباره نمایش داده می‌شد»). پیش‌فرض‌ها
// بدون هیچ .envی روی سرور کار می‌کنند؛ با متغیرهای زیر قابل بازنویسی‌اند.
export const web = Object.freeze({
  URL: (process.env.PUBLIC_WEB_URL ?? 'https://imach.ir').replace(/\/+$/, ''),
  REVALIDATE_SECRET: process.env.REVALIDATE_SECRET ?? 'megan-revalidate',
});
