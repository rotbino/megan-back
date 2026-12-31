import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.module';
import { CacheService, TTL } from '../../common/cache/cache.module';
import { CategoriesService } from '../../categories/categories.service';
import { LocationsService } from '../../locations/locations.service';
import { UploadsService } from '../../uploads/uploads.service';
import { AppError } from '../../common/errors/app-error';
import { buildSearchPlan } from '../../common/search-fa';
import { BUSKOL_TO_V2, BUSKOL_NAME_TO_V2 } from './buskol-map.generated';
import {
  TAXONOMY_V2_ROOTS,
  canonicalV2Key,
  effectiveAttrs,
  findTaxonomyNode,
  flattenTaxonomy,
  nodeAttrs,
  taxonomyPath,
  type TaxonomyAttr,
  type TaxonomyAttrPublic,
  type TaxonomyNode,
} from './taxonomy-v2';
import { TAXONOMY_UNIT_BY_KEY } from './taxonomy-units.generated';
import type { GetAdsReportDto, GetCatalogListDto } from './dto';
import { CHEQUE_LABEL, PAYMENT_OPTIONS, SELLER_TYPE_ALIASES, SELLER_TYPE_OPTIONS } from './dto';

/** ── (۲۸-۱۱ دور ۵) شرایط معاملهٔ عمده — فیلترهای هم‌مقیاس خریدار عمده ──
 *  همان زبان فیلتر باسکول: نوع فروشنده (کشاورز/تولیدکننده/…) + نحوهٔ پرداخت
 *  (نقد/چک سررسید/اعتباری) + سوییچ‌های «دارای گواهی/آنالیز» و «ارسال‌دار
 *  (باربری)». آگهی‌های قدیمیِ بدون مقدار = «نامشخص» — فیلتر فقط روی مقدار‌دارها
 *  اعمال می‌شود و «نامشخص» هیچ سبدی را نمی‌نشیند. */
const SELLER_TYPES = new Set<string>(SELLER_TYPE_OPTIONS);
const PAYMENTS = new Set<string>(PAYMENT_OPTIONS);

/** (۲۹-۱۱) مقدار ذخیره‌شدهٔ نوع فروشنده → برچسب فعلی (کشاورز ← تولیدکننده)؛
 *  نامشخص/غیرمجاز = undefined — فاست/بج کارت/مقایسهٔ فیلتر همه از این می‌گذرند */
function normSeller(v?: string | null): string | undefined {
  const s = SELLER_TYPE_ALIASES[v ?? ''] ?? v ?? '';
  return (SELLER_TYPE_OPTIONS as readonly string[]).includes(s) &&
    !Object.prototype.hasOwnProperty.call(SELLER_TYPE_ALIASES, s)
    ? s
    : undefined;
}

/** برچسب فعلی → اجتماع خودش + نام‌های قدیمی‌اش (فیلتر «تولیدکننده» آگهی‌های
 *  «کشاورز» و «تولیدکننده (کارخانه)» را هم می‌گیرد) */
function sellerTypeFamily(label: string): string[] {
  const fam = [label];
  for (const [old, cur] of Object.entries(SELLER_TYPE_ALIASES)) {
    if (cur === label) fam.push(old);
  }
  return fam;
}

/** پاک‌سازی انتخاب کاربر — فقط مقادیر مجاز فیلترها.
 *  (دور ۷ — بازخورد مالک): پرداخت = سوییچ چکی (نه سه گزینه) + سوییچ
 *  حق‌العمل‌کاری برای محصولات کشاورزی */
function sanitizeTrade(
  dto: GetCatalogListDto,
): {
  sellerTypes: string[];
  chequeOnly: boolean;
  commissionOnly: boolean;
  analysisOnly: boolean;
  shippingOnly: boolean;
  shippingPayer?: 'خریدار' | 'فروشنده';
} {
  return {
    // (۲۹-۱۱) نام‌های قدیمی هم نرمال به برچسب فعلی می‌شوند
    sellerTypes: (dto.sellerTypes ?? [])
      .map((s) => normSeller(s))
      .filter((s): s is string => Boolean(s)),
    chequeOnly: dto.chequeOnly === true,
    commissionOnly: dto.commissionOnly === true,
    analysisOnly: dto.analysisOnly === true,
    shippingOnly: dto.shippingOnly === true,
    shippingPayer: dto.shippingOnly ? dto.shippingPayer : undefined,
  };
}

/** شرط‌های SQL شرایط معامله — برای مسیر خالص؛ هر گزینه = شرط مستقل */
function tradeConds(
  t: {
    sellerTypes: string[];
    chequeOnly: boolean;
    commissionOnly: boolean;
    analysisOnly: boolean;
    shippingOnly: boolean;
    shippingPayer?: 'خریدار' | 'فروشنده';
  },
): Prisma.ProductWhereInput[] {
  // (۲۹-۱۱) هر برچسب فعلی نام‌های قدیمی‌اش را هم می‌گیرد (کشاورز ← تولیدکننده)
  const sellerFamily = t.sellerTypes.flatMap((s) => sellerTypeFamily(s));
  return [
    ...(sellerFamily.length ? [{ sellerType: { in: sellerFamily } }] : []),
    // پرداخت چکی — آگهی باید «چک سررسید» را پذیرفته باشد (پیش‌فرض نقد)
    ...(t.chequeOnly ? [{ paymentTypes: { has: CHEQUE_LABEL } }] : []),
    // فروش حق‌العمل‌کاری — فقط محصولات کشاورزی (فرم پنل همان‌جا فعالش می‌کند)
    ...(t.commissionOnly ? [{ commissionSale: true }] : []),
    ...(t.analysisOnly ? [{ hasAnalysis: true }] : []),
    // (۲۹-۱۱) «ارسال بار به محل فروشنده» + هزینه‌دهندهٔ ارسال (اختیاری)
    ...(t.shippingOnly
      ? [{ shipping: true }, ...(t.shippingPayer ? [{ shippingPayer: t.shippingPayer }] : [])]
      : []),
  ];
}

/** نود درخت پاسخ getTree — با شمار آگهی زیر همان گره */
export interface TaxonomyCountNode {
  key: string;
  name: string;
  icon?: string;
  /** مثال «نوع کالا» — فقط برگ‌ها (۲۷-۱۱)؛ پلیس‌هولدر فرم‌های فرانت */
  example?: string;
  /** (۱۴-۱۲) واحد فروش غالب گره — فرم ثبت/ویرایش آگهیِ فرانت نشانش می‌دهد
   *  (مثل «میزان موجودی (کیلوگرم)»)؛ منبع taxonomy-units.generated */
  unit?: string;
  count: number;
  /** (۲۹-۱۱) اتریبیوت‌های عمومی — بدون match (مترادف‌های نام فقط
   *  سمت سرور لازم‌اند؛ حذفش حجم پاسخ درخت را نصف می‌کند) */
  attrs?: TaxonomyAttrPublic[];
  children?: TaxonomyCountNode[];
}

/** ردیف گزارش — عین AdminProductRow + مسیر v2 + اتریبیوت‌های استخراج‌شده */
export interface AdsReportRow {
  id: number;
  product_name: string;
  /** (۲۱-۱۲) slug دیتابیس — URL کنونیکال فرانت */
  slug: string;
  status: string;
  /** مسیر تاکسونومی v2 مثل ['کشاورزی و باغبانی','حبوبات','نخود'] — null = نگاشت‌نشده */
  v2_path: string[] | null;
  v2_key: string | null;
  /** مسیر پاسکال «خشکبار ← پسته» — همیشه کنار v2 می‌ماند (دو-دسته‌بندی دائمی) */
  buskol_path: string;
  province_name: string;
  city_name: string;
  seller: { id: string; user_name: string; full_name: string; phone: string; is_verified: boolean };
  stock: number;
  min_sale_amount: number;
  min_sale_price: number;
  unit: string;
  is_ladder: boolean;
  /** (۳۰-۱۲ خواستهٔ مالک) بج «فروشنده ویژه» روی کارت بازار — denorm بستهٔ فعال */
  is_elevated: boolean;
  view_count: number;
  photo: string | null;
  created_at: Date;
  updated_at: Date;
  /** اتریبیوت‌های استخراج‌شده از نام آزاد — فقط برای گره‌های دارای تعریف attrs */
  resolved_attrs?: Record<string, string>;
  /** (۲۸-۱۱ دور ۵/۷) شرایط معامله — بج کارت */
  seller_type?: string | null;
  payment_types?: string[];
  has_analysis?: boolean;
  shipping?: boolean;
  /** (۲۹-۱۱) هزینهٔ ارسال با چه کسی است؟ — بج کارت */
  shipping_payer?: 'خریدار' | 'فروشنده' | null;
  /** (دور ۷) فروش حق‌العمل‌کاری — کشاورزی */
  commission_sale?: boolean;
  /** (دور ۷) ویژگی‌های آزاد واقعی (باسکولی) — برچسب→مقدار */
  extra_attrs?: Record<string, string>;
  /** (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — null = اعلام‌نشده */
  consumer_unit_amount?: number | null;
  consumer_unit?: string | null;
  consumer_price?: number | null;
  tiered_discounts?: Array<{ min: number; percent: number }> | null;
  profit_percent?: number | null;
}

/** ردیف عمومی کاتالوگ v2 — بدون تلفن/وضعیت ادمین (صفحهٔ /product-filter) */
export interface PublicCatalogRow {
  id: number;
  product_name: string;
  /** (۲۱-۱۲) slug دیتابیس — URL کنونیکال فرانت (/product-view/{عنوان}/{گروه}/{نوع}/{id}) */
  slug: string;
  /** مسیر تاکسونومی v2 مثل ['کشاورزی و باغبانی','حبوبات','نخود'] */
  v2_path: string[];
  v2_key: string;
  province_name: string;
  city_name: string;
  seller: { user_name: string; full_name: string; is_verified: boolean };
  stock: number;
  min_sale_amount: number;
  min_sale_price: number;
  unit: string;
  is_ladder: boolean;
  /** (۳۰-۱۲ خواستهٔ مالک) بج «فروشنده ویژه» روی کارت بازار — denorm بستهٔ فعال */
  is_elevated: boolean;
  view_count: number;
  photo: string | null;
  updated_at: Date;
  resolved_attrs?: Record<string, string>;
  /** (۲۸-۱۱ دور ۵/۷) شرایط معامله — بج کارت برای اعتماد خریدار */
  seller_type?: string | null;
  payment_types?: string[];
  has_analysis?: boolean;
  shipping?: boolean;
  /** (۲۹-۱۱) هزینهٔ ارسال با چه کسی است؟ — بج کارت */
  shipping_payer?: 'خریدار' | 'فروشنده' | null;
  /** (دور ۷) فروش حق‌العمل‌کاری — کشاورزی */
  commission_sale?: boolean;
  /** (دور ۷) ویژگی‌های آزادِ واقعیِ آگهی (مثل «تعداد در بسته»ی باسکولی) —
   *  برچسب→مقدار؛ چیزی که در تاکسونومی تعریف نشده ولی از دیتای واقعی آمده */
  extra_attrs?: Record<string, string>;
  /** (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — null = اعلام‌نشده */
  consumer_unit_amount?: number | null;
  consumer_unit?: string | null;
  consumer_price?: number | null;
  /** پله‌های تخفیف خرید — [{min, percent}] */
  tiered_discounts?: Array<{ min: number; percent: number }> | null;
  /** حاشیه سود خریدار (٪) — denorm؛ null = داده ناکافی */
  profit_percent?: number | null;
}

/** (۲۸-۱۱ دور ۵) شمارش فیلترهای شرایط معامله — کنار هر گزینه، مثل بقیهٔ فاست‌ها */
export interface PublicCatalogTradeFacets {
  /** نوع فروشنده → شمار آگهی (بقیهٔ فیلترها به‌جز خودش)؛ «نامشخص» شمرده نمی‌شود */
  sellerTypes: Record<string, number>;
  /** (دور ۷) شمار آگهی‌هایی که چک سررسید می‌پذیرند — سوییچ «پرداخت چکی» */
  cheque: number;
  /** (دور ۷) شمار فروش‌های حق‌العمل‌کاری — سوییچ کشاورزی */
  commission: number;
  /** شمار آگهی‌های دارای گواهی/آنالیز کیفیت */
  analysis: number;
  /** شمار آگهی‌های ارسال‌دار — «ارسال بار به محل فروشنده» */
  shipping: number;
  /** (۲۹-۱۱) شمار آگهی‌های «هزینه ارسال با خریدار» */
  shippingBuyer: number;
  /** (۲۹-۱۱) شمار آگهی‌های «هزینه ارسال با فروشنده» */
  shippingSeller: number;
}

/** (۲۸-۱۱ طرح تامینان) شمارش «چند آگهی با این گزینه می‌ماند» — کنار هر گزینهٔ
 *  فیلتر نمایش می‌آید؛ شمار صفر = گزینهٔ خاموش. شمار استان/شهر با بقیهٔ
 *  فیلترها به‌جز مکان محاسبه می‌شود (کاربر ببییند بازار در کجاست). */
export interface PublicCatalogFacets {
  provinces: { id: number; name: string; count: number }[];
  cities: { id: number; name: string; count: number }[];
  /** attrKey → برچسب گزینه → شمار آگهی (بقیهٔ فیلترها + همین گزینه) */
  attrs: Record<string, Record<string, number>>;
  /** بازهٔ واقعی قیمت/حداقل‌سفارش در گرهٔ فعلی — پلیس‌هولدر فرم بازه */
  price: { min: number | null; max: number | null };
  moq: { min: number | null; max: number | null };
  /** (۲۸-۱۱ دور ۵) شرایط معامله */
  trade: PublicCatalogTradeFacets;
  /** (۳۰-۱۲ سلام‌تامین) شمار آگهی‌های دارای حاشیه سود اعلام‌شده — بقیهٔ
   *  فیلترها اعمال شده، خودِ فیلتر سود نه (الگوی شمارش زندهٔ فاست‌ها) */
  profit: number;
}

/** واحد فروش پرتکرار گره — برچسب واحد در فیلتر حجم خرید از اینجا می‌آید؛
 *  برای «همهٔ دسته‌ها» null است (واحد یکتا ندارد) */
export interface PublicCatalogUnitStats {
  unit: string;
  count: number;
}

/** گره انتخابی معتبر گزارش — 'all'، 'unmapped' یا کلید v2 */
type NodeSelection = 'all' | 'unmapped' | { key: string };

// ─── نرمال‌سازی فارسی + توکنایز — پایهٔ تطبیق نام آزاد ────────────────────────

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeFa(input: string): string {
  return input
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TOKEN_SPLIT = /[^\u0600-\u06FF0-9a-zA-Z]+/;

/** آیا نام با نام‌مترادف تطبیق می‌کند؟ تک‌واژه → تطبیق توکن؛ چندواژه → زیررشته.
 *  (۲۹-۱۱) کد مرکبِ عددی مثل سایز لاستیک «900-20» یا گرید «10.00-20» —
 *  توکن‌سازی جداکننده‌اش را می‌بُرد و هرگز به‌عنوان توکن نمی‌نشیند؛ پس
 *  زیررشته‌ای روی نام نرمال‌شده تطبیق می‌خورد */
function matchesAlias(normalizedName: string, tokens: Set<string>, alias: string): boolean {
  const a = normalizeFa(alias);
  if (!a) return false;
  if (a.includes(' ')) return normalizedName.includes(a);
  if (/^[\d][\d\-./]*[-./][\d\-./]*$/.test(a)) return normalizedName.includes(a);
  return tokens.has(a);
}

/** اتریبیوت‌های یک نام — اولین گزینهٔ منطبق هر ویژگی */
export function resolveAttrsForName(
  name: string,
  attrs: TaxonomyAttr[],
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attrs.length) return out;
  const normalized = normalizeFa(name);
  const tokens = new Set(normalized.split(TOKEN_SPLIT).filter(Boolean));
  for (const attr of attrs) {
    for (const opt of attr.options) {
      if (opt.match.some((alias) => matchesAlias(normalized, tokens, alias))) {
        out[attr.key] = opt.label;
        break;
      }
    }
  }
  return out;
}

/** اتریبیوت‌های واقعی یک آگهی — نام‌محور + ویژگی‌های دستیِ فرم (دور ۴):
 *  فروشنده در پنل ویژگی‌های کالا را از اتریبیوت‌های دسته‌اش انتخاب می‌کند
 *  (features با key = کلید یا برچسب ویژگی، value = برچسب گزینه/نام‌مترادف)؛
 *  دستی بر نام‌محور مقدم است؛ مقدار دستی فقط وقتی پذیرفته می‌شود که به یک
 *  گزینهٔ معتبر همان ویژگی بخورد — گزینهٔ «سایر/بدون برند» هم مثل بقیه.
 *  (دور ۶) مقدار آزاد «سایر» — وقتی به هیچ گزینه‌ای نمی‌خورد، متن خودِ
 *  فروشنده همان‌طور خام برگردد تا روی کارت دیده شود و فیلتر «سایر» بگیردش */
export function resolveProductAttrs(
  productName: string,
  features: unknown,
  attrs: TaxonomyAttr[],
): Record<string, string> {
  const out = resolveAttrsForName(productName, attrs);
  if (!attrs.length || !Array.isArray(features)) return out;
  for (const f of features) {
    if (!f || typeof f.key !== 'string' || typeof f.value !== 'string') continue;
    const value = f.value.trim();
    if (!value) continue;
    const attr = attrs.find((a) => a.key === f.key || a.label === f.key);
    if (!attr) continue;
    const opt = attr.options.find(
      (o) => o.label === value || o.match.includes(value),
    );
    if (opt) out[attr.key] = opt.label;
    else out[attr.key] = value;
  }
  return out;
}

/** فیلتر اتریبیوتی — اتریبیوت‌های واقعی (نام + ویژگی‌های دستی — دور ۴) باید
 *  از هر ویژگیِ انتخاب‌شده حداقل یک گزینه بزند */
function passesAttrFilter(
  name: string,
  attrs: TaxonomyAttr[],
  selection: Record<string, Set<string>>,
  features: unknown = [],
): boolean {
  const resolved = resolveProductAttrs(name, features, attrs);
  for (const attr of attrs) {
    const wanted = selection[attr.key];
    if (!wanted || wanted.size === 0) continue;
    const val = resolved[attr.key] ?? '';
    if (wanted.has(val)) continue;
    // (۲۱-۱۲) عددی — مقدار خام داخل باندِ انتخاب‌شده باشد؛ خالی = null
    if (attr.type === 'number') {
      const raw = val
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .trim();
      const num = raw ? Number(raw) : NaN;
      if (
        Number.isFinite(num) &&
        (attr.bands ?? []).some(
          (b) =>
            wanted.has(b.label) &&
            (b.from == null || num >= b.from) &&
            (b.to == null || num < b.to),
        )
      )
        continue;
      return false;
    }
    // (دور ۶) «سایر» — گزینهٔ علامتِ «بقیهٔ برندها/مقادیر»: مقدار آزادِ فرم
    // فروشنده (مثل برند دلخواه که در هیچ گزینه‌ای نیست) هم اینجا بیاید؛
    // آگهیِ اصلاً-بدون-مقدار نمی‌آید («سایر» یعنی دارد، ولی بیرونِ لیست)
    if (val && wanted.has('سایر') && !attr.options.some((o) => o.label === val)) continue;
    return false;
  }
  return true;
}

/**
 * گزارش آگهی‌ها روی تاکسونومی v2 — «صفحهٔ مهاجرت» ادمین.
 *
 * سایت عمومی همچنان روی دستهٔ پاسکال است؛ این سرویس آگهی‌ها را در لحظهٔ
 * خواندن از شناسهٔ پاسکال به کلید v2 می‌برد (جدول نگاشت استاتیک —
 * scripts/gen-taxonomy-map.ts). وقتی مالک سوییچ عمومی را اعلام کند، همین
 * جدول مبنای متریالایز فیلد روی Product خواهد شد.
 */
@Injectable()
export class AdsReportService {
  /** کلید v2 → همهٔ idهای پاسکال زیر همان گره (پرشده از نگاشت استاتیک) */
  private readonly keyToBuskolIds = new Map<string, number[]>();
  /** همهٔ idهای دارای نگاشت — برای گره 'unmapped' */
  private readonly mappedBuskolIds = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly categories: CategoriesService,
    private readonly locations: LocationsService,
    private readonly uploads: UploadsService,
  ) {
    // پیش‌محاسبهٔ معکوس نگاشت — کلید هر دستهٔ پاسکال روی خودش و همهٔ اجدادش
    for (const [bId, key] of Object.entries(BUSKOL_TO_V2)) {
      const id = Number(bId);
      this.mappedBuskolIds.add(id);
      const chain = key.split('.');
      for (let i = 1; i <= chain.length; i++) {
        const k = chain.slice(0, i).join('.');
        const list = this.keyToBuskolIds.get(k) ?? [];
        list.push(id);
        this.keyToBuskolIds.set(k, list);
      }
    }
  }

  // ─── درخت + شمار آگهی‌ها ────────────────────────────────────────────────────

  /** POST /admin/ads-report/getTree — درخت v2 با شمار آگهی هر گره
   *  (۱۴-۱۲ — کندی لود اول صفحهٔ فیلتر: ۶۰ث → ۵دقیقه؛ ابطال همان‌گونه
   *  با تگ products روی هر mutation آگهی فوری است)
   *  (۲۱-۱۲ — بگ شمارش سایدبار /product-list خواستهٔ مالک: «اعداد با تعداد
   *  آگهی‌های واقعی تناسب ندارد») قبلاً فقط groupBy(subCategoryId) بدون
   *  فیلتر وضعیت بود؛ دو عیب: ۱) آگهی‌هایی که فقط category_id دارند (سند
   *  خامِ منتقل‌شده از اطلس، بی sub_category_id) از شمارش می‌افتادند در
   *  حالی که لیستِ همان گره با OR(sub, cat) آنها را نشان می‌داد (درخت ۶۴
   *  می‌گفت، لیست واقعی ۸۶!) ۲) وضعیت‌های غیر confirmed هم شمرده می‌شدند.
   *  حالت شمارش = عین منطق resolveKey لیست عمومی: هر آگهی یک‌بار با کلید
   *  اثربخش resolveKey(sub) ?? resolveKey(cat) و فقط confirmed — عدد هر
   *  گره از این پس دقیقاً همان چیزی است که کاربر با کلیک می‌بیند. */
  async getTree() {
    return this.cache.wrap(
      'ads-report:tree:v2',
      { ttlMs: 5 * 60_000, tags: ['products'] },
      async (): Promise<{
        totalProducts: number;
        mapped: number;
        unmapped: number;
        roots: TaxonomyCountNode[];
      }> => {
        // select خام — findMany مثل mapRows لیست، سندهای بی‌فیلد را هم
        // برمی‌گرداند (groupBy اسنادِ فاقد فیلد را می‌انداخت = ریشهٔ بگ)
        // (۲۲-۱۲) «عدم نمایش» هم مثل وضعیت‌های غیر confirmed از شمارش کنار
        // است — عدد هر گره عین همان چیزی است که لیستِ همان گره نشان می‌دهد
        const rows = await this.prisma.product.findMany({
          where: { status: 'confirmed', ownerPaused: false },
          select: { subCategoryId: true, categoryId: true },
        });

        const counts = new Map<string, number>();
        let mapped = 0;
        const total = rows.length;
        for (const p of rows) {
          const key = this.resolveKey(p.subCategoryId) ?? this.resolveKey(p.categoryId);
          if (!key) continue;
          mapped++;
          const chain = key.split('.');
          for (let i = 1; i <= chain.length; i++) {
            const k = chain.slice(0, i).join('.');
            counts.set(k, (counts.get(k) ?? 0) + 1);
          }
        }

        const build = (nodes: TaxonomyNode[]): TaxonomyCountNode[] =>
          nodes.map((n) => {
            // (۲۹-۱۱) اتریبیوت‌های کامل = درون‌خطی + نگاشت taxonomy-attrs؛
            // در پاسخ عمومی match حذف می‌شود — مترادف‌های نام فقط سمت سرور
            // برای تطبیق نام آزاد آگهی‌ها لازم‌اند (حجم پاسخ درخت را نصف می‌کند)
            // (۲۱-۱۲) گروه/نوع عددی/واحد/باند/strict برای فرم و فیلتر اضافه شد
            // (۲۳-۱۲ ساده‌سازی) filter هم عبور می‌کند — «فیلترهای بیشتر» فرانت
            const attrs = nodeAttrs(n).map(
              ({ key, label, hint, when, options, group, type, unit, bands, strict, filter }) => ({
                key,
                label,
                ...(group ? { group } : {}),
                ...(type && type !== 'select' ? { type } : {}),
                ...(unit ? { unit } : {}),
                ...(strict ? { strict } : {}),
                ...(filter ? { filter } : {}),
                ...(hint ? { hint } : {}),
                ...(when ? { when } : {}),
                ...(bands?.length ? { bands: bands.map((b) => ({ label: b.label })) } : {}),
                options: options.map((o) => ({
                  label: o.label,
                  ...(o.when ? { when: o.when } : {}),
                })),
              }),
            );
            const out: TaxonomyCountNode = {
              key: n.key,
              name: n.name,
              count: counts.get(n.key) ?? 0,
              ...(n.icon ? { icon: n.icon } : {}),
              ...(n.example ? { example: n.example } : {}),
              ...(TAXONOMY_UNIT_BY_KEY[n.key] ? { unit: TAXONOMY_UNIT_BY_KEY[n.key] } : {}),
              ...(attrs.length ? { attrs } : {}),
            };
            if (n.children?.length) out.children = build(n.children);
            return out;
          });

        // (۲۳-۱۲) گزینه‌های پویای «سایر» — چیپ‌هایی که فروشنده‌ها خودشان
        // نوشته‌اند به گرهٔ صاحبِ تعریفِ همان ویژگی می‌چسبند؛ فرم فروشنده
        // و فیلتر عمومی هر دو درخت را می‌خوانند و همین‌جا می‌بینندشان
        const roots = build(TAXONOMY_V2_ROOTS);
        await this.mergeCustomOptionsIntoTree(roots);

        return {
          totalProducts: total,
          mapped,
          unmapped: total - mapped,
          roots,
        };
      },
    );
  }

  /** (۲۳-۱۲ خواستهٔ مالک) گزینه‌های پویای «سایر» در درخت getTree —
   *  رکوردهای CustomAttrOption به گره‌ای می‌چسبند که تعریفِ همان ویژگی
   *  را در زنجیرهٔ categoryKey «برده» است (تعریف ممکن است روی اجدادِ
   *  categoryKey باشد — مثل pack روی agri.fruit) تا chainAttrs فرانت
   *  همان گزینه‌ها را به‌صورت ارثی و بی‌تکرار ببیند؛ سقف ۱۵ گزینه
   *  به‌ازای هر ویژگی، مرتب بر شمارش استفاده */
  private async mergeCustomOptionsIntoTree(roots: TaxonomyCountNode[]) {
    try {
      const rows = await this.prisma.customAttrOption.findMany({
        orderBy: { count: 'desc' },
      });
      if (!rows.length) return;
      const byCat = new Map<string, Map<string, string[]>>();
      for (const r of rows) {
        let m = byCat.get(r.categoryKey);
        if (!m) byCat.set(r.categoryKey, (m = new Map()));
        let list = m.get(r.attrKey);
        if (!list) m.set(r.attrKey, (list = []));
        if (list.length < 15) list.push(r.label);
      }
      for (const [catKey, attrMap] of byCat) {
        // زنجیرهٔ ریشه تا categoryKey — برای یافتن گرهٔ صاحبِ تعریف
        const chain: TaxonomyCountNode[] = [];
        const walkChain = (nodes: TaxonomyCountNode[]): boolean => {
          for (const n of nodes) {
            chain.push(n);
            if (n.key === catKey) return true;
            if (n.children?.length && catKey.startsWith(`${n.key}.`)) {
              if (walkChain(n.children)) return true;
            }
            chain.pop();
          }
          return false;
        };
        if (!walkChain(roots)) continue;
        for (const [attrKey, labels] of attrMap) {
          for (let i = chain.length - 1; i >= 0; i--) {
            const attr = chain[i].attrs?.find((a) => a.key === attrKey);
            if (!attr) continue;
            const known = new Set(attr.options.map((o) => o.label));
            for (const label of labels) {
              if (!known.has(label)) attr.options.push({ label });
            }
            break;
          }
        }
      }
    } catch {
      /* درخت رسمی بدون گزینه‌های پویا هم معتبر است — گره‌ای نپرد */
    }
  }

  /** (۲۳-۱۲ خواستهٔ مالک) اتریبیوت‌های مؤثر + گزینه‌های پویای «سایر» —
   *  مقدارهایی که فروشنده‌های همین گره یا زیردرختش نوشته‌اند، کنار
   *  گزینه‌های رسمی همان ویژگی می‌آیند تا فیلتر عمومی هم بتواندشان
   *  بزند (sanitizeAttrSelection فقط گزینه‌های واقعی را رد می‌کند) */
  private async attrsWithCustomOptions(nodeKey: string): Promise<TaxonomyAttr[]> {
    const attrs = effectiveAttrs(nodeKey);
    if (!attrs.length) return attrs;
    try {
      const rows = await this.prisma.customAttrOption.findMany({
        where: {
          OR: [{ categoryKey: nodeKey }, { categoryKey: { startsWith: `${nodeKey}.` } }],
        },
        orderBy: { count: 'desc' },
      });
      if (!rows.length) return attrs;
      const byAttr = new Map<string, string[]>();
      for (const r of rows) {
        const list = byAttr.get(r.attrKey) ?? [];
        if (list.length < 15) list.push(r.label);
        byAttr.set(r.attrKey, list);
      }
      return attrs.map((a) => {
        const labels = byAttr.get(a.key);
        if (!labels?.length) return a;
        const known = new Set(a.options.map((o) => o.label));
        const extra = labels
          .filter((l) => !known.has(l))
          .map((label) => ({ label, match: [] as string[] }));
        return extra.length ? { ...a, options: [...a.options, ...extra] } : a;
      });
    } catch {
      return attrs;
    }
  }

  // ─── لیست آگهی‌ها با فیلترهای گزارش ────────────────────────────────────────

  /** POST /admin/ads-report/getReport */
  async getReport(dto: GetAdsReportDto) {
    const page = Math.max(1, dto.page ?? 1);
    const perPage = Math.min(60, Math.max(1, dto.perPage ?? 24));
    const selection = this.parseSelection(dto.nodeKey);
    const nodeKey = typeof selection === 'string' ? null : selection?.key ?? null;

    const base: Prisma.ProductWhereInput[] = [
      ...(dto.provinceId ? [{ provinceId: dto.provinceId }] : []),
      ...(dto.cityId ? [{ cityId: dto.cityId }] : []),
    ];
    const s = (dto.search ?? '').trim();
    // (۳۱-۱۲) جستجوی توکنی — همان موتور عمومی؛ ادمین هم عبارت‌های واقعی
    // («قیمت کابل 3در 6 …») را پیدا می‌کند. بدون پلکانه — گزارش باید دقیق باشد.
    if (s) {
      const plan = buildSearchPlan(s);
      if (plan.whereAll) base.push(plan.whereAll as Prisma.ProductWhereInput);
    }

    // شرط گره — همه / نگاشت‌نشده / زیردرخت v2
    if (selection === 'unmapped') {
      base.push({ subCategoryId: { notIn: [...this.mappedBuskolIds] } });
    } else if (nodeKey) {
      const ids = this.keyToBuskolIds.get(nodeKey) ?? [];
      if (ids.length === 0) return this.emptyList(page, perPage, []);
      base.push({ OR: [{ subCategoryId: { in: ids } }, { categoryId: { in: ids } }] });
    }

    // اتریبیوت‌های مؤثر گره + پاک‌سازی انتخاب کاربر
    // (۲۳-۱۲) گزینه‌های پویای «سایر» هم می‌آیند — فیلتر ادمین هم بتواندشان بزند
    const attrs = nodeKey ? await this.attrsWithCustomOptions(nodeKey) : [];
    const attrSelection = this.sanitizeAttrSelection(attrs, dto.attrs);
    const attrActive = Object.keys(attrSelection).length > 0;

    let total: number;
    let rows: Awaited<ReturnType<PrismaService['product']['findMany']>>;
    let counts: Record<string, number>;

    if (attrActive) {
      // نامزدها (با features فرم فروشنده) خوانده می‌شوند، در حافظه تطبیق
      // می‌شوند، بعد صفحه بسته می‌شود
      const candidates = await this.prisma.product.findMany({
        where: { AND: base },
        select: { id: true, productName: true, status: true, features: true },
      });
      const matched = candidates.filter((c) =>
        passesAttrFilter(c.productName, attrs, attrSelection, c.features),
      );
      total = matched.length;

      counts = { pending: 0, confirmed: 0, rejected: 0, deleted: 0, all: matched.length };
      for (const m of matched) counts[m.status] = (counts[m.status] ?? 0) + 1;

      const pageIds = matched
        .slice((page - 1) * perPage, page * perPage)
        .map((m) => m.id);
      rows = pageIds.length
        ? await this.prisma.product.findMany({ where: { id: { in: pageIds } } })
        : [];
      // ترتیب صفحه حفظ شود
      const order = new Map(pageIds.map((id, i) => [id, i]));
      rows = rows
        .slice()
        .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    } else {
      const listWhere: Prisma.ProductWhereInput = base.length ? { AND: base } : {};
      const searchCond = s ? buildSearchPlan(s).whereAll : null;
      // $and خالی در مونگو خطا است → فقط وقتی شرطی هست AND بسته می‌شود
      const countConds: Prisma.ProductWhereInput[] = [
        ...(dto.provinceId ? [{ provinceId: dto.provinceId }] : []),
        ...(dto.cityId ? [{ cityId: dto.cityId }] : []),
        ...(searchCond ? [searchCond as Prisma.ProductWhereInput] : []),
        ...(selection === 'unmapped'
          ? [{ subCategoryId: { notIn: [...this.mappedBuskolIds] } }]
          : nodeKey
            ? [
                {
                  OR: [
                    { subCategoryId: { in: this.keyToBuskolIds.get(nodeKey) ?? [] } },
                    { categoryId: { in: this.keyToBuskolIds.get(nodeKey) ?? [] } },
                  ],
                },
              ]
            : []),
      ];
      const countsWhere: Prisma.ProductWhereInput = countConds.length ? { AND: countConds } : {};

      const byStatus = await this.prisma.product.groupBy({
        by: ['status'],
        _count: { _all: true },
        where: countsWhere,
      });
      counts = { pending: 0, confirmed: 0, rejected: 0, deleted: 0, all: 0 };
      for (const g of byStatus) counts[g.status] = g._count._all;
      counts.all =
        (counts.pending ?? 0) + (counts.confirmed ?? 0) + (counts.rejected ?? 0) + (counts.deleted ?? 0);

      const where: Prisma.ProductWhereInput = { AND: [...base, ...(dto.status ? [{ status: dto.status }] : [])] };
      [total, rows] = await Promise.all([
        this.prisma.product.count({ where }),
        this.prisma.product.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip: (page - 1) * perPage,
          take: perPage,
        }),
      ]);
    }

    return {
      total,
      page,
      perPage,
      pageCount: Math.max(1, Math.ceil(total / perPage)),
      counts,
      attrs,
      items: await this.toRows(rows, attrs.length > 0),
    };
  }

  // ─── لیست عمومی کاتالوگ v2 — صفحهٔ /product-filter ─────────────────────────

  /**
   * POST /catalog/v2/getList — فقط confirmed، بدون تلفن؛ (۲۸-۱۱ طرح تامینان)
   * فیلترها: گره + استان/شهر + جستجو + اتریبیوت‌ها + بازهٔ قیمت + بازهٔ حجم خرید؛
   * سورت: مرتبط‌ترین (پیش‌فرض — امتیاز تطابق) | جدیدترین | ارزان‌ترین | گران‌ترین |
   * کمترین حداقل خرید | بیشترین موجودی.
   *
   * «مرتبط‌ترین» (۲۸-۱۱ دور ۳): امتیاز تطابق سمت سرور — آگهی‌های شهر خودِ کاربر
   * واردشده بالاتر از هم‌استان، هم‌استان بالاتر از بقیه؛ در گره‌های اتریبیوت‌دار
   * کامل بودن ویژگی‌ها (برخورد نام با ویژگی‌های تعریف‌شده) هم امتیاز دارد؛
   * تای‌بریک: نردبان بعد تازگی. امتیاز هرگز به کاربر نمایش نمی‌یابد. مهمان
   * (بدون توکن/شهر) = همان newest.
   *
   * پاسخ افزوده‌های صفحهٔ فیلتر پیشرفته را هم می‌آورد:
   *  • facets — شمارش کنار هر گزینه (استان/شهر/اتریبیوت) + بازهٔ واقعی قیمت/حجم؛
   *  • unit — واحد پرتکرار گره برای برچسب‌های فیلتر حجم؛
   *  • node — نام و مسیر گرهٔ انتخابی (breadcrumbs فرانت).
   *
   * دو مسیر اجرا: گره‌های دارای اتریبیوت (۱۳+ برگ/خانوادهٔ فعلی) نام‌محورند —
   * نامزدها یک‌بار خوانده می‌شوند، همهٔ فیلترها + فاست‌ها در حافظه؛ بقیهٔ گره‌ها
   * خالص SQL می‌مانند (۶۲هزار آگهی «همهٔ دسته‌ها» را به حافظه نمی‌کشیم).
   */
  async getPublicList(dto: GetCatalogListDto, viewerId?: string) {
    const page = Math.max(1, dto.page ?? 1);
    const perPage = Math.min(48, Math.max(1, dto.perPage ?? 24));

    // کلید v2 معتبر یا هیچ — «unmapped» ادمینی اینجا معنا ندارد
    const nodeKey =
      dto.nodeKey && dto.nodeKey !== 'all' && findTaxonomyNode(dto.nodeKey)
        ? dto.nodeKey
        : null;

    const sortKey = dto.sort ?? 'related';
    const priceSort = sortKey === 'price-asc' || sortKey === 'price-desc';
    const moqSort = sortKey === 'moq-asc';

    /** مکان بینندهٔ واردشده — فقط برای امتیاز تطابق «مرتبط‌ترین» (۳۰ث کش) */
    const viewerLoc =
      sortKey === 'related' && viewerId
        ? await this.viewerLocation(viewerId)
        : null;

    // (۳۰-۱۲ سلام‌تامین) حاشیه سود خریدار — کف درصد؛ ۰/منفی = بی‌فیلتر
    const profitMin = dto.profitMin && dto.profitMin > 0 ? Math.min(dto.profitMin, 10_000) : undefined;
    const profitSort = sortKey === 'profit-desc';

    // بازه‌ها — منفی/صفر = نامعتبر
    const priceMin = dto.priceMin && dto.priceMin > 0 ? dto.priceMin : undefined;
    const priceMax = dto.priceMax && dto.priceMax > 0 ? dto.priceMax : undefined;
    const moqMin = dto.moqMin && dto.moqMin > 0 ? dto.moqMin : undefined;
    const moqMax = dto.moqMax && dto.moqMax > 0 ? dto.moqMax : undefined;
    const rangeConds: Prisma.ProductWhereInput[] = [
      ...(priceMin != null ? [{ minSalePrice: { gte: priceMin } }] : []),
      ...(priceMax != null ? [{ minSalePrice: { lte: priceMax } }] : []),
      ...(moqMin != null ? [{ minSaleAmount: { gte: moqMin } }] : []),
      ...(moqMax != null ? [{ minSaleAmount: { lte: moqMax } }] : []),
      // (۳۰-۱۲) حاشیه سود — روی denorm؛ آگهی‌های بدون سود (null) کنار می‌روند
      ...(profitMin != null ? [{ profitPercent: { gte: profitMin } }] : []),
    ];

    // «base» عمداً فاقد بازه‌ها و گاردهای سورت است: بازه‌ها در مسیر SQL به
    // whereٔ لیست می‌روند و در مسیر اتریبیوتی در حافظه اعمال می‌شوند؛ گاردهای
    // «قیمت/حجم تعیین‌نشده» فقط ترتیبِ لیست را صاف می‌کنند و نباید شمارش فاست را خراب کنند
    // (۲۲-۱۲ باگ: «عدم نمایش» فیلتر نشده بود و آگهیِ پنهان‌شدهٔ مالک هنوز در
    // بازار دیده می‌شد — شرطِ عمدِ او باید همه‌جا رعایت شود)
    const base: Prisma.ProductWhereInput[] = [
      { status: 'confirmed' },
      { ownerPaused: false },
      ...(dto.provinceId ? [{ provinceId: dto.provinceId }] : []),
      ...(dto.cityId ? [{ cityId: dto.cityId }] : []),
    ];
    const s = (dto.search ?? '').trim();

    let nodeIds: number[] = [];
    if (nodeKey) {
      nodeIds = this.keyToBuskolIds.get(nodeKey) ?? [];
      if (nodeIds.length === 0) return this.emptyPublicList(page, perPage, nodeKey);
      base.push({ OR: [{ subCategoryId: { in: nodeIds } }, { categoryId: { in: nodeIds } }] });
    }

    if (s) {
      // (۳۱-۱۲) موتور جستجوی توکنی — «قیمت کابل 3در 6 …» و «کابل ۳در۶» و
      // جابه‌جایی واژه‌ها همه پیدا می‌شوند. پلکانی: L1 دقیق (AND همهٔ
      // توکن‌ها)؛ اگر در همین گره/مکان صفر داد → L2 وسیع (OR توکن‌ها +
      // دسته‌های هم‌واژه). شمارش پیش‌پردازنده یک count اضافه می‌کند؛ پاسخ
      // مهمان پشت کش ۶۰ثانیه‌ای می‌نشیند. (بعد از شرط گره تا تصمیمِ
      // پلکانه با فیلتر فعال گره/مکان گرفته شود)
      const plan = buildSearchPlan(s);
      if (plan.whereAll) {
        let exact = true;
        try {
          exact = (await this.prisma.product.count({ where: { AND: [...base, plan.whereAll as Prisma.ProductWhereInput] } })) > 0;
        } catch {
          exact = true; // خطای گذرا → همان L1 دقیق
        }
        if (exact) {
          base.push(plan.whereAll as Prisma.ProductWhereInput);
        } else {
          const catIds = await this.categories.searchCategoryIdsByTokens(plan.tokens, s);
          const broad: Prisma.ProductWhereInput = {
            OR: [
              plan.whereAny as Prisma.ProductWhereInput,
              ...(catIds.length > 0
                ? [{ subCategoryId: { in: catIds } }, { categoryId: { in: catIds } }]
                : []),
            ],
          };
          base.push(broad);
        }
      }
    }

    const attrs = nodeKey ? await this.attrsWithCustomOptions(nodeKey) : [];
    const attrSelection = this.sanitizeAttrSelection(attrs, dto.attrs);

    /** (۲۸-۱۱ دور ۵) شرایط معامله — پاک‌سازی‌شده روی مقادیر مجاز */
    const trade = sanitizeTrade(dto);

    /** شرط بدون مکان — پایهٔ فاست استان/شهر (شمارش بدون فیلتر مکان) */
    const noLocation = base.filter((w) => !('provinceId' in w) && !('cityId' in w));

    let total: number;
    let rows: Awaited<ReturnType<PrismaService['product']['findMany']>>;
    let facets: PublicCatalogFacets;

    if (attrs.length > 0) {
      // ── مسیر اتریبیوت‌محور — گرهٔ دارای اتریبیوت (اندازهٔ محدود به زیردرخت) ──
      // نامزدها بدون مکان/بازه خوانده می‌شوند تا فاست‌ها «به‌جز همین فیلتر» بتوانند؛
      // features (ویژگی‌های دستی فرم پنل — دور ۴) هم می‌آیند: اتریبیوت واقعی
      // هر آگهی = نام + دستی، دستی مقدم
      const candidates = await this.prisma.product.findMany({
        where: { AND: noLocation },
        select: {
          id: true, productName: true, slug: true, features: true, provinceId: true, cityId: true, unit: true,
          minSalePrice: true, minSaleAmount: true, stock: true, isLadder: true, isElevated: true, ladderExpiresAt: true, updatedAt: true,
          // (دور ۵/۷؛ ۲۹-۱۱) شرایط معامله — فیلتر/فاست در حافظه مثل بقیه
          sellerType: true, paymentTypes: true, hasAnalysis: true, shipping: true,
          shippingPayer: true, commissionSale: true,
          consumerUnitAmount: true, consumerUnit: true, consumerPrice: true,
          tieredDiscounts: true, profitPercent: true,
        },
      });

      // اتریبیوت‌های واقعی یک‌بار به‌ازای هر نامزده محاسبه می‌شوند (نام + دستی)؛
      // attrHits = کامل بودن ویژگی‌ها (چند ویژگی از گره پُر شده) — بخشی از امتیاز
      // «مرتبط‌ترین»
      const resolvedMap = new Map<number, Record<string, string>>();
      const enriched = candidates.map((c) => {
        const resolved = resolveProductAttrs(c.productName, c.features, attrs);
        resolvedMap.set(c.id, resolved);
        return {
          ...c,
          attrHits: attrs.reduce((n, attr) => n + (resolved[attr.key] ? 1 : 0), 0),
        };
      });

      /** (۲۱-۱۲) مقدار عددی خام → عدد؛ ارقام فارسی/عربی هم پذیرفته می‌شود؛
       *  رشتهٔ خالی/غیرعددی = null (هیچ باندی نمی‌خورد — نه ۰!) */
      const numericOf = (v: string | undefined): number | null => {
        if (v == null) return null;
        const s = v
          .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
          .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
          .trim();
        if (!s) return null;
        const n = Number(s);
        return Number.isFinite(n) ? n : null;
      };
      /** (۲۱-۱۲) آیا مقدار عددیِ آگهی داخل یک باند است؟ [from, to) */
      const inBand = (v: number, band: { from?: number; to?: number }): boolean =>
        (band.from == null || v >= band.from) && (band.to == null || v < band.to);

      /** آیا آگهی، گزینهٔ خواسته‌شدهٔ یک اتریبیوت را دارد؟ (wanted خالی = بی‌فیلتر) */
      const hitsWanted = (
        c: (typeof enriched)[number],
        attr: TaxonomyAttr,
        wanted?: Set<string>,
      ): boolean => {
        if (!wanted || wanted.size === 0) return true;
        const val = resolvedMap.get(c.id)?.[attr.key] ?? '';
        // (۲۱-۱۲) اتریبیوت عددی — انتخاب‌ها باند‌اند: مقدار خام داخل باند باشد
        if (attr.type === 'number') {
          const num = numericOf(val);
          if (num == null) return false;
          return (attr.bands ?? []).some(
            (b) => wanted.has(b.label) && inBand(num, b),
          );
        }
        return wanted.has(val);
      };

      /** تطبیق کامل یک نامزده — با پرش اختیاری یک گروه فیلتر (فاست/بازه/شرایط معامله) */
      const rangeFilters = { priceMin, priceMax, moqMin, moqMax };
      const matchC = (
        c: (typeof enriched)[number],
        skip: {
          loc?: boolean;
          price?: boolean;
          moq?: boolean;
          attr?: string;
          sellerType?: boolean;
          cheque?: boolean;
          commission?: boolean;
          analysis?: boolean;
          shipping?: boolean;
          profit?: boolean;
        } = {},
      ): boolean => {
        if (!skip.loc) {
          if (dto.provinceId && c.provinceId !== dto.provinceId) return false;
          if (dto.cityId && c.cityId !== dto.cityId) return false;
        }
        // آگهی‌های بی‌مکان (استان/شهر NULL — آگهی‌های قدیمی/بی‌مکان) فقط با
        // فیلتر مکان فعال کنار گذاشته می‌شوند؛ بی‌فیلتر مکان همه می‌آیند
        if (!skip.price && (rangeFilters.priceMin != null || rangeFilters.priceMax != null)) {
          if (c.minSalePrice <= 0) return false;
          if (rangeFilters.priceMin != null && c.minSalePrice < rangeFilters.priceMin) return false;
          if (rangeFilters.priceMax != null && c.minSalePrice > rangeFilters.priceMax) return false;
        }
        if (!skip.moq) {
          if (rangeFilters.moqMin != null && c.minSaleAmount < rangeFilters.moqMin) return false;
          if (rangeFilters.moqMax != null && c.minSaleAmount > rangeFilters.moqMax) return false;
        }
        for (const attr of attrs) {
          if (attr.key === skip.attr || skip.attr === '*') continue;
          if (!hitsWanted(c, attr, attrSelection[attr.key])) return false;
        }
        // (۲۸-۱۱ دور ۵؛ ۲۹-۱۱) شرایط معامله — با پرش اختیاری خودشان (فاست)؛
        // مقدار ذخیره‌شده نرمال می‌شود (کشاورز ← تولیدکننده) تا فیلتر/شمارش یکی باشد
        if (
          !skip.sellerType &&
          trade.sellerTypes.length &&
          !trade.sellerTypes.includes(normSeller(c.sellerType) ?? '')
        ) {
          return false;
        }
        // (۳۰-۱۲ سلام‌تامین) حاشیه سود — فیلتر درصدی روی denorm؛ آگهی‌های
        // بدون سود (null) با فیلتر فعال کنار می‌روند
        if (!skip.profit && profitMin != null && (c.profitPercent ?? -1) < profitMin) {
          return false;
        }
        // (دور ۷) سوییچ «پرداخت چکی» — آگهی باید چک سررسید را پذیرفته باشد
        if (!skip.cheque && trade.chequeOnly && !(c.paymentTypes ?? []).includes(CHEQUE_LABEL)) {
          return false;
        }
        // (دور ۷) سوییچ «فروش حق‌العمل‌کاری»
        if (!skip.commission && trade.commissionOnly && !c.commissionSale) {
          return false;
        }
        if (!skip.analysis && trade.analysisOnly && !c.hasAnalysis) return false;
        if (
          !skip.shipping &&
          trade.shippingOnly &&
          (!c.shipping || (trade.shippingPayer && c.shippingPayer !== trade.shippingPayer))
        ) {
          return false;
        }
        return true;
      };

      const list = enriched.filter((c) => matchC(c));

      /** (۱۳-۱۲ — خواستهٔ مالک) fallback نیمه‌مطابق: با فیلتر attrs/شرایط
       *  خیلی تنگ، match کامل خالی می‌شود در حالی که آگهی در دسته هست. به‌جای
       *  «آیتمی وجود ندارد»، همان دسته بدون فیلتر اتریبیوت برگردد — مرتب:
       *  نردبان ← ویژه ← بیشترین برخورد ویژگی (attrHits) ← تازگی؛
       *  آگهی‌های مطابقِ کامل همیشه بالاتر از نیمه‌مطابق‌ها می‌مانند. */
      const hasAttrFilters =
        Object.keys(attrSelection).length > 0 ||
        trade.sellerTypes.length > 0 ||
        trade.chequeOnly ||
        trade.commissionOnly ||
        trade.analysisOnly ||
        trade.shippingOnly ||
        priceMin != null ||
        priceMax != null ||
        moqMin != null ||
        moqMax != null ||
        profitMin != null;
      const listPartial = hasAttrFilters && list.length === 0
        ? enriched.filter((c) => matchC(c, { attr: '*', price: true, moq: true, sellerType: true, cheque: true, commission: true, analysis: true, shipping: true, profit: true }))
        : [];
      const effectiveList = list.length > 0
        ? list
        : hasAttrFilters && listPartial.length > 0
          ? listPartial
          : enriched.filter((c) => matchC(c, { attr: '*', price: true, moq: true, sellerType: true, cheque: true, commission: true, analysis: true, shipping: true, profit: true }));

      total = effectiveList.length;
      // مطابق‌های کامل همیشه اول؛ بعد نیمه‌مطابق‌ها (با امتیاز attrHits نزولی)
      const partialRank = new Map(effectiveList.map((c) => [c.id, list.some((m) => m.id === c.id) ? 0 : 1]));
      effectiveList.sort((a, b) => {
        const ra = partialRank.get(a.id) ?? 1;
        const rb = partialRank.get(b.id) ?? 1;
        if (ra !== rb) return ra - rb;
        const byRelevance = this.inMemorySorter(sortKey, viewerLoc);
        return byRelevance(a, b);
      });
      const pageIds = effectiveList.slice((page - 1) * perPage, page * perPage).map((c) => c.id);
      rows = pageIds.length
        ? await this.prisma.product.findMany({ where: { id: { in: pageIds } } })
        : [];
      const order = new Map(pageIds.map((id, i) => [id, i]));
      rows = rows
        .slice()
        .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

      // ── فاست‌ها (به‌جز همین فیلتر) — الگوی شمارش زندهٔ دیوار/تامینان ──
      const noLoc = enriched.filter((c) => matchC(c, { loc: true }));
      // بی‌مکان‌ها (null) زیر کلید null شمرده می‌شوند — locRows فیلترش می‌کند
      const provinceCount = new Map<number | null, number>();
      const cityCount = new Map<number | null, number>();
      for (const c of noLoc) {
        provinceCount.set(c.provinceId, (provinceCount.get(c.provinceId ?? -1) ?? 0) + 1);
        cityCount.set(c.cityId, (cityCount.get(c.cityId ?? -1) ?? 0) + 1);
      }

      // شمارش هر اتریبیوت با بقیهٔ فیلترها (به‌جز خودش)
      const attrCounts: Record<string, Record<string, number>> = {};
      for (const attr of attrs) {
        const subset = enriched.filter((c) => matchC(c, { attr: attr.key }));
        const counts: Record<string, number> = {};
        // (۲۱-۱۲) عددی — شمارش روی باند‌ها؛ گزینه‌ای ندارد
        if (attr.type === 'number') {
          for (const b of attr.bands ?? []) {
            counts[b.label] = subset.filter((c) => {
              const num = numericOf(resolvedMap.get(c.id)?.[attr.key] ?? '');
              return num != null && inBand(num, b);
            }).length;
          }
          attrCounts[attr.key] = counts;
          continue;
        }
        for (const opt of attr.options) {
          counts[opt.label] = subset.filter(
            (c) => resolvedMap.get(c.id)?.[attr.key] === opt.label,
          ).length;
        }
        attrCounts[attr.key] = counts;
      }

      // (۲۸-۱۱ دور ۵؛ ۲۹-۱۱) فاست شرایط معامله — بقیهٔ فیلترها به‌جز خودِ هر
      // گزینه؛ «نامشخص» شمرده نمی‌شود؛ برچسب‌های قدیمی زیر برچسب فعلی شمرده می‌شوند
      const sellerTypeCounts: Record<string, number> = {};
      for (const label of SELLER_TYPE_OPTIONS) {
        if (Object.prototype.hasOwnProperty.call(SELLER_TYPE_ALIASES, label)) continue;
        const subset = enriched.filter((c) => matchC(c, { sellerType: true }));
        sellerTypeCounts[label] = subset.filter((c) => normSeller(c.sellerType) === label).length;
      }
      // (دور ۷) سوییچ‌ها: چکی / حق‌العمل‌کاری — شمارش با بقیهٔ فیلترها به‌جز خودشان
      const chequeCount = enriched
        .filter((c) => matchC(c, { cheque: true }))
        .filter((c) => (c.paymentTypes ?? []).includes(CHEQUE_LABEL)).length;
      const commissionCount = enriched
        .filter((c) => matchC(c, { commission: true }))
        .filter((c) => c.commissionSale).length;
      const analysisCount = enriched
        .filter((c) => matchC(c, { analysis: true }))
        .filter((c) => c.hasAnalysis).length;
      const shippingCount = enriched
        .filter((c) => matchC(c, { shipping: true }))
        .filter((c) => c.shipping).length;
      const shippingBuyerCount = enriched
        .filter((c) => matchC(c, { shipping: true }))
        .filter((c) => c.shipping && c.shippingPayer === 'خریدار').length;
      const shippingSellerCount = enriched
        .filter((c) => matchC(c, { shipping: true }))
        .filter((c) => c.shipping && c.shippingPayer === 'فروشنده').length;
      // (۳۰-۱۲) شمار آگهی‌های با حاشیه سود اعلام‌شده — بقیهٔ فیلترها جز خودِ سود
      const profitCount = enriched
        .filter((c) => matchC(c, { profit: true }))
        .filter((c) => c.profitPercent != null).length;

      // بازهٔ واقعی قیمت/حجم در همین گره — پلیس‌هولدر فرم بازه در فرانت
      const boundsSet = enriched.filter((c) => matchC(c, { price: true, moq: true }));
      const priced = boundsSet.filter((c) => c.minSalePrice > 0).map((c) => c.minSalePrice);
      const moqs = boundsSet.filter((c) => c.minSaleAmount > 0).map((c) => c.minSaleAmount);

      facets = {
        ...(await this.locRows(provinceCount, cityCount)),
        attrs: attrCounts,
        trade: {
          sellerTypes: sellerTypeCounts,
          cheque: chequeCount,
          commission: commissionCount,
          analysis: analysisCount,
          shipping: shippingCount,
          shippingBuyer: shippingBuyerCount,
          shippingSeller: shippingSellerCount,
        },
        profit: profitCount,
        price: {
          min: priced.length ? Math.min(...priced) : null,
          max: priced.length ? Math.max(...priced) : null,
        },
        moq: {
          min: moqs.length ? Math.min(...moqs) : null,
          max: moqs.length ? Math.max(...moqs) : null,
        },
      };
    } else {
      // ── مسیر SQL خالص — گره بدون اتریبیوت یا «همهٔ دسته‌ها» ──
      // بازه‌ها + گاردهای سورت + شرایط معامله (دور ۵) فقط به whereٔ لیست می‌روند
      const tConds = tradeConds(trade);
      const where: Prisma.ProductWhereInput = {
        AND: [
          ...base,
          ...rangeConds,
          ...tConds,
          ...(priceSort ? [{ minSalePrice: { gt: 0 } }] : []),
          ...(moqSort ? [{ minSaleAmount: { gt: 0 } }] : []),
          // (۳۰-۱۲) سورت سود فقط بین آگهی‌های دارای حاشیه سود اعلام‌شده
          ...(profitSort ? [{ profitPercent: { not: null } }] : []),
        ],
      };

      if (sortKey === 'related') {
        // ── «مرتبط‌ترین» (۲۱-۱۲ بازنگری مالک): نردبان همیشه بالاتر، بعد
        //    ویژه‌ها، بعد بقیه با فرمول تطابق (شهر خودِ بیننده ← استان ←
        //    تازگی). نردبان/ویژه‌های هر گره کم‌شمارند ⇒ کلشان یک‌بار خوانده
        //    و در حافظه با همان فرمول مرتب می‌شوند؛ بقیهٔ ۶۲هزارتایی هرگز
        //    به حافظه نمی‌آید — صفحه از روی مرز پاره‌ها برش می‌خورد.
        const now = new Date();
        // نردبانِ منقضی دیگر نردبان نیست (همان گارد لیست‌های دیگر)
        const ladderWhere: Prisma.ProductWhereInput = {
          AND: [...base, ...rangeConds, ...tConds, { isLadder: true }, { ladderExpiresAt: { gt: now } }],
        };
        const elevatedWhere: Prisma.ProductWhereInput = {
          AND: [...base, ...rangeConds, ...tConds, { isElevated: true }, { OR: [{ isLadder: false }, { ladderExpiresAt: { lte: now } }] }],
        };
        // «بقیه» = نه نردبانِ فعال، نه ویژه
        const restConds: Prisma.ProductWhereInput[] = [
          ...base,
          ...rangeConds,
          ...tConds,
          { isElevated: false },
          { OR: [{ isLadder: false }, { ladderExpiresAt: { lte: now } }] },
        ];
        const [ladderRows, elevatedRows, restCount] = await Promise.all([
          this.prisma.product.findMany({ where: ladderWhere, orderBy: [{ isElevated: 'desc' }, { updatedAt: 'desc' }] }),
          this.prisma.product.findMany({ where: elevatedWhere, orderBy: { updatedAt: 'desc' } }),
          this.prisma.product.count({ where: { AND: restConds } }),
        ]);
        const v = viewerLoc ?? null;
        const matchKey = (p: { provinceId: number | null; cityId: number | null }) =>
          (v?.cityId != null && p.cityId === v.cityId ? 2 : 0) +
          (v?.provinceId != null && p.provinceId === v.provinceId ? 1 : 0);
        const ladders = [...ladderRows].sort(
          (a, b) => matchKey(b) - matchKey(a) || b.updatedAt.getTime() - a.updatedAt.getTime(),
        );
        const elevateds = [...elevatedRows].sort(
          (a, b) => matchKey(b) - matchKey(a) || b.updatedAt.getTime() - a.updatedAt.getTime(),
        );

        const headCount = ladders.length + elevateds.length;
        total = headCount + restCount;
        const skip = (page - 1) * perPage;
        // برش صفحه روی سه پارهٔ به‌هم‌چسبیده: [نردبان‌ها، ویژه‌ها، بقیه] —
        // بازهٔ صفحه [skip, skip+perPage) روی مرز پاره‌ها می‌افتد
        const pageStart = Math.max(skip, headCount);
        const pageEnd = Math.min(skip + perPage, total);
        const restSkip = Math.max(0, pageStart - headCount);
        const needRest = Math.max(0, pageEnd - pageStart);
        let rest: typeof rows = [];
        if (needRest > 0) {
          if (v?.cityId != null) {
            // بقیه با فرمول تطابق — دو زیرپارهٔ SQL: شهر خودِ بیننده، بعد
            // سایر شهرها؛ در هر زیرپاره فقط تازگی (نردبان/ویژه جدا شده‌اند)
            const cityOf = v.cityId;
            const whereA: Prisma.ProductWhereInput = { AND: [...restConds, { cityId: cityOf }] };
            const whereB: Prisma.ProductWhereInput = { AND: [...restConds, { cityId: { not: cityOf } }] };
            const [countA, countB] = await Promise.all([
              this.prisma.product.count({ where: whereA }),
              this.prisma.product.count({ where: whereB }),
            ]);
            const takeA = Math.max(0, Math.min(needRest, countA - restSkip));
            const skipB = Math.max(0, restSkip - countA);
            const takeB = Math.max(0, Math.min(needRest - takeA, countB - skipB));
            const [rowsA, rowsB] = await Promise.all([
              takeA > 0
                ? this.prisma.product.findMany({ where: whereA, orderBy: { updatedAt: 'desc' }, skip: restSkip, take: takeA })
                : Promise.resolve([]),
              takeB > 0
                ? this.prisma.product.findMany({ where: whereB, orderBy: { updatedAt: 'desc' }, skip: skipB, take: takeB })
                : Promise.resolve([]),
            ]);
            rest = [...rowsA, ...rowsB];
          } else {
            rest = await this.prisma.product.findMany({
              where: { AND: restConds },
              orderBy: { updatedAt: 'desc' },
              skip: restSkip,
              take: needRest,
            });
          }
        }
        // برش دقیق صفحه از سه پاره (نردبان/ویژه ممکن است صفحه‌ای را کامل بگیرند)
        const from = skip;
        const to = skip + perPage;
        const head = [...ladders, ...elevateds];
        rows = [
          ...head.slice(Math.max(0, from), Math.max(0, Math.min(to, headCount))),
          ...rest,
        ];
      } else {
        const orderBy: Prisma.ProductOrderByWithRelationInput[] =
          sortKey === 'price-asc'
            ? [{ minSalePrice: 'asc' }, { updatedAt: 'desc' }]
            : sortKey === 'price-desc'
              ? [{ minSalePrice: 'desc' }, { updatedAt: 'desc' }]
              : sortKey === 'profit-desc'
                ? [{ profitPercent: 'desc' }, { updatedAt: 'desc' }]
                : sortKey === 'moq-asc'
                ? [{ minSaleAmount: 'asc' }, { updatedAt: 'desc' }]
                : sortKey === 'stock-desc'
                  ? [{ stock: 'desc' }, { updatedAt: 'desc' }]
                  // related بدون بیننده (مهمان) = جدیدترین با نردبان ← ویژه ← تازگی
                  : [{ isLadder: 'desc' }, { isElevated: 'desc' }, { updatedAt: 'desc' }];
        [total, rows] = await Promise.all([
          this.prisma.product.count({ where }),
          this.prisma.product.findMany({
            where,
            orderBy,
            skip: (page - 1) * perPage,
            take: perPage,
          }),
        ]);
      }

      // فاست‌های SQL — groupBy ارزان روی ستون‌های فهرست‌شده
      // مکان از شرط فاست حذف می‌شود تا همهٔ استان‌ها شمرده شوند؛ بازه‌ها +
      // شرایط معامله می‌مانند (فاست استان/شهر همهٔ فیلترهای غیرمکان را می‌بیند)
      const facetWhere: Prisma.ProductWhereInput = { AND: [...noLocation, ...rangeConds, ...tConds] };
      // بازهٔ واقعی — شرط با مکان و بدون بازه‌ها
      const boundsWhere: Prisma.ProductWhereInput = { AND: base };
      const [
        byProvince,
        byCity,
        priceAgg,
        moqAgg,
        bySellerType,
        payCheque,
        commissionN,
        analysisN,
        shippingN,
        shippingBuyerN,
        shippingSellerN,
        profitN,
      ] = await Promise.all([
          this.prisma.product.groupBy({ by: ['provinceId'], _count: { _all: true }, where: facetWhere }),
          this.prisma.product.groupBy({ by: ['cityId'], _count: { _all: true }, where: facetWhere }),
          this.prisma.product.aggregate({
            where: { ...boundsWhere, minSalePrice: { gt: 0 } },
            _min: { minSalePrice: true },
            _max: { minSalePrice: true },
          }),
          this.prisma.product.aggregate({
            where: { ...boundsWhere, minSaleAmount: { gt: 0 } },
            _min: { minSaleAmount: true },
            _max: { minSaleAmount: true },
          }),
          // ── (دور ۵) فاست شرایط معامله — هر گروه با «بقیهٔ فیلترها به‌جز خودش» ──
          // نوع فروشنده: همهٔ شرط‌ها جز sellerType (null = نامشخص، شمرده نمی‌شود)
          this.prisma.product.groupBy({
            by: ['sellerType'],
            _count: { _all: true },
            where: {
              AND: [
                ...noLocation,
                ...rangeConds,
                ...tradeConds({ ...trade, sellerTypes: [] }),
              ],
            },
          }),
          // (دور ۷) پرداخت چکی — یک شمارش (سوییچ؛ پیش‌فرض نقد شمرده نمی‌شود)
          this.prisma.product.count({
            where: {
              AND: [
                ...noLocation,
                ...rangeConds,
                ...tradeConds({ ...trade, chequeOnly: false }),
                { paymentTypes: { has: CHEQUE_LABEL } },
              ],
            },
          }),
          // (دور ۷) فروش حق‌العمل‌کاری
          this.prisma.product.count({
            where: {
              AND: [
                ...noLocation,
                ...rangeConds,
                ...tradeConds({ ...trade, commissionOnly: false }),
                { commissionSale: true },
              ],
            },
          }),
          this.prisma.product.count({
            where: {
              AND: [...noLocation, ...rangeConds, ...tradeConds({ ...trade, analysisOnly: false }), { hasAnalysis: true }],
            },
          }),
          this.prisma.product.count({
            where: {
              AND: [...noLocation, ...rangeConds, ...tradeConds({ ...trade, shippingOnly: false }), { shipping: true }],
            },
          }),
          // (۲۹-۱۱) هزینهٔ ارسال با خریدار/فروشنده — فقط آگهی‌های ارسال‌دار
          this.prisma.product.count({
            where: {
              AND: [...noLocation, ...rangeConds, ...tradeConds({ ...trade, shippingOnly: false }), { shipping: true, shippingPayer: 'خریدار' }],
            },
          }),
          this.prisma.product.count({
            where: {
              AND: [...noLocation, ...rangeConds, ...tradeConds({ ...trade, shippingOnly: false }), { shipping: true, shippingPayer: 'فروشنده' }],
            },
          }),
          // (۳۰-۱۲ سلام‌تامین) شمار آگهی‌های با حاشیه سود — بدون فیلتر خودِ سود
          this.prisma.product.count({
            where: {
              AND: [
                ...noLocation,
                ...rangeConds.filter((w) => !('profitPercent' in w)),
                ...tConds,
                { profitPercent: { not: null } },
              ],
            },
          }),
        ]);
      // groupBy ممکن است گروه null بیاورد (آگهی بی‌مکان) — locRows فیلترش می‌کند
      const provinceCount = new Map<number | null, number>();
      for (const g of byProvince) provinceCount.set(g.provinceId, g._count._all);
      const cityCount = new Map<number | null, number>();
      for (const g of byCity) cityCount.set(g.cityId, g._count._all);
      // (۲۹-۱۱) برچسب‌های قدیمی زیر برچسب فعلی شمرده می‌شوند (کشاورز ← تولیدکننده)
      const sellerTypeCounts: Record<string, number> = {};
      for (const g of bySellerType) {
        const label = normSeller(g.sellerType);
        if (label) sellerTypeCounts[label] = (sellerTypeCounts[label] ?? 0) + g._count._all;
      }
      facets = {
        ...(await this.locRows(provinceCount, cityCount)),
        attrs: {},
        trade: {
          sellerTypes: sellerTypeCounts,
          cheque: payCheque,
          commission: commissionN,
          analysis: analysisN,
          shipping: shippingN,
          shippingBuyer: shippingBuyerN,
          shippingSeller: shippingSellerN,
        },
        profit: profitN,
        price: {
          min: priceAgg._min.minSalePrice ?? null,
          max: priceAgg._max.minSalePrice ?? null,
        },
        moq: {
          min: moqAgg._min.minSaleAmount ?? null,
          max: moqAgg._max.minSaleAmount ?? null,
        },
      };
    }

    // واحد پرتکرار گره — همیشه از خود زیردرخت (بدون جستجو/فیلتر) تا برچسب پایدار بماند
    const unitStats = nodeKey
      ? await this.prisma.product.groupBy({
          by: ['unit'],
          _count: { _all: true },
          where: {
            status: 'confirmed',
            ownerPaused: false,
            OR: [{ subCategoryId: { in: nodeIds } }, { categoryId: { in: nodeIds } }],
          },
          orderBy: { _count: { unit: 'desc' } },
          take: 6,
        })
      : [];

    return {
      total,
      page,
      perPage,
      pageCount: Math.max(1, Math.ceil(total / perPage)),
      node: nodeKey ? this.nodeInfo(nodeKey) : null,
      attrs,
      unit: unitStats.length
        ? { top: unitStats[0].unit, list: unitStats.map((u) => ({ unit: u.unit, count: u._count._all })) }
        : null,
      facets,
      items: await this.toPublicRows(rows, attrs.length > 0),
    };
  }

  /** (۱۴-۱۲ — کندی صفحهٔ فیلتر) کش کوتاه نتیجهٔ getList برای مهمان‌ها:
   *  نتیجهٔ ~۱۵ کوئری فاست روی ۶۲k ردیف را ۶۰ث نگه می‌دارد؛ ابطال تگ products
   *  با هر نوشتن روی آگهی‌ها (ثبت/تأیید/ویرایش) کش را فوراً می‌ریزد تا شمارش‌ها
   *  کهنه نماند. کاربرِ واردشده کش نمی‌شود — سورت «مرتبط‌ترین» شخصی است. */
  async getPublicListCached(dto: GetCatalogListDto, viewerId?: string) {
    if (viewerId) return this.getPublicList(dto, viewerId);
    const key = `catalog:v2:list:${JSON.stringify({
      n: dto.nodeKey ?? '',
      p: dto.page ?? 1,
      pp: dto.perPage ?? 24,
      pv: dto.provinceId ?? 0,
      ci: dto.cityId ?? 0,
      s: (dto.search ?? '').trim(),
      a: dto.attrs ?? {},
      pmin: dto.priceMin ?? 0,
      pmax: dto.priceMax ?? 0,
      mmin: dto.moqMin ?? 0,
      mmax: dto.moqMax ?? 0,
      st: dto.sellerTypes ?? [],
      ch: dto.chequeOnly ?? false,
      co: dto.commissionOnly ?? false,
      an: dto.analysisOnly ?? false,
      sh: dto.shippingOnly ?? false,
      sp: dto.shippingPayer ?? '',
      so: dto.sort ?? 'related',
      pf: dto.profitMin ?? 0,
    })}`;
    return this.cache.wrap(key, { ttlMs: TTL.MINUTE, tags: ['products'] }, () =>
      this.getPublicList(dto),
    );
  }

  /** سورت درون‌حافظه‌ای مسیر اتریبیوتی — آگهی‌های «تماس بگیرید» (۰) انتهای سورت قیمت؛
   *  related = امتیاز تطابق: شهر بیننده ۱۰۰ / هم‌استان ۴۰ / هر ویژگیِ برخوردهٔ نام ۱؛
   *  تای‌بریک: نردبان بعد تازگی (خواستهٔ مالک ۲۸-۱۱ دور ۳) */
  /** سورت درون‌حافظه‌ای مسیر اتریبیوتی — آگهی‌های «تماس بگیرید» (۰) انتهای سورت قیمت؛
   *  related = امتیاز تطابق: شهر بیننده ۱۰۰ / هم‌استان ۴۰ / هر ویژگیِ برخوردهٔ نام ۱؛
   *  تای‌بریک: نردبان ← ویژه ← تازگی (خواستهٔ مالک ۲۸-۱۱ دور ۳ + ۱۳-۱۲:
   *  نردبان‌ها و ویژه‌ها همیشه اول، مشروط به سازگاری با فیلترهای جاری) */
  private inMemorySorter(
    sortKey: string,
    viewerLoc?: { provinceId?: number; cityId?: number } | null,
  ) {
    if (sortKey === 'related') {
      // (۲۱-۱۲ بازنگری مالک): نردبان (فعال) همیشه اول، بعد ویژه‌ها، بعد
      // فرمول تطابق (شهر ← استان ← کامل‌بودن ویژگی‌ها) و تازگی
      const v = viewerLoc ?? null;
      const score = (c: { provinceId?: number | null; cityId?: number | null; attrHits: number }) =>
        (v?.cityId != null && c.cityId === v.cityId ? 100 : 0) +
        (v?.provinceId != null && c.provinceId === v.provinceId ? 40 : 0) +
        c.attrHits;
      type Rel = { provinceId?: number | null; cityId?: number | null; attrHits: number; isLadder: boolean; isElevated: boolean; ladderExpiresAt?: Date | null; updatedAt: Date };
      const liveLadder = (x: Rel) => x.isLadder && (!x.ladderExpiresAt || x.ladderExpiresAt.getTime() > Date.now());
      return (a: Rel, b: Rel) =>
        Number(liveLadder(b)) - Number(liveLadder(a)) ||
        Number(b.isElevated) - Number(a.isElevated) ||
        score(b) - score(a) ||
        b.updatedAt.getTime() - a.updatedAt.getTime();
    }
    if (sortKey === 'profit-desc') {
      return (
        a: { profitPercent?: number | null; updatedAt: Date },
        b: { profitPercent?: number | null; updatedAt: Date },
      ) =>
        (b.profitPercent ?? -1) - (a.profitPercent ?? -1) ||
        b.updatedAt.getTime() - a.updatedAt.getTime();
    }
    switch (sortKey) {
      case 'price-asc':
        return (a: { minSalePrice: number; updatedAt: Date }, b: { minSalePrice: number; updatedAt: Date }) =>
          (a.minSalePrice || Infinity) - (b.minSalePrice || Infinity) ||
          b.updatedAt.getTime() - a.updatedAt.getTime();
      case 'price-desc':
        return (a: { minSalePrice: number; updatedAt: Date }, b: { minSalePrice: number; updatedAt: Date }) =>
          b.minSalePrice - a.minSalePrice ||
          b.updatedAt.getTime() - a.updatedAt.getTime();
      case 'moq-asc':
        return (a: { minSaleAmount: number }, b: { minSaleAmount: number }) =>
          (a.minSaleAmount || Infinity) - (b.minSaleAmount || Infinity);
      case 'stock-desc':
        return (a: { stock: number }, b: { stock: number }) => b.stock - a.stock;
      default:
        return (a: { isLadder: boolean; isElevated: boolean; updatedAt: Date }, b: { isLadder: boolean; isElevated: boolean; updatedAt: Date }) =>
          Number(b.isLadder) - Number(a.isLadder) ||
          Number(b.isElevated) - Number(a.isElevated) ||
          b.updatedAt.getTime() - a.updatedAt.getTime();
    }
  }

  /** نام و مسیر گره برای پاسخ — breadcrumb فرانت بدون درخت کامل */
  private nodeInfo(key: string) {
    return { key, name: findTaxonomyNode(key)?.name ?? key, path: taxonomyPath(key) };
  }

  /** مکان بینندهٔ واردشده (city/province) — فقط برای امتیاز «مرتبط‌ترین»؛
   *  ۳۰ث کش (همان TTL SHORT) تا هر اسکرول بی‌دیه DB نزند */
  private async viewerLocation(viewerId: string): Promise<{ provinceId?: number; cityId?: number } | null> {
    return this.cache.wrap(
      `catalog:v2:viewer:${viewerId}`,
      { ttlMs: TTL.SHORT },
      () =>
        this.prisma.user
          .findUnique({
            where: { id: viewerId },
            select: { isActive: true, provinceId: true, cityId: true },
          })
          .then((u) =>
            u && u.isActive && u.cityId != null
              ? { provinceId: u.provinceId ?? undefined, cityId: u.cityId }
              : null,
          ),
    );
  }

  /** تبدیل شمارش خام استان/شهر به ردیف‌های نام‌دار فاست */
  private async locRows(
    provinceCount: Map<number | null, number>,
    cityCount: Map<number | null, number>,
  ): Promise<{ provinces: { id: number; name: string; count: number }[]; cities: { id: number; name: string; count: number }[] }> {
    const provinceIds = [...provinceCount.keys()].filter((id): id is number => id != null);
    const cityIds = [...cityCount.keys()].filter((id): id is number => id != null);
    if (!provinceIds.length && !cityIds.length) return { provinces: [], cities: [] };
    const names = await this.locations.getNames(provinceIds, cityIds);
    const UNKNOWN = '—';
    return {
      provinces: provinceIds
        .map((id) => ({ id, name: names.provinces.get(id) ?? UNKNOWN, count: provinceCount.get(id) ?? 0 }))
        .sort((a, b) => b.count - a.count),
      cities: cityIds
        .map((id) => ({ id, name: names.cities.get(id) ?? UNKNOWN, count: cityCount.get(id) ?? 0 }))
        .sort((a, b) => b.count - a.count),
    };
  }

  // ─── داخلی ─────────────────────────────────────────────────────────────────

  /** resolve یک دستهٔ پاسکال → کلید v2 (id، بعد نام — مقاوم در برابر ایمپورت‌های تازه) */
  private resolveKey(buskolId: number, name?: string): string | null {
    return BUSKOL_TO_V2[buskolId] ?? (name ? BUSKOL_NAME_TO_V2[normalizeFa(name)] ?? null : null);
  }

  private parseSelection(nodeKey?: string): NodeSelection {
    if (!nodeKey || nodeKey === 'all') return 'all';
    if (nodeKey === 'unmapped') return 'unmapped';
    if (!findTaxonomyNode(nodeKey)) {
      throw AppError.notFound('گره دسته‌بندی جدید یافت نشد.');
    }
    // (۲۳-۱۲) کلیدهای قدیمیِ جابه‌جاشده (مثل agri.fruit.banana) → کلید فعلی؛
    // شمارش/فیلتر/فاست همه روی نگاشت بازتولیدشدهٔ کلیدهای جدید کار می‌کنند
    return { key: canonicalV2Key(nodeKey) };
  }

  /** انتخاب اتریبیوت کاربر را به گزینه‌های واقعی تاکسونومی محدود می‌کند */
  private sanitizeAttrSelection(
    attrs: TaxonomyAttr[],
    raw?: Record<string, string[]>,
  ): Record<string, Set<string>> {
    const out: Record<string, Set<string>> = {};
    if (!raw || !attrs.length) return out;
    for (const attr of attrs) {
      const wanted = raw[attr.key];
      if (!Array.isArray(wanted)) continue;
      // (۲۱-۱۲) اتریبیوت عددی — انتخاب = باند
      if (attr.type === 'number') {
        const bandLabels = new Set((attr.bands ?? []).map((b) => b.label));
        const picked = wanted.filter((w) => bandLabels.has(w));
        if (picked.length) out[attr.key] = new Set(picked);
        continue;
      }
      const labels = new Set(attr.options.map((o) => o.label));
      const picked = wanted.filter((w) => labels.has(w));
      if (picked.length) out[attr.key] = new Set(picked);
    }
    return out;
  }

  private emptyList(page: number, perPage: number, attrs: TaxonomyAttr[]) {
    return {
      total: 0,
      page,
      perPage,
      pageCount: 1,
      counts: { pending: 0, confirmed: 0, rejected: 0, deleted: 0, all: 0 },
      attrs,
      items: [] as AdsReportRow[],
    };
  }

  private emptyPublicList(page: number, perPage: number, nodeKey: string) {
    return {
      total: 0,
      page,
      perPage,
      pageCount: 1,
      node: nodeKey ? this.nodeInfo(nodeKey) : null,
      attrs: [] as TaxonomyAttr[],
      unit: null,
      facets: {
        provinces: [],
        cities: [],
        attrs: {},
        price: { min: null, max: null },
        moq: { min: null, max: null },
        trade: {
          sellerTypes: {},
          cheque: 0,
          commission: 0,
          analysis: 0,
          shipping: 0,
          shippingBuyer: 0,
          shippingSeller: 0,
        },
        profit: 0,
      } satisfies PublicCatalogFacets,
      items: [] as PublicCatalogRow[],
    };
  }

  /** نسخهٔ عمومی toRows — بدون تلفن/وضعیت/مسیر ادمینی */
  private async toPublicRows(
    rows: Array<{
      id: number; productName: string; slug: string; status: string; categoryId: number; subCategoryId: number;
      provinceId: number | null; cityId: number | null; userId: string; stock: number; minSaleAmount: number;
      minSalePrice: number; unit: string; isLadder: boolean; isElevated: boolean; viewCount: number;
      createdAt: Date; updatedAt: Date;
      sellerType?: string | null; paymentTypes?: string[]; hasAnalysis?: boolean; shipping?: boolean;
      shippingPayer?: string | null;
      commissionSale?: boolean;
      consumerUnitAmount?: number | null; consumerUnit?: string | null; consumerPrice?: number | null;
      tieredDiscounts?: unknown; profitPercent?: number | null;
    }>,
    withAttrs: boolean,
  ): Promise<PublicCatalogRow[]> {
    const report = await this.toRows(rows, withAttrs);
    return report.map((r) => ({
      id: r.id,
      product_name: r.product_name,
      slug: r.slug,
      v2_path: r.v2_path ?? [],
      v2_key: r.v2_key ?? '',
      province_name: r.province_name,
      city_name: r.city_name,
      seller: {
        user_name: r.seller.user_name,
        full_name: r.seller.full_name,
        is_verified: r.seller.is_verified,
      },
      stock: r.stock,
      min_sale_amount: r.min_sale_amount,
      min_sale_price: r.min_sale_price,
      unit: r.unit,
      is_ladder: r.is_ladder,
      is_elevated: r.is_elevated,
      view_count: r.view_count,
      photo: r.photo,
      updated_at: r.updated_at,
      ...(r.resolved_attrs ? { resolved_attrs: r.resolved_attrs } : {}),
      // (۲۸-۱۱ دور ۵/۷؛ ۲۹-۱۱) شرایط معامله — بج کارت؛ برچسب نوع فروشنده نرمال
      ...(r.seller_type != null ? { seller_type: normSeller(r.seller_type) ?? r.seller_type } : {}),
      ...(r.payment_types?.length ? { payment_types: r.payment_types } : {}),
      ...(r.has_analysis ? { has_analysis: true } : {}),
      ...(r.shipping ? { shipping: true } : {}),
      ...(r.shipping && r.shipping_payer ? { shipping_payer: r.shipping_payer } : {}),
      ...(r.commission_sale ? { commission_sale: true } : {}),
      ...(r.extra_attrs ? { extra_attrs: r.extra_attrs } : {}),
      // (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — سود + پله‌ها برای کارت بازار
      consumer_unit_amount: r.consumer_unit_amount ?? null,
      consumer_unit: r.consumer_unit ?? null,
      consumer_price: r.consumer_price ?? null,
      tiered_discounts: r.tiered_discounts ?? null,
      profit_percent: r.profit_percent ?? null,
    }));
  }

  /** join نام‌ها + گالری + مسیر v2 — گروهی، نه به‌ازای هر ردیف */
  private async toRows(
    rows: Array<{
      id: number; productName: string; slug: string; status: string; categoryId: number; subCategoryId: number;
      provinceId: number | null; cityId: number | null; userId: string; stock: number; minSaleAmount: number;
      minSalePrice: number; unit: string; isLadder: boolean; isElevated: boolean; viewCount: number;
      createdAt: Date; updatedAt: Date; features?: unknown;
      sellerType?: string | null; paymentTypes?: string[]; hasAnalysis?: boolean; shipping?: boolean;
      shippingPayer?: string | null;
      commissionSale?: boolean;
      consumerUnitAmount?: number | null; consumerUnit?: string | null; consumerPrice?: number | null;
      tieredDiscounts?: unknown; profitPercent?: number | null;
    }>,
    withAttrs: boolean,
  ): Promise<AdsReportRow[]> {
    if (rows.length === 0) return [];

    const [gallery, userRows, catMap, locNames] = await Promise.all([
      this.uploads.galleryMap(rows.map((r) => r.id)),
      this.prisma.user.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.userId))] } },
        select: { id: true, userName: true, phone: true, isVerified: true, firstName: true, lastName: true },
      }),
      this.categories.getNameMap(),
      this.locations.getNames(
        [...new Set(rows.map((r) => r.provinceId))].filter((id): id is number => id != null),
        [...new Set(rows.map((r) => r.cityId))].filter((id): id is number => id != null),
      ),
    ]);

    const users = new Map(userRows.map((u) => [u.id, u]));
    const UNKNOWN = '—';

    return rows.map((p) => {
      const seller = users.get(p.userId);
      const photo = gallery.get(p.id)?.[0];
      const v2Key = this.resolveKey(p.subCategoryId) ?? this.resolveKey(p.categoryId);
      const v2Path = v2Key
        ? flattenTaxonomy()
            .filter((n) => v2Key === n.key || v2Key.startsWith(`${n.key}.`))
            .map((n) => n.name)
        : null;
      const catName = catMap.get(p.categoryId)?.category_name ?? UNKNOWN;
      const subName = catMap.get(p.subCategoryId)?.category_name ?? UNKNOWN;

      return {
        id: p.id,
        product_name: p.productName,
        slug: p.slug,
        status: p.status,
        v2_path: v2Path,
        v2_key: v2Key,
        buskol_path: `${catName} ← ${subName}`,
        province_name: locNames.provinces.get(p.provinceId ?? -1) ?? UNKNOWN,
        city_name: locNames.cities.get(p.cityId ?? -1) ?? UNKNOWN,
        seller: {
          id: p.userId,
          user_name: seller?.userName ?? UNKNOWN,
          full_name: [seller?.firstName, seller?.lastName].filter(Boolean).join(' ').trim() || seller?.userName || '',
          phone: seller?.phone ?? '',
          is_verified: seller?.isVerified ?? false,
        },
        stock: p.stock,
        min_sale_amount: p.minSaleAmount,
        min_sale_price: p.minSalePrice,
        unit: p.unit,
        is_ladder: p.isLadder,
        is_elevated: p.isElevated === true,
        view_count: p.viewCount,
        photo: photo?.thumbUrl ?? photo?.url ?? null,
        created_at: p.createdAt,
        updated_at: p.updatedAt,
        ...(withAttrs && v2Key
          ? { resolved_attrs: resolveProductAttrs(p.productName, p.features, effectiveAttrs(v2Key)) }
          : {}),
        // (۲۸-۱۱ دور ۵/۷؛ ۲۹-۱۱) شرایط معامله — عبور مستقیم برای بج کارت؛
        // برچسب قدیمی نوع فروشنده به برچسب فعلی نرمال می‌شود (کشاورز ← تولیدکننده)
        ...(p.sellerType != null ? { seller_type: normSeller(p.sellerType) ?? p.sellerType } : {}),
        ...(p.paymentTypes?.length ? { payment_types: p.paymentTypes } : {}),
        ...(p.hasAnalysis ? { has_analysis: true } : {}),
        ...(p.shipping ? { shipping: true } : {}),
        ...(p.shipping && p.shippingPayer
          ? { shipping_payer: p.shippingPayer as 'خریدار' | 'فروشنده' }
          : {}),
        ...(p.commissionSale ? { commission_sale: true } : {}),
        // (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — عبور مستقیم برای کارت/ادمین
        consumer_unit_amount: p.consumerUnitAmount ?? null,
        consumer_unit: p.consumerUnit ?? null,
        consumer_price: p.consumerPrice ?? null,
        tiered_discounts: Array.isArray(p.tieredDiscounts)
          ? (p.tieredDiscounts as Array<{ min: number; percent: number }>)
          : null,
        profit_percent: p.profitPercent ?? null,
        // (دور ۷) ویژگی‌های آزادِ واقعی (باسکولی مثل «تعداد در بسته») — آن‌هایی
        // که به اتریبیوت تعریف‌شدهٔ همین گره نمی‌خورند، با برچسب خودشان
        // به کارت می‌آیند؛ مبنای دادهٔ واقعی نه ساختگی
        ...(Object.keys(extraFreeAttrs(p.features, v2Key)).length
          ? { extra_attrs: extraFreeAttrs(p.features, v2Key) }
          : {}),
      };
    });
  }
}

/** (دور ۷) ویژگی‌های آزادِ واقعیِ آگهی — features ای که به هیچ اتریبیوتِ
 *  تعریف‌شدهٔ گرهٔ v2 خودش نمی‌خورد (مثل «تعداد در بسته»ی ایمپورت باسکولی)؛
 *  خروجی = برچسب→مقدار برای نمایش روی کارت؛ چیزی که مپ است در resolved_attrs است */
export function extraFreeAttrs(
  features: unknown,
  v2Key: string | null,
): Record<string, string> {
  if (!Array.isArray(features) || features.length === 0) return {};
  const attrs = v2Key ? effectiveAttrs(v2Key) : [];
  const out: Record<string, string> = {};
  for (const f of features) {
    if (!f || typeof f.key !== 'string' || typeof f.value !== 'string') continue;
    const value = f.value.trim();
    if (!value) continue;
    const hits = attrs.some((a) => a.key === f.key || a.label === f.key);
    if (!hits) out[f.key] = value;
  }
  return out;
}
