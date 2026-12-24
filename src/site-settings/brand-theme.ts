/**
 * برندبوک آیمچ (۲۴-۱۲ — خواستهٔ مالک):
 * «شاید بهتر باشه توی مدیریت ادمین امکان تغییر رنگ برند رو بزاری تا امتحان
 * کنم و ببینم کدام رنگ یا رنگها بهتره. اگر چند رنگ برای موارد مختلف داریم
 * می‌تونی اونجا چندتا متغیر بزاری یا امکان انتخاب یه برندبوک از چندین
 * برندبوک رو بزاری تا یکی یکی تست کنم.»
 *
 * هر برندبوک = یک پالت کامل هم‌خانواده (رنگ اصلی + عمق + soft + line + حلقه).
 * فیلدهای semantic (سبز موفقیت، کهربایی نردبان، قرمز تخریب) در همهٔ
 * برندبوک‌ها مشترک‌اند — فقط «رنگ برند» عوض می‌شود؛ سیستم طراحی ویرایش
 * نمی‌شود. مقادیر با همان فرمول بوت‌استرپِ اسکریپت رنگ (soft: t(0.94)،
 * line: mix(white, 22%)) محاسبه شده‌اند تا هر پالت هم‌کیفیت «آبی آیمچ» باشد.
 */

/** شکل یک برندبوک — فیلدهای که CSS vars فرانت می‌ریزد */
export interface BrandBook {
  /** کلید پالت — 'blue' | 'gold' | … */
  key: string;
  /** نام فارسی نمایشی */
  label: string;
  /** رنگ اصلی برند — دکمه‌ها/لهجه‌ها/لوگو */
  primary: string;
  /** عمق — hover/active دکمه‌ها */
  deep: string;
  /** متن روی رنگ اصلی (تقریباً همیشه سفید) */
  foreground: string;
  /** پس‌زمینهٔ حالت انتخاب‌شده/فعال */
  soft: string;
  /** خط ظریف هم‌خانواده — بوردر لهجه‌دار */
  line: string;
  /** رنگ حلقهٔ فوکوس (همان primary) */
  ring: string;
}

/** فرمول‌های مشتق — همان روش اسکریپت پالت آبی آیمچ */
const hexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
};
const mixWhite = (hex: string, ratio: number): string => {
  const [r, g, b] = hexToRgb(hex);
  const m = (v: number) => Math.round(v + (255 - v) * ratio);
  return `#${[m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
const darken = (hex: string, ratio: number): string => {
  const [r, g, b] = hexToRgb(hex);
  const m = (v: number) => Math.round(v * (1 - ratio));
  return `#${[m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

/** ساخت برندبوک کامل از یک رنگ اصلی — soft/line/deep مشتق می‌شوند */
export function makeBrandBook(key: string, label: string, primary: string): BrandBook {
  return {
    key,
    label,
    primary,
    deep: darken(primary, 0.14),
    foreground: '#ffffff',
    soft: mixWhite(primary, 0.94),
    line: mixWhite(primary, 0.72),
    ring: primary,
  };
}

/** برندبوک‌های آمادهٔ انتخاب از پنل ادمین (۲۴-۱۲) */
export const BRAND_BOOKS: BrandBook[] = [
  makeBrandBook('blue', 'آبی آیمچ (فعلی)', '#2563eb'),
  makeBrandBook('gold', 'طلایی', '#b8860b'),
  makeBrandBook('amber', 'کهربایی گرم', '#d97706'),
  makeBrandBook('teal', 'یشمی', '#0f766e'),
  makeBrandBook('green', 'سبز زمردی', '#059669'),
  makeBrandBook('violet', 'بنفش', '#7c3aed'),
  makeBrandBook('rose', 'رز طلایی', '#be3455'),
  makeBrandBook('slate', 'خاکستری-آبی اداری', '#475569'),
];

export const DEFAULT_BRAND_KEY = 'blue';

export function brandBookByKey(key: string | null | undefined): BrandBook {
  return BRAND_BOOKS.find((b) => b.key === key) ?? BRAND_BOOKS[0];
}

/** نرمال‌سازی مقدار ذخیره‌شده در SiteSetting */
export function normalizeBrandTheme(raw: unknown): { key: string } {
  const key = typeof raw === 'string' ? raw.trim() : '';
  return { key: brandBookByKey(key).key };
}
