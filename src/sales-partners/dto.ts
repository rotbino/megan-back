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
