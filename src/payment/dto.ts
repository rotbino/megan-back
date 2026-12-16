import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

/**
 * درخواست ساخت پرداخت آنلاین (زیبال) — purpose دو مسیر را تعیین می‌کند:
 *  • wallet  → شارژ کیف پول: packageKey (p100|p200|p400|custom) [+ amount برای custom]
 *  • package → خرید/رزرو بسته اشتراک: planKey (p2m|p6m|p12m|…)
 * اعتبارسنجی مبالغ/پلن‌ها عین کارت‌به‌کارت (تنظیمات پویا + جدول Plan) است.
 */
export class CreateZibalPaymentDto {
  @IsIn(['wallet', 'package'])
  purpose!: 'wallet' | 'package';

  /** فقط purpose=wallet: کلید پکیج شارژ یا «custom» (مبلغ دلخواه) */
  @IsOptional()
  @IsString()
  packageKey?: string;

  /** فقط wallet + packageKey=custom: مبلغ دلخواه (تومان) */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000_000)
  amount?: number;

  /** فقط purpose=package: کلید پلن از جدول Plan */
  @IsOptional()
  @IsString()
  planKey?: string;
}

/** استعلام نتیجه پرداخت آنلاین — صفحهٔ نتیجه /payment/result */
export class GetZibalPaymentDto {
  /** trackId عددی زیبال */
  @Matches(/^\d{5,20}$/, { message: 'شناسه پرداخت نامعتبر است.' })
  trackId!: string;
}
