/**
 * ─── جستجوی فارسی آیمچ — نرمال‌سازی، توکن‌سازی، واریانت‌ها، شرط Prisma ────────
 * (۳۱-۱۲ — بازطراحی موتور جستجو)
 *
 * چرا این ماژول وجود دارد — باگ زندهٔ پروداکشن:
 * کاربر عبارت «قیمت کابل 3در 6 مفتولی افق البرز» را جستجو می‌کرد و آگهی‌ای با
 * «همان» عنوان پیدا نمی‌شد؛ خود searchSuggestions هم پیشنهادهایی با پیشوند
 * «قیمت …» می‌ساخت که جستجویشان صفر نتیجه می‌داد. ریشه: `contains` تک‌عبارتیِ
 * قبلی یعنی «کل رشته باید زیررشتهٔ پیوستهٔ نام باشد» — یک واژهٔ اضافه (قیمت)،
 * جابه‌جایی دو واژه، یا رقم فارسی (۳ به‌جای 3) کل تطابق را می‌کشت.
 *
 * طراحی (بدون تغییر داده — فقط سمت کوئری):
 *  ۱) نرمال‌سازی پرس‌وجو: حروف عربی→فارسی (ي→ی، ك→ک)، ارقام فارسی/عربی→لاتین،
 *     حذف اعراب/کشیده/نویسهٔ نامرئی، سجا→فاصله، lowercase لاتین.
 *  ۲) توکن‌سازی: فاصله/علائم جداکننده؛ حذف واژه‌های توقفی بازار (قیمت/خرید/
 *     فروش/عمده/…) مگر آنکه همهٔ پرس‌وجو توقفی باشد؛ سقف ۸ توکن.
 *  ۳) واریانت هر توکن: ی↔ي، ک↔ك، ا↔آ، ه↔ة، ارقام 0-9↔۰-۹↔٠-٩ — حاصل‌ضرب
 *     محدود (≤۶ فرم) چون سمت DB نرمال‌سازی نمی‌کنیم؛ هر فرم با contains
 *     تطبیق می‌خورد.
 *  ۴) شرط L1 «دقیق»: AND روی همهٔ توکن‌ها (هر توکن = OR فرم‌هایش) — یعنی
 *     «همهٔ واژه‌های معنادار پرس‌وجو باید در نام باشند»، فارغ از ترتیب.
 *  ۵) شرط L2 «وسیع»: OR روی همهٔ فرم‌ها — وقتی L1 صفر داد، بازگشتی؛ سرویس‌ها
 *     می‌توانند شاخهٔ دسته (نام دسته شامل هر توکن) را هم به آن اضافه کنند.
 *
 * کارایی: هر فرم یک $regex غیرلنگر روی ~۵۶هزار سند است (اسکن بومی C++،
 * رشته‌های کوتاه) — ده‌ها میلی‌ثانیه؛ پاسخ‌های مهمان پشت کش ۶۰ثانیه‌ای
 * کاتالوگ می‌نشیند. هیچ ایندکس/بک‌فیلد/مهاجرتی لازم نیست — با هر پرایسما و
 * هر دادهٔ موجود همین امروز کار می‌کند.
 */

/** حروفی که کاربر ایرانی به‌جای فارسیشان می‌زند (کیبورد عربی/گوشی قدیمی) */
const CHAR_FIX: Record<string, string> = {
  'ي': 'ی', // yeh عربی
  'ك': 'ک', // kaf عربی
  'ۀ': 'ه',
  'ﻻ': 'لا', // ligature
};

/** ارقام فارسی/عربی → لاتین */
const DIGIT_FIX: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

/** نویسه‌های نامرئی/اعراب که باید حذف شوند (نه فاصله شوند) — ZWNJ جزو این‌ها
 * نیست: نیم‌فاصله کلمات را از هم جدا می‌کند (لوازم‌آرایشی → لوازم + آرایشی)
 * تا تطبیق توکنی در هر دو جهتِ «با/بدون نیم‌فاصله» جواب بدهد. */
const STRIP_RE = /[\u064B-\u0652\u0670\u0640\u200B\u200E\u200F\uFEFF]/g;
/** جداکننده‌ها → فاصله: نیم‌فاصله/ZWJ، علائم فارسی/لاتین، اسلش */
const SPLIT_RE = /[\u200C\u200D\u0020\u00A0\s،؛؟!٫٬…"'«»()\[\]{}|\\/,.:;!?~@#$%^&*_=+\-<>]+/g;

/**
 * واژه‌های توقفی بازار عمده — در «پرس‌وجو» معنای کالایی ندارند و فقط تطابق
 * دقیق را می‌کُشند (خود سایت پیشنهاد «قیمت …» می‌دهد!). حذفشان فقط وقتی است
 * که توکن معناداری باقی بماند.
 */
const STOPWORDS = new Set([
  'قیمت', 'قیمتها', 'قیمت روز', 'خرید', 'فروش', 'عمده', 'فروشگاهی', 'ارزان', 'ارزانترین',
  'بهترین', 'باکیفیت', 'نو', 'درجه', 'یک', 'لطفا', 'ممنون', 'سلام', 'است', 'هست', 'دارد',
  'برای', 'از', 'به', 'با', 'و', 'در', 'که', 'این', 'آن', 'تا', 'روی', 'همه', 'هر', 'می',
  'نمی', 'رو', 'را', 'های', 'ها', 'دارم', 'میخواهم', 'میخوام', 'خواهم', 'خوام', 'میشه',
  'نمیشه', 'بشه', 'بخرم', 'بفروشم', 'لازم', 'نیاز', 'کنم', 'شما', 'پیدا', 'میکنم', 'کنید',
]);

/** نرمال‌سازی پرس‌وجو — خروجی: متن فارسی-استاندارد با فاصله‌های تکی و ارقام لاتین */
export function normalizeFa(input: string): string {
  let s = String(input ?? '');
  s = s.replace(STRIP_RE, '');
  s = s.replace(/[يكۀ]/g, (c) => CHAR_FIX[c] ?? c);
  s = s.replace(/[۰-۹٠-٩]/g, (d) => DIGIT_FIX[d] ?? d);
  s = s.toLowerCase(); // لاتین فقط؛ فارسی case ندارد
  s = s.replace(SPLIT_RE, ' ');
  return s.trim().replace(/\s+/g, ' ');
}

/** توکن‌های معنادار پرس‌وجو — بعد از نرمال‌سازی و حذف توقفی‌ها */
export function tokenizeSearch(input: string): string[] {
  const normalized = normalizeFa(input);
  if (!normalized) return [];
  const raw = normalized.split(' ').filter(Boolean);
  const meaningful = raw.filter((t) => {
    if (STOPWORDS.has(t)) return false;
    if (/\d/.test(t)) return true; // توکن عددی هر طولی انتخابی است
    return t.length >= 2;
  });
  // همهٔ توقفی بود (مثل «قیمت») → همان توکن‌های خام؛ وگرنه معنادارها
  const chosen = meaningful.length > 0 ? meaningful : raw;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of chosen) {
    const tok = t.length > 40 ? t.slice(0, 40) : t;
    if (!seen.has(tok)) {
      seen.add(tok);
      out.push(tok);
    }
    if (out.length >= 8) break;
  }
  return out;
}

/** واریانت‌های نویسه‌ای یک توکن — برای تطبیق با نام‌هایی که نرمال نشده‌اند.
 * ا→آ عمداً نیست: «ا» در همهٔ توکن‌هاست و حاصل‌ضربش فرم‌های بی‌معنی (کآبل)
 * می‌سازد و سهم واریانت‌های مهم (رقم/ي/ك) را می‌بلعد. */
const VARIANT_MAP: Record<string, string[]> = {
  'ی': ['ی', 'ي'],
  'ک': ['ک', 'ك'],
  'ه': ['ه', 'ة'],
};

/** فرم‌های جایگزین ارقام لاتین (به فارسی/عربی) — جهت تطبیق با نام‌های با رقم فارسی */
const DIGIT_FA = '۰۱۲۳۴۵۶۷۸۹';
const DIGIT_AR = '٠١٢٣٤٥٦٧٨٩';

export function tokenVariants(token: string): string[] {
  // حاصل‌ضرب واریانت‌ها با سقف — فرمِ نرمال‌شده همیشه اول است
  let forms: string[] = [token];
  for (const ch of token) {
    const alts = VARIANT_MAP[ch];
    if (!alts) {
      if (ch >= '0' && ch <= '9') {
        const d = Number(ch);
        const next: string[] = [];
        for (const f of forms) {
          next.push(f, f.replace(new RegExp(ch, 'g'), DIGIT_FA[d]), f.replace(new RegExp(ch, 'g'), DIGIT_AR[d]));
        }
        forms = next;
      }
      continue;
    }
    const next: string[] = [];
    for (const f of forms) {
      for (const a of alts) next.push(f.split(ch).join(a));
    }
    forms = next;
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const f of forms) {
    if (!seen.has(f)) {
      seen.add(f);
      out.push(f);
    }
    if (out.length >= 6) break;
  }
  return out;
}

/** نتیجهٔ برنامهٔ جستجو — شرط‌های آمادهٔ درج در where پرایسما */
export interface SearchPlan {
  /** توکن‌های معنادار (نرمال‌شده) */
  tokens: string[];
  /** L1 دقیق: { AND: [توکن۱-ORفرم‌ها, توکن۲-OR, …] } — همهٔ واژه‌ها باید باشند */
  whereAll: Record<string, unknown> | null;
  /** L2 وسیع: { OR: [همهٔ فرم‌ها] } — هر واژه‌ای کافی است */
  whereAny: Record<string, unknown> | null;
  /** رشتهٔ نرمال‌شدهٔ کل پرس‌وجو (برای فالبک contains خام) */
  normalized: string;
}

type ContainsCond = { [field: string]: { contains: string } };

function fieldContains(field: string, value: string): ContainsCond {
  return { [field]: { contains: value } };
}

/**
 * ساخت برنامهٔ جستجو برای یک فیلد (پیش‌فرض product_name).
 * خروجی null در هیچ‌شرطی یعنی «پرس‌وجوی خالی» — سرویس شرطی اضافه نکند.
 */
export function buildSearchPlan(input: string, field = 'productName'): SearchPlan {
  const normalized = normalizeFa(input);
  const tokens = tokenizeSearch(input);

  if (tokens.length === 0) {
    if (!normalized) return { tokens: [], whereAll: null, whereAny: null, normalized };
    // فقط علائم/واژه‌های توقفی با طول بلند؟ فالبک همان رشتهٔ نرمال
    const fb: Record<string, unknown> = { OR: [fieldContains(field, normalized), ...tokenVariants(normalized).slice(1).map((v) => fieldContains(field, v))] };
    return { tokens: [normalized], whereAll: fb, whereAny: fb, normalized };
  }

  // L1 — AND توکن‌ها؛ هر توکن OR فرم‌هایش
  const tokenConds = tokens.map((t) => {
    const variants = tokenVariants(t);
    if (variants.length === 1) return fieldContains(field, variants[0]);
    return { OR: variants.map((v) => fieldContains(field, v)) };
  });
  const whereAll: Record<string, unknown> =
    tokenConds.length === 1 ? tokenConds[0] : { AND: tokenConds };

  // L2 — OR همهٔ فرم‌ها (بدون تکرار)
  const allForms: string[] = [];
  const seen = new Set<string>();
  for (const t of tokens) {
    for (const v of tokenVariants(t)) {
      if (!seen.has(v)) {
        seen.add(v);
        allForms.push(v);
      }
    }
  }
  const whereAny: Record<string, unknown> =
    allForms.length === 1 ? fieldContains(field, allForms[0]) : { OR: allForms.slice(0, 24).map((v) => fieldContains(field, v)) };

  return { tokens, whereAll, whereAny, normalized };
}
