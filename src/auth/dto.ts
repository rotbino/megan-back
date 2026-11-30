import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class SendOtpDto {
  @IsString()
  @Matches(/^09\d{9}$/, { message: 'شماره موبایل معتبر نیست.' })
  phone!: string;
}

export class LoginDto {
  @IsString()
  @Matches(/^09\d{9}$/, { message: 'شماره موبایل معتبر نیست.' })
  phone!: string;

  /** فقط وقتی کاربر رمز تعیین کرده باشد الزامی است — وگرنه حذف می‌شود */
  @IsOptional()
  @IsString()
  @Length(1, 72)
  password?: string;

  /** کد معرف از لینک دعوت (کوکی imach_ref) — فقط هنگام ثبت‌نام خودکار
   *  مصرف می‌شود: referredById روی کاربر تازه ثبت می‌شود (زیرمجموعهٔ کارشناس فروش) */
  @IsOptional()
  @IsString()
  @Matches(/^\d{3,8}$/, { message: 'کد معرف نامعتبر است.' })
  refCode?: string;
}

export class SetPasswordDto {
  @IsString()
  @Length(6, 72, { message: 'رمز عبور باید بین ۶ تا ۷۲ نویسه باشد.' })
  password!: string;

  /** تغییر رمز بعدی — فقط وقتی رمز فعلی وجود دارد الزامی است */
  @IsOptional()
  @IsString()
  currentPassword?: string;

  /** شماره موبایل ویرایش‌شده در مودال تعیین رمز (خواسته مالک ۱-۱۱):
   *  کاربر می‌تواند شماره‌ای که با آن وارد شده را قبل از تعیین رمز اصلاح کند
   *  (مثلاً غلط تایپی هنگام ورود سشن). فقط وقتی فرستاده شود که تغییر کرده است. */
  @IsOptional()
  @IsString()
  @Matches(/^09\d{9}$/, { message: 'شماره موبایل معتبر نیست.' })
  newPhone?: string;
}

export class VerifyOtpDto {
  @IsString()
  @Matches(/^09\d{9}$/, { message: 'شماره موبایل معتبر نیست.' })
  phone!: string;

  @IsString()
  @Matches(/^\d{4}$/, { message: 'کد تایید ۴ رقمی است.' })
  code!: string;
}

export class RefreshTokenDto {
  @IsString()
  @Length(20, 512)
  refreshToken!: string;
}

/** خروج — رفرش‌توکن اختیاری است؛ کاربر ترجیحاً از هدر شناسایی می‌شود */
export class LogoutDto {
  @IsOptional()
  @IsString()
  @Length(20, 512)
  refreshToken?: string;
}

/** ورود مستقیم با توکنِ لینک دعوت کارشناس فروش (خواستهٔ مالک ۱-۲ — نهایی):
 *  فروشنده فقط روی لینک کلیک می‌کند؛ توکن همین‌جا معتبر می‌شود و نشست صادر می‌شود */
export class InviteLoginDto {
  @IsString()
  @Length(40, 512)
  token!: string;
}
