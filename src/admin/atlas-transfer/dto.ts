import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** POST /admin/atlas-transfer/start — شروع/ادامهٔ انتقال per-user */
export class AtlasTransferStartDto {
  /** چند کاربر در این جاب (پیش‌فرض ۱۵۰۰۰ — خواستهٔ مالک ۲۴-۱۲: کل باقی‌مانده در یک جاب) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;

  /** از ردیف چندم کاربران اطلس (پیش‌فرض ۰ — resume خودکار از progress) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  /** دانلود تصاویر از باسکول + حذف واترمارک (پیش‌فرض true) */
  @IsOptional()
  @IsBoolean()
  images?: boolean;
}

/** POST /admin/atlas-transfer/getJob|stop|pause|resume */
export class AtlasTransferJobDto {
  @IsString()
  @MaxLength(64)
  jobId!: string;
}
