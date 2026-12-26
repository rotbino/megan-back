/**
 * کلاینت API عمومی پاسکال — تنها لایهٔ تماس ایمپورتر با buskool.com.
 *
 * اندپوینت‌ها (برگرفته از مهندسی معکوس app-live.js و chunks، ۱۲-۱۱):
 *   POST /load_profile_by_user_name        {user_name}
 *   POST /get_user_statistics_by_user_name {user_name}
 *   POST /get_user_last_confirmed_profile_photo {user_id}
 *   POST /profile/get-user-comments        {user_id}
 *   POST /get_product_list_by_user_name    {user_name, status:2, is_public:true,
 *                                           from_record_number, to_record_number}
 *   POST /get_product_by_id                {product_id}
 *
 * ادب شبکه (بازطراحی سرعت ۱۴-۱۱ — خواستهٔ مالک: سریع‌تر، بدون بلاک شدن):
 *   • به‌جای زنجیرهٔ ترتیبیِ «درخواست بعدی فقط بعد از پایان قبلی + ۵ ثانیه»،
 *     یک «گیت نرخ» سراسری: فاصلهٔ حداقلی بین «شروع» دو درخواست
 *     (BUSKOOL_DELAY_MS، پیش‌فرض ۵۰۰ms) + حداکثر BUSKOOL_CONCURRENCY
 *     درخواست هم‌زمان در پرواز (پیش‌فرض ۴). الگوی بار دقیقاً مثل یک
 *     مرورگر واقعی است که چند XHR موازی می‌زند — برای پاسکال هم عادی‌تر
 *     و هم چند برابر سریع‌تر از قبل است.
 *   • عقب‌نشینی تطبیقی: با اولین نشانهٔ محدودیت (HTTP 429/403) فاصلهٔ
 *     مؤثر به‌صورت نمایی زیاد می‌شود (تا ۱۰ برابر) و با هر موفقیت آرام
 *     به حالت عادی برمی‌گردد — یعنی هرگز «به‌انگازانه» به سرور فشار
 *     نمی‌آید و خودش را از بلاک خارج می‌کند.
 *   • retry با backoff خطی (۳ تلاش) مثل scripts/fetch-pascal-base-data.mjs.
 *   • کوکی اختیاری BUSKOOL_COOKIE — سنجش زندهٔ ۱۵-۱۱: قیمت‌ها و متنِ
 *     کامنت‌های confirmed=1 کاملاً عمومی‌اند و بدون هیچ کوکی‌ای برمی‌گردند؛
 *     فقط متنِ کامنت‌های confirmed=0 پشت سنجش لاگین است — کوکی «مهمان»
 *     پذیرفته می‌شود ولی چیزی باز نمی‌کند (GET /api/user → 401).
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { isNetworkError, waitForOnline } from './net-watch';

const API = 'https://www.buskool.com';
// همان UA مرورگر مالک (دمپ شبکه ۲۳-۱۱ — Edge 158) تا اثر انگشت درخواست‌های
// ما تا جای ممکن با مرورگر واقعی یکی باشد
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0';

// ─── هدرهای «مثل مرورگر» (۲۳-۱۱ — ریشه‌یابی خطای «کوکی لاگین نیست») ────────
// دمپ شبکهٔ خود مالک نشان داد مرورگر این هدرها را می‌فرستد؛ برای پاسکال
// (و WAF ابرآروان جلویش) هرچه شبیه‌تر، کمتر قابل تفکیک از مرورگر واقعی.
function browserHeaders(cookie: string): Record<string, string> {
  const h: Record<string, string> = {
    'User-Agent': UA,
    'Accept-Language': 'en-US,en;q=0.9,fa;q=0.8',
    'sec-ch-ua': '"Chromium";v="158", "Not.A/Brand";v="24", "Microsoft Edge";v="158"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-origin',
    Referer: `${API}/`,
  };
  if (cookie) h.Cookie = cookie;
  return h;
}

// ─── پاک‌سازی کوکی (۲۲-۱۱ — ریشه‌یابی خطای «کوکی لاگین نیست») ────────────────
//
// مقدار BUSKOOL_COOKIE ممکن است به‌صورت «هدر Cookie» درست باشد یا این‌که
// کاربر «Set-Cookie» پاسخ را کپی کرده باشد (با expires/Max-Age/path/httponly).
// جفت‌های اضافیِ Set-Cookie هدر Cookie را آلوده می‌کنند؛ این‌جا فقط جفت‌های
// name=value واقعی نگه داشته می‌شوند و مشخصات ذخیره‌شدن حذف می‌شوند.
// نکتهٔ حیاتی (کشف ۲۲-۱۱): مرورگرِ لاگین‌شده سه کوکی می‌فرستد —
//   user_phone + user_password (یادآور لاگین پاسکال — سشن مرده را زنده می‌کنند)
//   + laravel_session (فقط ۲ ساعت عمر)
// اگر فقط laravel_session تنظیم شود و ۲ ساعت بگذرد، پاسکال درخواست را به
// /login ریدایرکت می‌کند و برنامه خطای «کوکی لاگین نیست» می‌دهد؛ با جفتِ
// user_phone/user_password سشن خودش ترمیم می‌شود. کل هدر cookie مرورگر
// (فقط جفت‌های name=value) در BUSKOOL_COOKIE گذاشته شود.

const COOKIE_JUNK_NAMES = new Set([
  'expires',
  'max-age',
  'path',
  'domain',
  'samesite',
  'secure',
  'httponly',
  'priority',
  'partitioned',
  'comment',
  'version',
]);

/** نرمال‌سازی رمزگذاری «مقدار» کوکی (۲۳-۱۱ — یکی از ریشه‌های «کوکی لاگین نیست»).
 *
 * لاراول/سیمفونی مقدار کوکی را موقع Set-Cookie خام‌کد (rawurlencode) می‌کند —
 * یعنی روی سیم `user_phone=eyJ…%3D%3D` دیده می‌شود؛ PHP هم موقع خواندن
 * urldecode می‌کند و «+» خام را به فاصله تبدیل می‌کند. پس:
 *   • کپی از «هدر درخواست» (DevTools→Network→Request Headers): مقدار از قبل
 *     درصدکدشده است — دست‌نخورده می‌ماند (صرفاً + خامِ سرگردان هم کد می‌شود).
 *   • کپی از «پنل Cookies» (Application→Cookies / اینپکتور): مقدار رمزگشایی‌شده
 *     با + و = خامِ base64 است — PHP این + را فاصله می‌کند، رمزگشایی لاراول
 *     می‌شکند و سرور ما را «مهمان» می‌بیند → ۳۰۲ به /login → خطای همیشگی
 *     «کوکی لاگین نیست». این‌جا خودکار درصدکد می‌شود تا هر دو سبکِ کپی،
 *     دقیقاً همان چیزی بفرستند که مرورگر می‌فرستد.
 */
function canonicalCookieValue(v: string): string {
  if (!v) return v;
  if (/%[0-9A-Fa-f]{2}/.test(v)) return v.replace(/\+/g, '%2B');
  return v
    .replace(/%/g, '%25')
    .replace(/\+/g, '%2B')
    .replace(/=/g, '%3D')
    .replace(/;/g, '%3B');
}

/** نرمال‌سازی «کوکی چسبانده‌شده در پنل» — قبل از پاک‌سازی (۲۳-۱۱ عصر):
 *  کاربر کل هدر یا خط‌به‌خط کپی می‌کند:
 *    • پیشوند «Cookie:» ابتدای کار (کپی کامل هدر) حذف می‌شود
 *    • خط‌های شکسته/تب جداکنندهٔ جفت‌ها هستند (کپیِ هرکوکی-یک‌خط) → «؛»
 *    • فاصله‌های اضافهِ بین جفت‌ها هم «؛» می‌شوند (مقدارهای کوکی لاراول
 *      فاصله ندارند — بلافاصله بعد از مقدار، جفت بعدی می‌آید)
 */
function normalizePastedCookie(raw: string): string {
  return raw
    .replace(/^\s*cookie\s*:\s*/i, '')
    .replace(/[\r\n\t]+/g, ';')
    .replace(/\s*;\s*/g, ';')
    // فاصلهٔ بین جفت‌ها (کپی «هر کوکی یک خط») → «؛» — مقدار کوکی فاصله ندارد
    .replace(/\s+((?:user_phone|user_password|laravel_session|XSRF-TOKEN|remember_web_[\w_]+)\s*=)/gi, ';$1')
    .replace(/;{2,}/g, ';')
    .replace(/^;|;$/g, '')
    .trim();
}

/** پاک‌سازی رشتهٔ کوکی — جفت‌های name=value واقعی؛ حذف مشخصات Set-Cookie؛
 *  رمزگذاری مقدارها نرمال می‌شود (canonicalCookieValue بالا) */
export function sanitizePascalCookie(raw: string): string {
  return normalizePastedCookie(raw)
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((pair) => {
      const name = pair.split('=')[0].trim().toLowerCase();
      return !COOKIE_JUNK_NAMES.has(name);
    })
    .map((pair) => {
      const i = pair.indexOf('=');
      if (i <= 0) return pair;
      return `${pair.slice(0, i).trim()}=${canonicalCookieValue(pair.slice(i + 1).trim())}`;
    })
    .join('; ');
}

/** نکته‌های تشخیصی کوکی برای پیام‌های خطا — مقدارها هرگز لو داده نمی‌شوند.
 *  decodedValuesFixed یعنی env مقدارهای رمزگشایی‌شده (کپی از پنل Cookies) داشت
 *  که خودکار اصلاح شد. */
export function pascalCookieHints(): {
  hasRemember: boolean;
  hasSession: boolean;
  decodedValuesFixed: boolean;
} {
  const rawPairs = parsePairs((process.env.BUSKOOL_COOKIE ?? '').trim());
  const rem = `${rawPairs.get('user_phone') ?? ''}|${rawPairs.get('user_password') ?? ''}`;
  const decoded = /[+=]/.test(rem.replace(/%[0-9A-Fa-f]{2}/g, ''));
  const pairs = parsePairs(currentPascalCookie());
  return {
    hasRemember: pairs.has('user_phone') && pairs.has('user_password'),
    hasSession: pairs.has('laravel_session'),
    decodedValuesFixed: decoded,
  };
}

// ─── ظرف کوکی زنده (۲۳-۱۱ — ریشه‌یابی نهایی خطای «کوکی لاگین نیست») ─────────
//
// کشف کلیدی با دمپ شبکهٔ خود مالک: پاسخِ موفقِ گوشی‌گیری همیشه
// `Set-Cookie: laravel_session=<همان شناسه>; Max-Age=7200` می‌دهد — یعنی
// سشن پاسکال با هر درخواست «تمدید» می‌شود. مرورگر به همین دلیل هرگز از
// لاگین نمی‌افتد؛ ولی بک‌اند ما تا حالا کوکی را فقط از env می‌خواند و
// Set-Cookie پاسخ‌ها را دور می‌ریخت — پس سشن ۲ساعتهٔ کپی‌شده در BUSKOOL_COOKIE
// بعد از دو ساعت بی‌کاری می‌مُرد و خطای «کوکی لاگین نیست» می‌آمد.
//
// راه‌حل: BUSKOOL_COOKIE فقط «نقطهٔ شروع» ظرف است؛ از این به بعد Set-Cookie
// هر پاسخ پاسکال در ظرف پذیرفته می‌شود و درخواست‌های بعدی همان را می‌فرستند
// — دقیقاً مثل مرورگر. تا وقتی فاصلهٔ استفاده‌ها کمتر از ۲ ساعت باشد سشن
// زنده می‌ماند و دیگر لازم نیست کوکی تازه کپی شود.

interface PascalJar {
  /** مقدار env که این ظرف از آن ساخته شده — عوض شدن env یعنی ظرف تازه */
  env: string;
  /** کوکی جاری (جفت‌های name=value به‌ترتیب مرورگر: user_phone; user_password; laravel_session) */
  cookie: string;
}
let jar: PascalJar | null = null;

/** کوکی env پاک‌سازی‌شده — نقطهٔ شروع ظرف */
function envCookie(): string {
  return sanitizePascalCookie((process.env.BUSKOOL_COOKIE ?? '').trim());
}

/** کوکی جاری — BUSKOOL_COOKIE + هر Set-Cookie‌ای که پاسکال از این به بعد داده */
export function currentPascalCookie(): string {
  const env = envCookie();
  if (!jar || jar.env !== env) jar = { env, cookie: env };
  return jar.cookie;
}

// ─── ستِ ران‌تایمِ کوکی از پنل ادمین (۲۳-۱۱ عصر — خواستهٔ مالک: مودال) ───────
//
// به‌جای ویرایش .env + ری‌استارت، کوکی از UI می‌آید و:
//   ۱) همین لحظه در process.env.BUSKOOL_COOKIE می‌نشیند — چون ظرف کوکی
//      با هر فراخوانی env را می‌سنجه و «env ≠ jar.env» یعنی شروعِ تازه،
//      درخواست‌های بعدی بی‌ری‌استارت از کوکی تازه استفاده می‌کنند؛
//   ۲) در فایل .env پروژه هم ذخیره می‌شود تا بعد از ری‌استارت بماند
//      (فقط در اجرای لوکال — روی ورسل env پنل است و فایل نوشته نمی‌شود).
// probeهای کش‌شده (سشن/CSRF) با عوض‌شدن کوکی خودشان تازه می‌شوند.

/** ذخیرهٔ کوکی در .env — جابه‌جایی/افزودن خط BUSKOOL_COOKIE؛ مقدار تک‌خطیِ
 *  پاک‌سازی‌شده است پس قالب .env خراب نمی‌شود */
export function persistEnvCookie(cookie: string): boolean {
  if (!cookie) return false;
  try {
    const envPath = join(process.cwd(), '.env');
    if (!existsSync(envPath)) return false;
    const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
    const line = `BUSKOOL_COOKIE=${cookie}`;
    let found = false;
    const out = lines.map((l) => {
      if (/^\s*BUSKOOL_COOKIE\s*=/.test(l)) {
        found = true;
        return line;
      }
      return l;
    });
    if (!found) {
      // بعد از آخرین خط خالی/انتهای فایل — یک خط جدا با کامنت کوتاه
      out.push('', '# کوکی پاسکال — آخرین‌بار از مودال پنل آپدیت ذخیره شد', line);
    }
    writeFileSync(envPath, out.join('\n'), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/** ستِ کوکی تازه — از مودال پنل؛ خروجی: کوکی پاک‌شده + نکته‌های تشخیصی */
export function setPascalCookie(
  raw: string,
): { cookie: string; hints: { hasRemember: boolean; hasSession: boolean; decodedValuesFixed: boolean } } {
  const cookie = sanitizePascalCookie(raw ?? '');
  if (cookie) process.env.BUSKOOL_COOKIE = cookie;
  // ظرف قدیمی با env تازه در نخستین currentPascalCookie() دور ریخته می‌شود؛
  // برای اطمینان همین‌جا هم ریستش می‌کنیم (پروب‌ها با کوکی تازه تازه می‌شوند)
  jar = cookie ? { env: envCookie(), cookie } : null;
  return { cookie, hints: pascalCookieHints() };
}

/** کوکی را به جفت‌های name=value بشکن */
function parsePairs(cookie: string): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const pair of cookie.split(';').map((s) => s.trim()).filter(Boolean)) {
    const i = pair.indexOf('=');
    if (i > 0) pairs.set(pair.slice(0, i), pair.slice(i + 1));
  }
  return pairs;
}

/** کلید هویت کوکی برای بودجهٔ شماره‌ها — جفت‌های یادآور (user_phone/user_password)
 *  ثابت می‌مانند در حالی که laravel_session هر بار تمدید/عوض می‌شود؛ سهمیهٔ ۲۰
 *  شماره‌ای مالِ همین جفت‌های یادآور است، نه کل رشتهٔ کوکی */
export function pascalBudgetKey(): string {
  const pairs = parsePairs(currentPascalCookie());
  const key = `${pairs.get('user_phone') ?? ''}|${pairs.get('user_password') ?? ''}`;
  return key.trim() === '|' ? currentPascalCookie() : key;
}

// ─── مخزن ماندگار کوکی‌ها (۲۷-۱۲ — خواستهٔ مالک: «کوکی را در مودال بده،
// ذخیرش کن و برای شماره‌های بعدی هم از همان استفاده کن») ───────────────────
//
// تا اینجا کوکیِ مودال فقط در process.env + .env می‌نشست — یک عدد فعال و
// بی‌تاریخ. حالا کوکی‌های چسبانده‌شده از مودال در یک فایل JSON کنار .env
// (buskool-cookie-store.json) ماندگار می‌شوند با تاریخ/سلامت/شمارنده:
//   • هر کوکی با هویتِ جفت‌های یادآور (user_phone|user_password) یکتاست —
//     پیست دوبارهٔ همان حساب همان رکورد را زنده می‌کند (revive)، نه رکورد تازه
//   • s_id های laravel_session که پاسکول موقع موفقیت می‌چرخاند در رکورد
//     به‌روز می‌شوند — بعد از ری‌استارت هم سشنِ تازه در دسترس است
//   • شکستِ «کوکی مرده» (ریدایرکت لاگین/کد ۵/۴۰۱/۴۱۹) همان رکورد را dead
//     می‌کند؛ انتخاب فعال خودکار اولین کوکی زنده است
//   • فایل فقط روی سرور (سمت بک‌اند) است — مقدار کوکی هرگز به مرورگر عمومی
//     نشت نمی‌کند؛ صفحهٔ آپدیت همان‌طور کوکی‌هایش را جداگانه از روت محافظت‌شده
//     می‌گیرد.

export interface StoredPascalCookie {
  /** هویت — user_phone|user_password (یا کل رشته وقتی یادآور ندارد) */
  id: string;
  /** آخرین مقدار کامل کوکی — با چرخش سشن به‌روز می‌شود */
  cookie: string;
  addedAt: string;
  /** شمارهٔ ادمینی که از مودال چسباند — خالی یعنی seed از .env */
  addedBy?: string;
  lastUsedAt?: string;
  lastOkAt?: string;
  okCount: number;
  failCount: number;
  /** true = ریدایرکت لاگین/کد ۵/۴۰۱ گرفته — تا پیست دوباره انتخاب نمی‌شود */
  dead: boolean;
  deadAt?: string;
  deadReason?: string;
}

interface PascalStoreFile {
  cookies: StoredPascalCookie[];
}

/** مسیر مخزن — همان پوشهٔ .env (cwd پروسه) */
const STORE_PATH = join(process.cwd(), 'buskool-cookie-store.json');
const STORE_MAX = 20;

function cookieIdentity(cookie: string): string {
  const pairs = parsePairs(cookie);
  const key = `${pairs.get('user_phone') ?? ''}|${pairs.get('user_password') ?? ''}`;
  return key.trim() === '|' ? cookie.trim() : key;
}

function loadStore(): PascalStoreFile {
  try {
    if (!existsSync(STORE_PATH)) return { cookies: [] };
    const raw = JSON.parse(readFileSync(STORE_PATH, 'utf8')) as PascalStoreFile;
    return Array.isArray(raw?.cookies) ? raw : { cookies: [] };
  } catch {
    return { cookies: [] };
  }
}

function saveStore(file: PascalStoreFile): boolean {
  try {
    writeFileSync(STORE_PATH, JSON.stringify(file, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/** seed — اولین بار که مخزن لازم شد، کوکی .env موجود به‌عنوان رکورد نخست
 *  ثبت می‌شود تا «کوکی فعال» همیشه یک منبع داشته باشد */
function seedStoreFromEnv(): void {
  const env = envCookie();
  if (!env) return;
  const store = loadStore();
  if (store.cookies.some((c) => c.id === cookieIdentity(env))) return;
  store.cookies.unshift({
    id: cookieIdentity(env),
    cookie: env,
    addedAt: new Date().toISOString(),
    addedBy: undefined,
    okCount: 0,
    failCount: 0,
    dead: false,
  });
  saveStore(store);
}

/** افزودن/زنده‌کردن یک کوکی در مخزن — پیستِ دوبارهٔ همان حساب همان رکورد را
 *  به‌روز و زنده می‌کند (سشنِ تازه + رفع dead). خروجی: رکورد نهایی */
export function upsertStoreCookie(
  cookie: string,
  opts?: { addedBy?: string; dead?: boolean; deadReason?: string },
): StoredPascalCookie | null {
  const clean = sanitizePascalCookie(cookie ?? '');
  if (!clean) return null;
  const id = cookieIdentity(clean);
  const now = new Date().toISOString();
  const store = loadStore();
  const existing = store.cookies.find((c) => c.id === id);
  let entry: StoredPascalCookie;
  if (existing) {
    // سشن چرخیده یا کوکی تازه پیست شده — مقدار به‌روز، dead برداشته می‌شود
    existing.cookie = clean;
    existing.dead = opts?.dead ?? false;
    existing.deadReason = existing.dead ? opts?.deadReason : undefined;
    existing.deadAt = existing.dead ? now : undefined;
    if (opts?.addedBy) existing.addedBy = opts.addedBy;
    entry = existing;
  } else {
    entry = {
      id,
      cookie: clean,
      addedAt: now,
      addedBy: opts?.addedBy,
      okCount: 0,
      failCount: 0,
      dead: opts?.dead ?? false,
      deadReason: opts?.dead ? opts.deadReason : undefined,
      deadAt: opts?.dead ? now : undefined,
    };
    store.cookies.unshift(entry);
    // سقف — قدیمی‌ترین‌ها (مرده‌ها اول) حذف می‌شوند
    if (store.cookies.length > STORE_MAX) {
      store.cookies = store.cookies
        .slice()
        .sort((a, b) => Number(a.dead) - Number(b.dead) || (a.addedAt < b.addedAt ? 1 : -1))
        .slice(0, STORE_MAX);
    }
  }
  saveStore(store);
  return entry;
}

/** کوکی فعال مخزن — تازه‌ترینِ زنده‌ها؛ خالی یعنی هیچ کوکی سالمی نیست */
export function activeStoreCookie(): string | null {
  seedStoreFromEnv();
  const live = loadStore().cookies.filter((c) => !c.dead && c.cookie);
  if (!live.length) return null;
  live.sort((a, b) => (a.addedAt > b.addedAt ? -1 : 1));
  return live[0].cookie;
}

/** همهٔ کوکی‌های زندهٔ مخزن — تازه‌اول (برای چرخش چندکوکیه) */
export function liveStoreCookies(): string[] {
  seedStoreFromEnv();
  return loadStore()
    .cookies.filter((c) => !c.dead && c.cookie)
    .sort((a, b) => (a.addedAt > b.addedAt ? -1 : 1))
    .map((c) => c.cookie);
}

/** وضعیت مخزن برای پیام‌های خطا — total>0 && live===0 یعنی «کوکی هست ولی مرده» */
export function storeStats(): { total: number; live: number; dead: number } {
  seedStoreFromEnv();
  const cookies = loadStore().cookies;
  const dead = cookies.filter((c) => c.dead).length;
  return { total: cookies.length, live: cookies.length - dead, dead };
}

/** نتیجهٔ واقعی استفاده از یک کوکی را ثبت کن — ok مقدارِ (شاید چرخیدهٔ)
 *  ظرف را هم در رکورد به‌روز می‌کند؛ شکستِ کوکی‌مرده رکورد را dead می‌کند.
 *  freshCookie یعنی مقدار زندهٔ فعلی ظرف (بعد از adoptSetCookie). */
export function markStoreCookieResult(
  cookie: string,
  ok: boolean,
  opts?: { freshCookie?: string; deadReason?: string },
): void {
  const id = cookieIdentity(cookie);
  const store = loadStore();
  const entry = store.cookies.find((c) => c.id === id);
  if (!entry) return; // کوکیِ بدون رکورد (env قدیمی/پارامتری) — چیزی برای ثبت نیست
  const now = new Date().toISOString();
  entry.lastUsedAt = now;
  if (ok) {
    entry.okCount++;
    entry.lastOkAt = now;
    entry.dead = false;
    entry.deadReason = undefined;
    entry.deadAt = undefined;
    // سشنِ چرخیده (laravel_session تازه) در رکورد ماندگار شود
    const fresh = opts?.freshCookie ? sanitizePascalCookie(opts.freshCookie) : '';
    if (fresh && cookieIdentity(fresh) === id) entry.cookie = fresh;
  } else {
    entry.failCount++;
    entry.dead = true;
    entry.deadAt = now;
    entry.deadReason = opts?.deadReason ?? 'login-redirect';
  }
  saveStore(store);
}

/** پذیرش Set-Cookie پاسخ در ظرف — مثل مرورگر: کوکی laravel_session تازه جای
 *  قدیمی را می‌گیرد؛ مقدار «deleted» یعنی حذف کوکی. */
function adoptSetCookie(res: Response): void {
  const raws: string[] =
    (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  if (!raws.length) return;
  const pairs = parsePairs(currentPascalCookie());
  let changed = false;
  for (const sc of raws) {
    // فقط جفت اولِ هر Set-Cookie (بقیهٔ مشخصات ذخیره‌شدن‌اند)
    const first = sc.split(';')[0].trim();
    const i = first.indexOf('=');
    if (i <= 0) continue;
    const name = first.slice(0, i).trim();
    if (COOKIE_JUNK_NAMES.has(name.toLowerCase())) continue;
    const value = first.slice(i + 1).trim();
    if (!value || value === 'deleted') {
      if (pairs.delete(name)) changed = true;
      continue;
    }
    if (pairs.get(name) !== value) {
      pairs.set(name, value);
      changed = true;
    }
  }
  if (changed && jar) {
    jar = { env: jar.env, cookie: [...pairs.entries()].map(([k, v]) => `${k}=${v}`).join('; ') };
  }
}

/** محدودهٔ مجاز فاصلهٔ شروع درخواست‌ها — حتی اگر env مقدار بزرگ‌تر بدهد
 *  (مثل BUSKOOL_DELAY_MS=5000 قدیمی)، سقف ۱۲۰۰ms اعمال می‌شود تا سرعت
 *  پیش‌فرض پروژه همیشه برقرار بماند. */
const GAP_MIN_MS = 200;
const GAP_MAX_MS = 1200;
const GAP_DEFAULT_MS = 500;
/** سقف هم‌زمانی درخواست‌های در پرواز به پاسکال */
const CONCURRENCY_DEFAULT = 4;
const CONCURRENCY_MAX = 8;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function pascalConfig() {
  const raw = Number(process.env.BUSKOOL_DELAY_MS ?? GAP_DEFAULT_MS);
  const gap = Number.isFinite(raw) ? raw : GAP_DEFAULT_MS;
  const rawC = Number(process.env.BUSKOOL_CONCURRENCY ?? CONCURRENCY_DEFAULT);
  const concurrency = Number.isFinite(rawC) ? rawC : CONCURRENCY_DEFAULT;
  return {
    // فاصلهٔ حداقلی بین «شروع» دو درخواست — نه انتظار برای پایان قبلی
    delayMs: Math.min(Math.max(gap, GAP_MIN_MS), GAP_MAX_MS),
    concurrency: Math.min(Math.max(Math.floor(concurrency), 1), CONCURRENCY_MAX),
    // کوکی زندهٔ ظرف — Set-Cookie‌های پاسخ پاسکال در آن پذیرفته می‌شود (۲۳-۱۱);
    // BUSKOOL_COOKIE که عوض شود ظرف از همان مقدار تازه شروع می‌شود
    cookie: currentPascalCookie(),
  };
}

// ─── عقب‌نشینی تطبیقی (ماژول-سطح؛ سرور زنده/گرم بین جاب‌ها حفظ می‌شود) ────────

/** ضریب ادب جاری — ۱ یعنی سرعت عادی؛ با 429/403 نمایی بالا می‌رود (تا ۱۰)
 *  و با هر پاسخ موفق آرام (۰٫۸۵×) برمی‌گردد. */
let pacePenalty = 1;
const PENALTY_MAX = 10;
const EFFECTIVE_GAP_MAX_MS = 12_000;

function effectiveGapMs(): number {
  const { delayMs } = pascalConfig();
  return Math.min(Math.round(delayMs * pacePenalty), EFFECTIVE_GAP_MAX_MS);
}

/** وضعیت گام فعلی — برای ping و مشاهدهٔ زندهٔ رفتار ایمپورتر */
export function pascalPace() {
  const { delayMs, concurrency } = pascalConfig();
  return {
    gapMs: delayMs,
    effectiveGapMs: effectiveGapMs(),
    concurrency,
    penalty: Math.round(pacePenalty * 100) / 100,
  };
}

// ─── توکن CSRF پاسکال (۲۲-۱۱؛ نوسازی ظرف کوکی ۲۳-۱۱) ─────────────────────
//
// مرورگرِ واقعی روی POSTهای پاسکال هدر x-csrf-token را می‌فرستد (از متاتگ
// <meta name="csrf-token"> صفحات، وابسته به سشن). اگر فرستاده نشود لاراول
// می‌تواند 419 بدهد.
//
// ⚠️ باگ قبلی (کشف ۲۳-۱۱): اگر laravel_sessionِ env مُرده باشد، سرور موقع
// این GET یک سشن «تازه» می‌سازد و توکنِ همان سشنِ تازه را در صفحه می‌گذارد —
// ولی ما هنوز کوکیِ سشنِ مرده را می‌فرستادیم → توکن به سشنِ دیگری تعلق داشت
// و POST همیشه شکست می‌خورد. حالا Set-Cookie همین پاسخ در ظرف پذیرفته می‌شود
// و اگر سشن عوض شد، صفحه یک بار دیگر با کوکی تازه خوانده می‌شود تا توکنِ
 // همان سشنی باشد که واقعاً می‌فرستیم.

let csrfProbe: { cookie: string; p: Promise<string | null> } | null = null;

/** توکن CSRF برای کوکی جاری — null یعنی نتوانستیم بگیریم (بدون پرتاب؛
 *  POSTها بدون توکن هم امتحان می‌شوند) */
export function pascalCsrfToken(): Promise<string | null> {
  const cookie = currentPascalCookie();
  if (!cookie) return Promise.resolve(null);
  if (csrfProbe?.cookie === cookie) return csrfProbe.p;
  const p = (async (): Promise<string | null> => {
    try {
      // تا دو hop: اگر سشنِ کوکی مُرده بود، hop اول Set-Cookie سشن تازه می‌دهد
      // و hop دوم توکنِ همان سشن تازه را از صفحه می‌خواند
      for (let hop = 0; hop < 2; hop++) {
        const res = await fetch(`${API}/`, {
          headers: {
            ...browserHeaders(currentPascalCookie()),
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
          signal: AbortSignal.timeout(10_000),
          redirect: 'manual',
        });
        adoptSetCookie(res);
        if (res.status !== 200) return null;
        const html = await res.text();
        const m = html.match(/<meta[^>]+name=["']csrf-token["'][^>]+content=["']([^"']+)["']/i);
        const token = m?.[1] ?? null;
        // سشن حین این GET عوض شد؟ توکنِ سشنِ تازه را بخوان (hop بعدی)
        if (hop === 0 && token && currentPascalCookie() !== cookie) continue;
        return token;
      }
      return null;
    } catch {
      return null;
    }
  })();
  csrfProbe = { cookie, p };
  return p;
}

// ─── سلامت سشن: اصلاً لاگین است؟ (کشف ۱۵-۱۱) ─────────────────────────────
//
// کوکیِ «مهمان» هم از سمت پاسکال پذیرفته می‌شود (همان id با انقضای تمدیدشده
// برمی‌گردد) ولی هیچ چیزی را باز نمی‌کند — متن کامنت‌های confirmed=0 هم
// null می‌ماند و already_liked هم null است. سنجش قطعی: GET /api/user —
// سشن لاگین‌شده 200 می‌گیرد، مهمان 401 Unauthenticated.
//
// کش ماژول-سطح با کلیدِ مقدار کوکی: کوکی فقط با ری‌استارت عوض می‌شود، پس
// در عمل یک تماس در عمر پروسه (+ تلاش مجدد فقط اگر شبکه خطا داد).

let sessionProbe: { cookie: string; p: Promise<boolean | null> } | null = null;

/** آیا کوکی تنظیم‌شده سشنِ لاگین‌شده است؟
 *  true = لاگین، false = مهمان/بی‌اثر، null = کوکی خالی یا خطای شبکه
 *  فقط نتیجهٔ مثابت کش می‌شود (۲۳-۱۱): سشنِ «مهمان» بعد از گرم‌کردن می‌تواند
 *  لاگین شود، پس دفعهٔ بعد دوباره سنجیده می‌شود. */
export async function pascalSessionLoggedIn(): Promise<boolean | null> {
  const cookie = currentPascalCookie();
  if (!cookie) return false;
  if (sessionProbe?.cookie === cookie && (await sessionProbe.p) === true) return true;
  const p = (async (): Promise<boolean | null> => {
    try {
      const res = await fetch(`${API}/api/user`, {
        headers: {
          ...browserHeaders(currentPascalCookie()),
          'X-Requested-With': 'XMLHttpRequest',
          Accept: 'application/json, text/plain, */*',
        },
        signal: AbortSignal.timeout(10_000),
      });
      return res.status !== 401;
    } catch {
      return null;
    }
  })();
  sessionProbe = { cookie, p };
  return p;
}

// ─── گرم‌کردن سشن (۲۳-۱۱ — ریشه‌یابی نهایی «کوکی لاگین نیست») ─────────────
//
// وقتی POST ریدایرکت به /login داد (سشن مُرده/مهمان)، مثل مرورگر یک GET
// صفحهٔ اصلی با ریدایرکت‌های دنبال‌شده می‌زنیم: هر Set-Cookie مسیر (از جمله
// سشن تازهٔ سمت سرور و لاگین مجدد با جفت‌های یادآور، اگر سرور چنین کند)
// در ظرف پذیرفته می‌شود. آخر وضعیت لاگین با /api/user سنجیده و برمی‌گردد.
async function pascalWarmUp(): Promise<boolean> {
  let url = `${API}/`;
  for (let hop = 0; hop < 4; hop++) {
    try {
      const res = await fetch(url, {
        headers: {
          ...browserHeaders(currentPascalCookie()),
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(10_000),
        redirect: 'manual',
      });
      adoptSetCookie(res);
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) break;
        url = new URL(loc, url).toString();
        continue;
      }
      break;
    } catch {
      break;
    }
  }
  sessionProbe = null; // نتیجهٔ تازه بسنجیم
  return (await pascalSessionLoggedIn()) === true;
}

// ─── گیت نرخ سراسری ─────────────────────────────────────────────────────────
//
// تضمین می‌کند: (۱) بین «شروع» دو درخواست حداقل فاصلهٔ مؤثر فاصله باشد،
// (۲) هم‌زمان حداکثر N درخواست در پرواز باشد. برخلاف زنجیرهٔ قبلی،
// انتظارِ شبکهٔ درخواست‌های قبلی جلوی شروعِ بعدی‌ها را نمی‌گیرد.

class PaceGate {
  private active = 0;
  private nextStart = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly waiters: Array<() => void> = [];

  private tryStart(): boolean {
    const { concurrency } = pascalConfig();
    if (this.active >= concurrency) return false;
    const now = Date.now();
    if (now < this.nextStart) return false;
    this.nextStart = now + effectiveGapMs();
    this.active++;
    return true;
  }

  private pump(): void {
    while (this.waiters.length && this.tryStart()) this.waiters.shift()!();
    // اگر منتظرِ فاصلهٔ زمانی هستیم، تایمر بگذار (در محیط serverlessِ فریز-و-ادامه
    // هم درست کار می‌کند — تایمنِ گذشته بلافاصله بعد از thaw فایر می‌شود)
    if (this.waiters.length && !this.timer) {
      const wait = Math.max(5, this.nextStart - Date.now() + 5);
      this.timer = setTimeout(() => {
        this.timer = null;
        this.pump();
      }, wait);
    }
  }

  async acquire(): Promise<void> {
    if (this.tryStart()) return;
    await new Promise<void>((resolve) => {
      this.waiters.push(resolve);
      this.pump();
    });
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    this.pump();
  }
}

/** گیت مشترک همهٔ جاب‌ها — ایمپورتر تک‌جاب است، پس یک صف واحد کافی است */
const gate = new PaceGate();

/** پنجرهٔ «آنلاین-ولی-پاسکال-جواب-نمی‌دهد» برای هر تماس API — در قطعی
 *  واقعی مصرف نمی‌شود (سنجش شبکه خودش می‌ایستد)؛ اگر پاسکال پس از این
 *  مدت هنوز خطای شبکه‌ای بدهد، خطا به لایهٔ کاربر می‌رود که خودش بازتلاش
 *  می‌کند (withNetRetry) و در نهایت سیاست خطای رکورد (importer.service) تصمیم می‌گیرد. */
const CALL_NET_WINDOW_MS = 10 * 60_000;

/** خطای «قطعی همین تماس» — تکرار همان درخواست با همان بدنه جواب نمی‌دهد:
 *  ۴xx رکوردی (400/404/… — جز 429/403 که علامت محدودیت‌اند و عقب‌نشینی می‌گیرند)
 *  یا پاسخ HTML نیازمند کوکی. سیاست خطای رکورد در importer.service این‌ها را
 *  ذخیره و رد می‌کند؛ بازتلاش بی‌فایده فقط وقت جاب را می‌سوزاند. */
function fatalCallError(message: string): Error {
  return Object.assign(new Error(message), { fatalCall: true });
}

export class PascalClient {
  /** آخرین مهر یک درخواست موفق — برای گزارش تعداد تماس با پاسکال */
  public requests = 0;
  private readonly stop: () => boolean;

  constructor(stop: () => boolean) {
    this.stop = stop;
  }

  /** درخواست با گیت نرخ — پیش از هر تلاش توقف جاب بررسی و فاصلهٔ ادب رعایت می‌شود.
   *
   * قطعی اینترنت (۱۵-۱۱ شب): خطای شبکه‌ای (DNS/سوکت/تایم‌اوت) جزو شکست‌های
   * حساب‌شده نیست — درخواست همان‌جا نگه داشته می‌شود، هر ۵ ثانیه اتصال سنجیده
   *  می‌شود و به‌محض وصل شدن همان درخواست ادامه می‌یابد. خطاهای گذرا (5xx و
   *  محدودیت 429/403) با backoff تا ۳ بار تلاش می‌شوند؛ 4xx رکوردی و پاسخ HTML
   *  همان‌جا تمام می‌شوند (fatalCall) تا سیاست خطای رکورد درباره‌شان تصمیم بگیرد. */
  /** opts.noCookie (۲۱-۱۱): درخواست بدون کوکی — لیست عمومی جدیدترین‌ها با
   * کوکی شخصی‌سازی می‌شود (هماهنگ با فعالیت صاحب کوکی) و دیگر آخرین آگهی‌های
   * واقعی سایت نیست — برای آپدیت قیمت‌ها حتماً باید بدون کوکی برود. */
  async call<T>(path: string, body: Record<string, unknown>, opts?: { noCookie?: boolean }): Promise<T> {
    let lastErr: unknown;
    let hardFails = 0; // شکست‌های غیرشبکه‌ای (HTTP 4xx/5xx، HTML، …)
    let firstNetErrAt = 0; // شروع پنجرهٔ شبکه‌ای همین تماس
    let sessionRepairTried = false; // ترمیم سشن (گرم‌کردن + تلاش مجدد) فقط یک بار در هر تماس

    for (;;) {
      if (this.stop()) throw new Error('JOB_STOPPED');
      await gate.acquire();
      let released = false;
      let netErr = false;
      try {
        const headers: Record<string, string> = {
          // مثل مرورگر خود مالک (دمپ ۲۳-۱۱): charset در Content-Type هم یکی
          'Content-Type': 'application/json;charset=UTF-8',
          ...browserHeaders(''),
          'X-Requested-With': 'XMLHttpRequest',
          Accept: 'application/json, text/plain, */*',
          Origin: API,
        };
        // کوکی فقط وقتی خواسته شده (پیش‌فرض) — لیست عمومی جدیدترین‌ها باید
        // بدون کوکی برود تا شخصی‌سازی‌شدهٔ صاحب کوکی نیاید (۲۱-۱۱)
        const cookie = currentPascalCookie();
        const sentCookie = !!cookie && !opts?.noCookie;
        if (sentCookie) {
          headers.Cookie = cookie;
          // هدر x-csrf-token مثل مرورگر واقعی (۲۲-۱۱) — POSTهای لاراول بدون
          // آن 419 می‌گیرند؛ توکن از متاتگ csrf-token صفحهٔ پاسکال با همین کوکی
          const csrf = await pascalCsrfToken();
          if (csrf) headers['x-csrf-token'] = csrf;
        }

        const res = await fetch(`${API}${path}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30_000),
          // ریدایرکت دنبال نمی‌شود (۲۲-۱۱) — با کوکی مرده پاسکال ۳۰۲ به
          // /login می‌دهد؛ دنبال‌کردنش فقط صفحهٔ HTML لاگین می‌آورد و علت
          // واقعی (ریدایرکت سشن) پنهان می‌شود
          redirect: 'manual',
        });
        // Set-Cookie پاسخ در ظرف پذیرفته می‌شود (۲۳-۱۱) — سشن پاسکال با هر
        // درخواست تمدید می‌شود؛ مثل مرورگر همان تمدیدشده را نگه می‌داریم
        adoptSetCookie(res);
        // ریدایرکت = سشن/کوکی قبول نشد (معمولاً ۳۰۲ به /login). اگر کوکی
        // فرستاده‌ایم و هنوز ترمیم نکرده‌ایم: مثل مرورگر سشن را «گرم» می‌کنیم
        // (GET صفحهٔ اصلی + پذیرش Set-Cookie) و اگر لاگین برگشت، همین POST
        // یک بار دیگر با سشن تازه امتحان می‌شود (۲۳-۱۱)
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get('location') ?? '';
          if (sentCookie && !sessionRepairTried && (loc.includes('/login') || loc === '')) {
            sessionRepairTried = true;
            const authed = await pascalWarmUp();
            if (authed) {
              csrfProbe = null; // توکنِ سشنِ تازه
              continue; // همان درخواست با سشن تازه
            }
          }
          throw Object.assign(
            new Error(`REDIRECT ${res.status} → ${loc || '?'} on ${path}`),
            { fatalCall: true, redirectLoc: loc },
          );
        }
        if (res.status === 429 || res.status === 403) {
          // نشانهٔ محدودسازی — عقب‌نشینی نمایی؛ شاید درخواست بعدی بلافاصله رد شود
          pacePenalty = Math.min(pacePenalty * 2, PENALTY_MAX);
          throw new Error(`HTTP ${res.status} on ${path} (backoff ×${Math.round(pacePenalty)})`);
        }
        if (res.status === 419 && sentCookie && !sessionRepairTried) {
          // توکن CSRF با سشن جور نبود — سشن را گرم کن و با توکن تازه دوباره (۲۳-۱۱)
          sessionRepairTried = true;
          await pascalWarmUp();
          csrfProbe = null;
          continue;
        }
        if (!res.ok) {
          // 5xx گذراست (سرور لحظه‌ای خوابیده) → تلاش مجدد؛ بقیهٔ 4xx مالِ همین
          // رکورد/درخواست‌اند — تکرارشان بی‌فایده است، همان‌جا تمام می‌شود
          if (res.status >= 500) throw new Error(`HTTP ${res.status} on ${path}`);
          // کد وضعیت روی خطا می‌چسبد (۲۲-۱۱) تا لایهٔ سرویس پیام دقیق بدهد
          throw Object.assign(new Error(`HTTP ${res.status} on ${path}`), {
            fatalCall: true,
            status: res.status,
          });
        }
        const ctype = (res.headers.get('content-type') ?? '').split(';')[0];
        if (ctype.includes('text/html')) {
          // پاسکال برای اندپوینت‌های لاگین‌دار (مثل عکس پروفایل) بدون کوکی
          // به /login ریدایرکت می‌کند — پیام روشن بده نه خطای JSON parse.
          // کوکی که نیست نیست؛ تکرارش هم چیزی عوض نمی‌کند → fatalCall
          throw fatalCallError('HTML_RESPONSE — پاسخ HTML؛ این اندپوینت کوکی پاسکال می‌خواهد (BUSKOOL_COOKIE)');
        }
        this.requests++;
        // پاسخ سالم — آرام به سرعت عادی برگرد
        pacePenalty = Math.max(1, pacePenalty * 0.85);
        return (await res.json()) as T;
      } catch (err) {
        lastErr = err;
        netErr = isNetworkError(err);
        if (netErr) {
          // قطعی اینترنت — پنجرهٔ «آنلاین-ولی-بی‌پاسخ» را فقط همین‌ها می‌سوزانند
          if (!firstNetErrAt) firstNetErrAt = Date.now();
          else if (Date.now() - firstNetErrAt > CALL_NET_WINDOW_MS) break;
        } else {
          // ۴xx رکوردی یک‌باره تمام است؛ گذراها (5xx/429/403) تا ۳ تلاش
          if ((err as { fatalCall?: boolean }).fatalCall) break;
          hardFails++;
          if (hardFails >= 3) break;
        }
      } finally {
        if (!released) {
          released = true;
          gate.release();
        }
      }

      if (this.stop()) throw new Error('JOB_STOPPED');
      if (netErr) {
        // بایست تا شبکه برگردد — در قطعی واقعی بی‌پایان صبور است و گیت
        // نرخ را هم در دست نمی‌گیریم (release شده) تا بقیهٔ صف قفل نشوند
        await waitForOnline(this.stop);
        await sleep(1000); // نفس کوتاه بعد از وصل شدن
      } else {
        // خطای HTTP واقعی — همان backoff خطی قبلی (۳ تلاش)
        await sleep(1500 * hardFails * Math.min(pacePenalty, 4));
      }
    }
    // پراپرتی‌های تشخیصی خطا (status/redirectLoc — ۲۲-۱۱) حفظ می‌شوند تا
    // لایهٔ سرویس بتواند پیام دقیق (کوکی/CSRF/قفل) بدهد
    const src = (lastErr ?? {}) as { status?: number; redirectLoc?: string };
    throw Object.assign(
      new Error(`pascal ${path} failed: ${(lastErr as Error)?.message ?? lastErr}`),
      {
        ...(src.status !== undefined ? { status: src.status } : {}),
        ...(src.redirectLoc !== undefined ? { redirectLoc: src.redirectLoc } : {}),
      },
    );
  }
}

// ─── گوشی‌گیری «برنامهٔ قدیمی» (۲۳-۱۱ — از کد buskoolServices خود مالک) ───────
//
// مکانیزم اثبات‌شدهٔ گرفتن شماره از «سرورِ بدون مرورگر» که سال‌ها کار کرد و
// روزانه ۵۰۰ شماره می‌گرفت:
//   POST /get_seller_phone_number  {s_id: <myuser_id فروشنده>,
//                                   p_id: "<شناسهٔ آگهی>" (رشته!),
//                                   item: "PRODUCT", client: "web"}
// با «فقط» هدر Cookie — بدون پیش‌درخواست CSRF، بدون گرم‌کردن سشن، بدون
// Origin/Referer. کوکی‌های یادآور (user_phone/user_password) کنار همین
// درخواست خودشان سشن لاگین را ترمیم می‌کنند (به همین دلیل با سشنِ مُرده هم
// روزها کار می‌کرد). تفاوت‌های حیاتی با call() عمومی:
//   • هیچ GETای قبل از POST زده نمی‌شود — ظرف کوکی دست‌نخورده می‌ماند تا
//     دقیقاً مثل برنامهٔ قدیمی، اولین تماسِ همین POST باشد.
//   • Set-Cookie پاسخ «فقط در موفقیت» پذیرفته می‌شود — سشنِ مهمانِ ساخته‌شده
//     در شکست، ظرفِ تمیز را آلوده نمی‌کند.

export interface LegacyPhoneAttempt {
  ok: boolean;
  /** 0 = خطای شبکه */
  status: number;
  /** کد خطای JSON خود پاسکال (5 = کوکی نامعتبر/سهمیه، 3 = بی‌شماره) */
  code?: number;
  redirectLoc?: string;
  data?: BkSellerPhoneResp;
  error?: string;
}

/** گرفتن شمارهٔ فروشنده با اندپوینت قدیمی — عین مکانیزم برنامهٔ جداگانهٔ قبلی */
export async function fetchSellerPhoneLegacy(sId: number, pId: number): Promise<LegacyPhoneAttempt> {
  const cookie = currentPascalCookie();
  if (!cookie) return { ok: false, status: 0, error: 'no-cookie' };
  await gate.acquire();
  try {
    const res = await fetch(`${API}/get_seller_phone_number`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
        Cookie: cookie,
      },
      body: JSON.stringify({
        s_id: Math.floor(sId),
        p_id: String(Math.floor(pId)),
        item: 'PRODUCT',
        client: 'web',
      }),
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status >= 300 && res.status < 400) {
      return { ok: false, status: res.status, redirectLoc: res.headers.get('location') ?? '' };
    }
    const ctype = res.headers.get('content-type') ?? '';
    if (res.ok && ctype.includes('json')) {
      const data = (await res.json()) as BkSellerPhoneResp & { code?: number };
      const phoneLike =
        data?.phone != null ||
        (typeof data?.data === 'object' && data?.data?.phone != null) ||
        typeof data?.data === 'string';
      if (phoneLike || data?.status === true) {
        // موفقیت — تمدید سشنِ لاگین را مثل مرورگر نگه دار
        adoptSetCookie(res);
        return { ok: true, status: res.status, data };
      }
      return { ok: false, status: res.status, code: data?.code, data };
    }
    if (res.ok) return { ok: false, status: res.status, error: 'non-json' };
    // 4xx/5xx — بدنهٔ JSON خطا (مثل {code:5}) اگر باشد
    let code: number | undefined;
    let snippet = '';
    try {
      const txt = await res.text();
      snippet = txt.slice(0, 120);
      try {
        code = (JSON.parse(txt) as { code?: number })?.code;
      } catch {
        /* HTML */
      }
    } catch {
      /* خالی */
    }
    return { ok: false, status: res.status, code, error: snippet || 'http-error' };
  } catch (err) {
    return { ok: false, status: 0, error: (err as Error).message };
  } finally {
    gate.release();
  }
}

// ─── s_id اندپوینت قدیمی از نمونه‌آگهی (۲۷-۱۲ — احیای مکانیزم ۱) ────────────
//
// باسکول /load_profile_by_user_name را حذف کرده (۴۰۴ — آزمون ۲۶-۱۲) و
// مکانیزم قدیمی بی‌سید شده بود؛ ولی POST /get_product_by_id هنوز زنده و
// کاملاً عمومی است (بدون کوکی — آزمون زنده ۲۷-۱۲: p_id=325471 →
// main.myuser_id=1880523). myuser_id همان s_id برنامهٔ قدیمی است — یعنی
// از خودِ رکورد «در انتظار ایمپورت» (sampleProductId) بدون هیچ تماس
// لاگین‌داری قابل استخراج است و ظرف کوکی هم دست‌نخورده می‌ماند.

/** گرفتن s_id فروشنده (myuser_id) از نمونه‌آگهی او — بدون کوکی؛ ۰ یعنی نشد */
export async function fetchLegacySidFromProduct(pId: number): Promise<number> {
  if (!pId || pId <= 0) return 0;
  await gate.acquire();
  try {
    const res = await fetch(`${API}/get_product_by_id`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify({ product_id: Math.floor(pId), client: 'web' }),
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status >= 300) return 0;
    const ctype = res.headers.get('content-type') ?? '';
    if (!ctype.includes('json')) return 0;
    const data = (await res.json()) as { product?: { main?: { myuser_id?: number } } | null };
    const sid = Math.floor(data?.product?.main?.myuser_id ?? 0);
    return sid > 0 ? sid : 0;
  } catch {
    return 0;
  } finally {
    gate.release();
  }
}

// ─── تایپ‌های پاسخ (فقط فیلدهای مصرفی) ─────────────────────────────────────

/** عنوان بستهٔ پاسکال از کد active_pakage_type — همان نگاشت پکیج‌های آیمچ
 *  (۰=رایگان ۱=دوماهه ۲=شش‌ماهه ۳=یک‌ساله)؛ فقط برای «نمایش» در داده‌های b */
export const BK_PACKAGE_TITLES: Record<number, string> = {
  0: 'رایگان',
  1: 'دوماهه',
  2: 'شش‌ماهه',
  3: 'یک‌ساله',
};

export interface BkProfileResp {
  profile: {
    id: number;
    description: string | null;
    activity_domain: string | null;
    /** URL مستقیم عکس پروفایل — در پاسخ load_profile_by_user_name (نمونهٔ
     *  مالک ۱۳-۱۱)؛ منبع اصلی آواتار ایمپورتر است */
    profile_photo: string | null;
    address: string | null;
    postal_code?: string | null;
    is_company: number;
    company_name: string | null;
    company_register_code?: string | null;
    confirmed: number;
    myuser_id: number;
  } | null;
  user_info: {
    id: number;
    created_at: string;
    user_name: string;
    first_name: string;
    last_name: string;
    sex: string | null;
    province: string | null;
    city: string | null;
    /** «1»=تولیدی/… (رشتهٔ عددی پاسکال) */
    activity_type?: string | null;
    is_verified: number;
    is_buyer: number;
    is_seller: number;
    is_blocked?: number;
    wallet_balance?: number;
    phone_view_permission?: string;
    category_id?: number | null;
    active_pakage_type: number;
    customer_status?: string;
    support_status?: string;
    coming_from?: string | null;
  };
  /** عکس‌های مرتبط — آرایهٔ URL رشته‌ای (نمونهٔ مالک ۱۳-۱۱)؛ برای سازگاری
   *  با پاسخ‌های قدیمی، شکل {name} هم پذیرفته می‌شود */
  relateds?: (string | { name?: string })[];
  /** دامنهٔ فعالیت به‌صورت نام (مثل «تنقلات و شیرینی») — بالاتر از profile */
  activity_domain?: string | null;
  /** ibp پاسکال (نمونهٔ مالک: false) — سوابق رفتاری، عیناً ذخیره می‌شود */
  ibp?: boolean;
  certificates?: unknown[];
  meta?: unknown[];
}

export interface BkStatsResp {
  status: boolean;
  statistics: {
    user_info: {
      active_package_type: number;
      response_rate: number;
      products_count: number;
      reputation_score: string;
      is_verified: number;
    };
    rating_info: { total_count: number; avg_rating_score: number };
  } | null;
}

export interface BkCommentsResp {
  status: boolean;
  comments: {
    user_id: number;
    first_name: string;
    last_name: string;
    city: string | null;
    province: string | null;
    c_id: number;
    created_at: string;
    text: string | null;
    rating_score: number;
    confirmed: number;
  }[];
  rating: { total_count: number; avg_score: number };
}

export interface BkProductItem {
  main: {
    id: number;
    updated_at: string;
    p_created_at: string;
    product_name: string;
    stock: number;
    min_sale_price: number;
    min_sale_amount: number;
    description: string;
    myuser_id: number;
    sub_category_id: number;
    confirmed: number;
    province_id: number;
    city_id: number;
    sub_category_name: string;
    unit: string;
    is_rejected: number;
    deleted_at: string | null;
    category_id: number;
    category_name: string;
    has_video: boolean;
    is_elevated: number;
    last_price_update: string;
  };
  user_info: { id: number; user_name: string };
}

export interface BkProductListResp {
  products: BkProductItem[];
}

// ─── لیست عمومی «جدیدترین آگهی‌ها» (۲۱-۱۱ — آپدیت قیمت‌ها + کاربران جدید) ───
//
// POST /user/get_product_list با sort_by:"RD" (همان «جدیدترین‌ها» پاسکال؛
// BM=مرتبط‌ترین). بدون کوکی. هر آیتم main (id/updated_at/stock/min_sale_price/
// min_sale_amount) + user_info کامل (id/user_name/created_at/is_verified/…)
// دارد — هر دو کاری که مالک خواست از همین یک لیست درمی‌آید: آپدیت قیمتِ
// آگهی‌های موجود + شناسایی کاربران تازه‌ثبت‌نام که هنوز در آیمچ نیستند.

export interface BkLatestItem {
  main: {
    id: number;
    updated_at: string;
    product_name: string;
    stock: number;
    min_sale_price: number;
    min_sale_amount: number;
    myuser_id: number;
    sub_category_id: number;
    province_id: number;
    city_id: number;
    sub_category_name: string;
    unit: string;
    category_id: number;
    category_name: string;
    is_elevated: number;
    is_rejected?: number;
    deleted_at?: string | null;
    last_price_update?: string;
    has_video: number;
    is_old: boolean;
  };
  user_info: {
    id: number;
    user_name: string;
    first_name: string;
    last_name: string;
    active_pakage_type: number;
    created_at: string;
    is_verified: number;
  };
  profile_info?: Record<string, unknown>;
  photos?: { file_path: string }[];
}

export interface BkLatestListResp {
  products: BkLatestItem[];
  total_count?: number;
  status?: boolean;
}

// ─── شمارهٔ موبایل فروشنده (۲۱-۱۱ — استخراج کاربران جدید) ───────────────────
//
// POST /get_seller_phone_number {s_id, p_id, item:"PRODUCT", client:"web"}
// کوکیِ لاگین‌شده می‌خواهد. کد فرانت خود پاسکال (chunks/1.js) پاسخ را
// e.data.phone می‌خواند — یعنی بدنهٔ {data:{phone}}؛ اشکال رایج دیگر
// ({phone} مستقیم) هم پذیرفته می‌شود (پارس مداراجو در سرویس).
// ⚠️ محدودیت پاسکال: هر کوکی فقط ۲۰ شماره (خواستهٔ مالک ۲۱-۱۱) — گارد
// بودجه در PriceUpdateService.

export interface BkSellerPhoneResp {
  status?: boolean;
  phone?: string | number;
  data?: { phone?: string | number } | string;
}

export interface BkProductDetailResp {
  status: boolean;
  product: {
    main: BkProductItem['main'];
    photos: { file_path: string; status: string; mime: number; upload_date: string }[];
  };
}

export interface BkAvatarResp {
  status?: boolean;
  profile_photo: string | { file_path?: string; url?: string } | null;
}
