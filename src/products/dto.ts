import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PAYMENT_OPTIONS, SELLER_TYPE_OPTIONS } from '../admin/ads-report/dto';

/** ویژگی مرحله «جزئیات نهایی» ویزارد */
export class ProductFeatureDto {
  @IsString()
  @Length(1, 50)
  key!: string;

  @IsString()
  @Length(1, 200)
  value!: string;
}

/** (۳۰-۱۲ سلام‌تامین) پلهٔ تخفیف خرید — [{min, percent, price?}]؛ min = آستانهٔ
 *  مقدار خرید به واحد عمده، percent = درصد تخفیف از کف قیمت (۱ تا ۹۰).
 *  (۳۰-۱۲ بازنگری — ورودی دوگانهٔ فرم) price = قیمت دقیقِ پس از تخفیف هر
 *  واحد عمده که فروشنده مستقیم وارد کرده (درصد از همان برداشت می‌شود)؛
 *  نمایش به آن اولویت دارد تا خریدار همان عددِ قول‌داده‌شده را ببیند. */
export class TieredDiscountDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  min!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  percent!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  price?: number;
}

/** ورودی getProductList — منطبق ProductQuery فرانت */
export class GetProductListDto {
  /** slug یا نام دسته (مثل «پسته») — با تمام فرزندانش فیلتر می‌شود */
  @IsOptional()
  @IsString()
  categorySlug?: string;

  /** عبارت جستجو (مثل پاسکال: ?s=) */
  @IsOptional()
  @IsString()
  s?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  provinceId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  cityId?: number;

  /** مرتب‌سازی — دقیقاً مثل پاسکال: مرتبط‌ترین (نردبان اول) / جدیدترین؛
   *  match = «مطابق نیاز من» (خواستهٔ مالک ۱۱-۱۱): نوع ← حجم/موجودی ←
   *  نزدیکی به شهر خریدار + بوست نردبان/ویژه — فقط با پارامترهای match* معنا دارد */
  @IsOptional()
  @IsString()
  sort?: 'related' | 'newest' | 'match';

  /** زمینهٔ تطابق (sort=match) — نوع کالای درخواستی خریدار (مثل «آگریا») */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  matchType?: string;

  /** میزان نیازمندی خریدار — مبنای امتیاز حجم/موجودی */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  matchAmount?: number;

  /** واحد نیازمندی — مثل «کیلوگرم» (تبدیل خانوادهٔ وزنی/عددی) */
  @IsOptional()
  @IsString()
  @Length(1, 20)
  matchUnit?: string;

  /** مکان خریدار (استان/شهر) — امتیاز نزدیکی؛ فیلتر نیست */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  nearProvinceId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  nearCityId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(48)
  pageSize?: number;
}

export class GetProductByIdDto {
  @Type(() => Number)
  @IsInt()
  id!: number;
}

/**
 * ورودی getSellersFeed — فید شخصی‌شدهٔ «فروشندگان» خریدار (خواستهٔ مالک
 * ۱۸-۱۱): آگهی‌های فروشِ محدود به گروه کالاهای درخواست‌های خرید خودش
 * (دوره‌ای + فوری)، سورت/فیلتر پیش‌فرض تطابق؛ سورت‌ها و فیلترهای دلخواه
 * هم آزاد است. ورود لازم است (دادهٔ شخصی).
 */
export class GetSellersFeedDto {
  /** تطابق (پیش‌فرض) | مرتبط‌ترین | جدیدترین */
  @IsOptional()
  @IsString()
  sort?: 'match' | 'related' | 'newest';

  /** فیلتر دسته — فقط داخل مجموعهٔ دسته‌های درخواست‌های خود کاربر معنا دارد */
  @IsOptional()
  @IsString()
  categorySlug?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  provinceId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  cityId?: number;

  /** جستجوی متنی روی نام محصول */
  @IsOptional()
  @IsString()
  s?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(48)
  pageSize?: number;
}

/** ورودی reportView — ping آمار بازدید مرورگر (مهمان با sessionId) */
export class ReportViewDto {
  @Type(() => Number)
  @IsInt()
  id!: number;

  /** نشست مرورگر مهمان — uuid سمت کلاینت */
  @IsOptional()
  @IsString()
  @Length(8, 40)
  sessionId?: string;
}

/**
 * ورودی getSellerPhone — دو مسیر: آگهی (id) یا پروفایل (userName).
 * حداقل یکی باید بیاید (ولیدیشن در سرویس — پیام خطای گویا).
 */
export class GetSellerPhoneDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  id?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  userName?: string;
}

/** ورودی createProduct — دقیقاً خروجی ویزارد ۶ مرحله‌ای فرانت */
export class CreateProductDto {
  @IsString()
  @Length(2, 150)
  productName!: string;

  /** دسته برگ انتخابی (مثل پسته=44) — باسکول پشت صحنه */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  subCategoryId?: number;

  /** (۲۶-۱۱) دستهٔ عمومی آیمچ — انتخاب‌گر فرانت درخت v2 را نشان می‌دهد و
   *  کلید برگ v2 را می‌فرستد؛ سرور نمایندهٔ باسکول را جایگزین می‌کند
   *  (subCategoryId برای سازگاری مسیرهای قدیمی می‌ماند) */
  @IsOptional()
  @IsString()
  v2Key?: string;

  @Type(() => Number)
  @IsInt()
  provinceId!: number;

  @Type(() => Number)
  @IsInt()
  cityId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  stock!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  minSaleAmount!: number;

  /** کف قیمت هر واحد (تومان) — 0 یعنی «تماس بگیرید» */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minSalePrice!: number;

  /** اعتبار قیمت به روز — ۱ تا ۵ روز + گزینهٔ «سایر»؛ پیش‌فرض ۳ روز
   *  (خواسته مالک ۷-۱۱ دور هفدهم)؛ سقف ۳۰ روز = حداکثر یک ماه (خواسته مالک ۱۹-۱۱ عصر) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(15, { message: 'اعتبار قیمت حداکثر ۱۵ روز می‌تواند باشد.' })
  priceValidityDays?: number;

  @IsString()
  @Length(30, 4000)
  description!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductFeatureDto)
  features?: ProductFeatureDto[];

  /** ── (۲۸-۱۱ دور ۵) شرایط معاملهٔ عمده — همان چیزی که فیلتر پیشرفته فیلتر می‌کند ──
 *  نوع فروشنده از نگاه خریدار؛ فقط مقادیر مجاز (IsIn) — خالی = نامشخص */
  @IsOptional()
  @IsIn(SELLER_TYPE_OPTIONS as unknown as string[])
  sellerType?: string;

  /** نحوه‌های پذیرش پرداخت — چندانتخابی؛ فقط مقادیر مجاز */
  @IsOptional()
  @IsArray()
  @IsIn(PAYMENT_OPTIONS as unknown as string[], { each: true })
  paymentTypes?: string[];

  /** بار دارای گواهی/آنالیز کیفیت */
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  hasAnalysis?: boolean;

  /** ارسل بار به محل فروشنده */
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  shipping?: boolean;

  /** (۲۹-۱۱) هزینهٔ ارسال با چه کسی است؟ — رادیوی زیر «ارسال بار به محل فروشنده»؛ فقط با shipping */
  @IsOptional()
  @IsIn(['خریدار', 'فروشنده'])
  shippingPayer?: 'خریدار' | 'فروشنده';

  /** (۲۸-۱۱ دور ۷) فروش حق‌العمل‌کاری — فقط محصولات کشاورزی؛ فرم همان‌جا
   *  سوییچش را نشان می‌دهد؛ فیلتر پیشرفته با سوییچ «فروش حق‌العمل‌کاری» می‌گیرد */
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  commissionSale?: boolean;

  /* ── (۳۰-۱۲ سلام‌تامین) اقتصاد واحد مصرف‌کننده — همه اختیاری؛ خالی = نامشخص ── */

  /** هر واحد عمده چند واحد مصرف دارد؟ (جعبهٔ ۱۲ عددی → 12؛ فله → 1) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  consumerUnitAmount?: number;

  /** واحد مصرف‌کننده — عدد | کیلوگرم | گرم | لیتر | … */
  @IsOptional()
  @IsString()
  @Length(1, 20)
  consumerUnit?: string;

  /** قیمت مصرف‌کننده — قیمت خردهٔ هر واحد مصرف (تومان)؛ ۰/خالی = اعلام‌نشده */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  consumerPrice?: number;

  /** تخفیف پله‌ای خرید — حداکثر ۴ پله؛ سرویس مرتب/یکتا می‌کند */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => TieredDiscountDto)
  tieredDiscounts?: TieredDiscountDto[];

  /** URLهای عمومی حاصل از uploadImage (حداکثر ۴ عکس مثل پاسکال) */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  photos?: string[];
}

export class GetRelatedProductsDto {
  @Type(() => Number)
  @IsInt()
  subCategoryId!: number;

  @Type(() => Number)
  @IsInt()
  excludeId!: number;

  /** دستهٔ پدر — دیگر در کوئری مشابه‌ها نقشی ندارد (خواستهٔ مالک ۲۷-۱۲: فقط
   *  هم‌زیردسته)؛ برای سازگاری کلاینت‌های قدیمی که هنوز می‌فرستند باقی مانده */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  categoryId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;

  /** صفحه‌بندی مشابه‌ها (خواسته مالک ۱-۱۱ دور هفتم) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  pageSize?: number;
}

/** آگهی‌های دیگر همان فروشنده — ریل افقی صفحهٔ محصول (خواسته مالک ۱-۱۱ دور هفتم) */
export class GetSellerProductsDto {
  /** userName عمومی فروشنده */
  @IsString()
  @Length(2, 60)
  userName!: string;

  /** آگهی صفحهٔ فعلی — از نتایج حذف می‌شود */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  limit?: number;
}

/** فروشنده عمومی + آگهی‌های تاییدشده (صفحه پروفایل کسب‌وکار) */
export class GetSellerDto {
  @IsString()
  @Length(2, 60)
  userName!: string;
}

export class DeleteMyProductDto {
  @Type(() => Number)
  @IsInt()
  id!: number;
}

/** POST /products/setMyProductVisibility — «عدم نمایش» موقت آگهی خودم (۱۹-۱۱):
 *  visible=false → از همهٔ نماها/جستجوی عمومی کنار می‌رود (تب «عدم نمایش»
 *  پنل)؛ visible=true → دوباره نمایش. بازگشت‌پذیر — حذف نرم نیست. */
export class SetMyProductVisibilityDto {
  @Type(() => Number)
  @IsInt()
  id!: number;

  @IsBoolean()
  visible!: boolean;
}

/** POST /products/getMyProductDetail — پیش‌پر کردن فرم ویرایش آگهی خودم */
export class GetMyProductDetailDto {
  @Type(() => Number)
  @IsInt()
  id!: number;
}

/** POST /products/getMyProductStats — آمار آگهی خودم با بازهٔ دلخواه (خواسته مالک ۳-۱۱) */
export class GetMyProductStatsDto {
  @Type(() => Number)
  @IsInt()
  id!: number;

  /** بازهٔ آمار به روز — پیش‌فرض ۱۴؛ ۰ = کل دورهٔ زندگی آگهی (از ثبت) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  days?: number;
}

/** POST /products/updateMyProduct — ویرایش آگهی خودم (بدون تایید مجدد — خواسته مالک ۴-۱۱) */
export class UpdateMyProductDto extends CreateProductDto {
  @Type(() => Number)
  @IsInt()
  id!: number;
}

/** ردیف تغییر گروهی — قیمت + موجودی + حداقل سفارش یک آگهی خودم */
export class BulkPriceItemDto {
  @Type(() => Number)
  @IsInt()
  id!: number;

  /** کف قیمت هر واحد (تومان) — 0 یعنی «تماس بگیرید» */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minSalePrice!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  stock!: number;

  /** حداقل سفارش (خواسته مالک ۴-۱۱) — هم‌شکل فرم ویرایش تکی */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minSaleAmount!: number;

  /** اعتبار قیمت — اختیاری؛ فقط وقتی فرستاده شود تغییر می‌کند (۷-۱۱ دور هفدهم:
   *  «اگر در ویرایش کالا وارد نکرده بود از همین‌جا بگیرد»)؛ سقف ۳۰ روز (۱۹-۱۱ عصر) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(15, { message: 'اعتبار قیمت حداکثر ۱۵ روز می‌تواند باشد.' })
  priceValidityDays?: number;
}

/** POST /products/updateMyPrice — آپدیت سریع قیمت از کارت آگهی (۷-۱۱ دور هفدهم):
 *  مدال کوچک قیمت + اعتبار؛ مهر زمانی قیمت همیشه تازه می‌شود — حتی «آپدیت با
 *  همین قیمت» بدون تغییر قیمت (خواسته مالک ۱۹-۱۱ عصر) — و انقضا صفر می‌شود */
export class UpdateMyPriceDto {
  @Type(() => Number)
  @IsInt()
  id!: number;

  /** کف قیمت هر واحد (تومان) — 0 یعنی «تماس بگیرید» */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minSalePrice!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(15, { message: 'اعتبار قیمت حداکثر ۱۵ روز می‌تواند باشد.' })
  priceValidityDays?: number;
}

/** POST /products/bulkUpdatePrices — تغییر گروهی قیمت/موجودی (خواسته مالک ۴-۱۱) */
export class BulkUpdatePricesDto {
  @IsArray()
  @ArrayMaxSize(200, { message: 'هر ارسال گروهی حداکثر ۲۰۰ آگهی دارد.' })
  @ValidateNested({ each: true })
  @Type(() => BulkPriceItemDto)
  items!: BulkPriceItemDto[];
}

export class SearchSuggestionsDto {
  @IsString()
  @Length(1, 60)
  typedText!: string;
}

/** POST /products/reviewProduct (ادمین) — تأیید/رد آگهی در انتظار */
export class ReviewProductDto {
  @Type(() => Number)
  @IsInt()
  id!: number;

  @IsBoolean()
  approve!: boolean;

  /** دلایل رد — عین جعبه پاسکال (آرایه) */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  rejectionReasons?: string[];
}
