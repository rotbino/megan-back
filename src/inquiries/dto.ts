import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/**
 * DTOهای «استعلام/پیش‌فاکتور کاتالوگ» (۲۸-۱۲ — کاتالوگ حرفه‌ای).
 *
 * خریدار از صفحهٔ عمومی کاتالوگ چند کالا با مقدار دلخواه استعلام می‌فرستد؛
 * فروشنده در پنل با پیش‌فاکتور پاسخ می‌دهد؛ خریدار تأیید/درخواست اصلاح.
 * همهٔ کاربران، بدون محدودیت بسته (قاعدهٔ مالک ۲۸-۱۲: درخواست‌ها نامحدود).
 */

/** قلم استعلام — آگهی کاتالوگ + مقدار درخواستی */
export class InquiryItemDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId!: number;

  /** مقدار درخواستی (به واحد آگهی) */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  quantity!: number;
}

/** POST /inquiries/create — سبد استعلام از صفحهٔ کاتالوگ */
export class CreateInquiryDto {
  /** userName فروشندهٔ صاحب کاتالوگ (کلید عمومی کاتالوگ) */
  @IsString()
  @Length(2, 40)
  sellerUserName!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => InquiryItemDto)
  items!: InquiryItemDto[];

  /** یادداشت خریدار — نیاز خاص، زمان تحویل و… */
  @IsOptional()
  @IsString()
  @Length(0, 500)
  note?: string;
}

/** قلم پیش‌فاکتور — فروشنده می‌تواند مقدار/قیمت را نسبت به استعلام تنظیم کند */
export class ProformaItemDto {
  @IsString()
  @Length(1, 120)
  productName!: string;

  @IsString()
  @Length(1, 20)
  unit!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  quantity!: number;

  /** قیمت واحد (تومان) — ۰ = «توافقی/تماس» */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000_000)
  unitPrice!: number;
}

/** POST /inquiries/quote — صدور/بازصدور پیش‌فاکتور (فروشنده) */
export class QuoteProformaDto {
  @IsString()
  inquiryId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ProformaItemDto)
  items!: ProformaItemDto[];

  /** هزینه حمل (تومان) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000_000)
  shippingCost?: number;

  /** اعتبار سند (روز) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  validDays?: number;

  /** شرایط پرداخت — نقد، چک ۴۵ روزه و… */
  @IsOptional()
  @IsString()
  @Length(0, 200)
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  note?: string;
}

/** کلید استعلام — accept / requestEdit / cancel / decline */
export class InquiryIdDto {
  @IsString()
  @Matches(/^[0-9a-fA-F]{24}$/, { message: 'شناسهٔ استعلام نامعتبر است.' })
  inquiryId!: string;
}

/** POST /inquiries/requestEdit — درخواست اصلاح پیش‌فاکتور (خریدار) */
export class RequestEditDto extends InquiryIdDto {
  @IsString()
  @Length(3, 500)
  note!: string;
}
