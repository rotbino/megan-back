import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';

/** فیلترهای استخر سرنخ‌ها — همه اختیاری؛ مقادیر از URL می‌آیند (فیلتر ماندگار) */
export class CrmPoolQueryDto {
  @IsOptional() @IsString() q?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(50) pageSize?: number;

  @IsOptional() @Type(() => Number) @IsInt() provinceId?: number;
  @IsOptional() @Type(() => Number) @IsInt() cityId?: number;

  /** فقط کاربرانی که آپدیت قیمت باسکولشان تازه‌تر از این پنجره است — «داغ‌ها» */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(3650) recencyDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) adsMin?: number;
  @IsOptional() @Type(() => Boolean) premiumOnly?: boolean;
  @IsOptional() @Type(() => Boolean) contactableOnly?: boolean;
  @IsOptional() @IsIn(['never', 'logged']) loginStatus?: 'never' | 'logged';
  @IsOptional() @IsIn(['score', 'recency', 'ads']) sort?: 'score' | 'recency' | 'ads';
}

export class CrmStartDto {
  @IsArray() @IsString({ each: true }) userIds!: string[];
}

export class CrmNoteDto {
  @IsString() @MinLength(1) @Length(1, 2000) text!: string;
}

/** فیلترهای «کاربران منتظر دعوت» — استان/شهر برای شروع شهری (در کوکی مرورگر می‌ماند) */
export class CrmWaitingQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() provinceId?: number;
  @IsOptional() @Type(() => Number) @IsInt() cityId?: number;
}

/** ثبت نتیجهٔ تماس — جریان ساده‌شدهٔ ۳۰-۱۱:
 * جواب نداد (در منتظرها می‌ماند) | جواب داد (زمان تماس بعدی) | موافقت کرد (لینک دعوت).
 *leadId برای پیگیری سرنخ موجود؛ userId برای شروع از لیست منتظرها. */
export class CrmRecordCallDto {
  @IsIn(['NO_ANSWER', 'ANSWERED', 'AGREED', 'REFUSED', 'CALL_LATER', 'OPT_OUT']) outcome!: string;
  @IsOptional() @IsString() @Length(0, 1000) text?: string;
  /** زمان تماس بعدی (روز) — ۰=امروز؛ برای ANSWERED/AGREED لازم است */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(60) days?: number;
  @IsOptional() @IsString() @Length(0, 32) leadId?: string;
  @IsOptional() @IsString() @Length(0, 32) userId?: string;
  /** پیامرسان‌های کاربر (خواستهٔ مالک ۱-۱۲ شب): «لینک را کجا بفرستم؟» — چندتایی */
  @IsOptional() @IsArray() @IsString({ each: true }) messengers?: string[];
}

/** ارسال لینک پنل (خواستهٔ مالک ۱-۱۲ شب): رمز موقت برای کاربر تولید می‌شود
 * (جایگزین رمز قبلی) + متن آمادهٔ پیامک/پیامرسان + لینک کاتالوگ او با کد دعوت. */
export class CrmPanelLinkDto {
  @IsOptional() @IsString() @Length(0, 32) leadId?: string;
  @IsOptional() @IsString() @Length(0, 32) userId?: string;
}

export class CrmAccountDto {
  @Type(() => Boolean) @IsBoolean() active!: boolean;
}

export class CrmTasksQueryDto {
  @IsOptional() @Type(() => Boolean) includeSuggestions?: boolean;
}

export class CrmTaskDoneDto {
  @IsOptional() @IsString() @Length(0, 300) result?: string;
}

export class CrmNotificationsReadDto {
  @IsOptional() @IsArray() @IsString({ each: true }) ids?: string[];
  @IsOptional() @Type(() => Boolean) all?: boolean;
}

/** ساخت/ویرایش کارشناس فروش — فقط مدیر */
export class CrmSupporterCreateDto {
  @IsString() @MinLength(2) @Length(2, 60) name!: string;
  @IsString() @Matches(/^09\d{9}$/, { message: 'شمارهٔ موبایل معتبر نیست' }) phone!: string;
  @IsOptional() @IsString() @MinLength(6) @Length(6, 40) password?: string;
  @IsOptional() @IsArray() @IsInt({ each: true }) categoryIds?: number[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) dailyTarget?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(90) commissionPercent?: number;
  @IsOptional() @IsString() @Length(0, 300) note?: string;
}

export class CrmSupporterUpdateDto {
  @IsOptional() @IsString() @MinLength(2) @Length(2, 60) name?: string;
  @IsOptional() @IsString() @Matches(/^09\d{9}$/, { message: 'شمارهٔ موبایل معتبر نیست' }) phone?: string;
  @IsOptional() @IsString() @MinLength(6) @Length(6, 40) password?: string;
  @IsOptional() @IsArray() @IsInt({ each: true }) categoryIds?: number[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) dailyTarget?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(90) commissionPercent?: number;
  @IsOptional() @Type(() => Boolean) @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @Length(0, 300) note?: string | null;
}

/** مجموع کاربران دامنهٔ انتخابی — برای محاسبهٔ بار تماس کارشناس فروش هنگام ساخت */
export class CrmScopeSizeDto {
  @IsArray() @IsInt({ each: true }) categoryIds!: number[];
}

/* ─────────────── کیف پول و برداشت کارشناس فروش (۱-۱۲) ─────────────── */

export class CrmWithdrawDto {
  @IsInt()
  @Min(100_000, { message: 'حداقل مبلغ برداشت ۱۰۰٫۰۰۰ تومان است.' })
  amount!: number;
}

export class CrmWithdrawReviewDto {
  @IsBoolean()
  approve!: boolean;

  /** دلیل رد / یاداشت کارت‌به‌کارت */
  @IsOptional()
  @IsString()
  @Length(1, 300)
  note?: string;
}
