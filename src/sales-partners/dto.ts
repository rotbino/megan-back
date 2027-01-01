import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/**
 * DTOهای «همکار فروش» (۳۱-۱۲) — نقش سوم آیمچ در کنار فروشنده و خریدار عمده.
 *
 * همکار فروش صاحب شبکهٔ خریداران است: دارایی‌اش تعدادِ کسانی است که کاتالوگش
 * را ذخیره کرده‌اند (SavedCatalog — همان دکمهٔ «ذخیره کاتالوگ»؛ خواستهٔ مالک:
 * ذخیره = عضویت در شبکه، بدون مفهوم دنبال‌کردن جداگانه). این ماژول پروفایل
 * همکار (صنف‌ها/شهرها/معرفی)، لیست عمومی جستجوپذیر (صنف یا شهر در همان
 * کادر جستجو) و پیشنهادهای همکاری فروشنده→همکار را نگه می‌دارد.
 *
 * اعتبارسنجی عددی/آرایه‌ای این‌جا؛ قواعد فارسی و آستانه‌ها (۱۰ عضو برای درج
 * در لیست) در سرویس — پیام‌های خطا فارسی و هم‌قاعدهٔ بقیهٔ ماژول‌ها.
 */

/** جستجوی لیست عمومی — صنف/شهر/نام در همان کادر (خواستهٔ مالک: فیلتر استان سخت نه) */
export class GetListDto {
  /** عبارت جستجو — اختیاری؛ خالی = همهٔ همکارانِ درج‌شده */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

/** پروفایل عمومی — کلید userName (هم‌قاعدهٔ کاتالوگ /c/{id}) */
export class GetProfileDto {
  @IsString()
  @Length(1, 60)
  userName!: string;
}

/** ثبت/ویرایش پروفایل همکار فروش — upsert با کلید یتا userId */
export class SaveMyProfileDto {
  /** حوزه‌های تخصصی — حداقل ۱، حداکثر ۶ متن آزاد (لوازم آرایشی، …) */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  specialties!: string[];

  /** شهرهای فعالیت — متن آزاد؛ خالی = سراسر کشور */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  cities?: string[];

  /** معرفی خود — اختیاری */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;
}

/** ارسال پیشنهاد همکاری (فروشنده → همکار فروش) */
export class SendProposalDto {
  /** userName همکار فروش گیرنده */
  @IsString()
  @Length(1, 60)
  partnerUserName!: string;

  /** متن پیشنهاد — شرایط، کالاها، انتظارات */
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  message!: string;

  /** موضوع/کالای پیشنهاد — اختیاری */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  subject?: string | null;

  /** درصد پورسانت پیشنهادی — اختیاری ۱ تا ۱۰۰ */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  commission?: number | null;
}

/** پاسخ به پیشنهاد — قبول/رد توسط همکار فروش */
export class RespondProposalDto {
  @IsString()
  id!: string;

  /** 'accept' | 'reject' */
  @IsString()
  action!: string;
}

// ─── v2 (۳۱-۱۲ شب) — بازطراحی سادهٔ مالک: مشتریان، کد عمومی، یک شهر/صنف ─────

/** کلید عمومی — کد ۵ رقمی همکار (لینک دعوت ?ref= و آدرس پروفایل) */
export class PartnerCodeDto {
  @IsString()
  @Length(4, 12)
  code!: string;
}

/** ثبت‌نام همکاری v2 — قاعدهٔ شروع متمرکز: یک شهر + یک صنف */
export class CreatePartnerV2Dto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  provinceId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  cityId!: number;

  /** کلید ریشهٔ تاکسونومی v2 (food/health/…) — فرانت از درخت می‌فرستد */
  @IsString()
  @Length(2, 60)
  categoryKey!: string;

  /** «نام کسب‌وکار» — برند شخصی همکار؛ الزامی (فرانت چک می‌کند) */
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  businessName!: string;

  /** دربارهٔ من و شبکه‌ام — حداقل ۲۰ حرف (هم‌قاعدهٔ فرانت) */
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  about!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50)
  experienceYears?: number;

  /** روش‌های فروش — چیپ‌های فرانت */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  capabilities?: string[];
}

/** ویرایش بخش‌های آزاد پروفایل v2 — شهر/صنف با ادمین */
export class UpdatePartnerV2Dto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  businessName?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  about?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50)
  experienceYears?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  capabilities?: string[];
}

/** توقف/ادامهٔ موقت نمایش در لیست — خودِ همکار */
export class SetMyStatusV2Dto {
  /** 'active' | 'paused' */
  @IsString()
  status!: string;
}

/** حذف مشتری از شبکه — توسط همکار (قطع رابطه) */
export class RemoveCustomerV2Dto {
  /** userId مشتری (اعضای شبکه = ذخیره‌کنندگان کاتالوگ من) */
  @IsString()
  @Length(10, 40)
  customerId!: string;
}

/** ارسال پیشنهاد v2 — فروشنده → همکار، با کد عمومی و پورسانتِ متنی */
export class SendOfferV2Dto {
  /** کد عمومی همکار گیرنده (به‌جای userName — آدرس/حریم خصوصی v2) */
  @IsString()
  @Length(4, 12)
  partnerCode!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  message!: string;

  /** زمینهٔ همکاری — نام صنف (خروجی select درخت در فرانت) */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  categoryName?: string | null;

  /** پورسانت پیشنهادی — متن آزاد («۲۰٪ از هر فاکتور»)؛ توافق نهایی بیرون از آیمچ */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  commissionNote?: string | null;
}

/** لیست عمومی v2 — فیلتر با «نام» استان/صنف (هم‌قاعدهٔ فرانت) + مرتب‌سازی */
export class GetListV2Dto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  provinceName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  categoryName?: string;

  /** 'network' (پیش‌فرض) | 'rating' | 'newest' */
  @IsOptional()
  @IsString()
  sort?: string;
}

/** ادمین: تغییر وضعیت — تعلیق/رفع تعلیق */
export class AdminSetStatusV2Dto {
  @IsString()
  @Length(4, 12)
  code!: string;

  /** 'active' | 'suspended' */
  @IsString()
  status!: string;
}

/** ادمین: اعطای صنف/شهر بیشتر — پاداش رشد */
export class AdminGrantV2Dto {
  @IsString()
  @Length(4, 12)
  code!: string;

  /** کلیدهای ریشهٔ تاکسونومی v2 */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  extraCategoryKeys?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @Type(() => Number)
  @IsInt({ each: true })
  extraCityIds?: number[];
}

/** ادمین: تنظیمات نمایش همکاران (۰۲-۰۱) — آستانهٔ درج در لیست عمومی */
export class AdminPartnerSettingsDto {
  /** حداقل شمار مشتری شبکه برای درج در لیست — ۰ = همهٔ ثبت‌نام‌شده‌ها */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  minToList?: number;
}
