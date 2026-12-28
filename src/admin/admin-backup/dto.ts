import { IsArray, IsBoolean, IsOptional, IsString, Matches, MaxLength, ArrayMaxSize } from 'class-validator';

/** POST /admin/backup/prepare (۲۸-۱۲ عصر) — ساخت باندل افزایشی.
 *  since=null ⇒ باندل کامل (بار اول یا --full) */
export class BackupPrepareDto {
  /** لحظهٔ آخرین بک‌آپ موفق (ISO) — اسناد تازه‌تر/تغییریافته از اینجا می‌آیند */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  since?: string | null;
}

/** POST /admin/backup/downloadBundle — دانلود فایل باندل */
export class BackupBundleIdDto {
  @IsString()
  @Matches(/^[A-Za-z0-9._-]{1,120}$/, { message: 'شناسهٔ باندل معتبر نیست.' })
  id!: string;
}

/** POST /admin/backup/fetchDocs — خودترمیمی: اسناد مشخص با _id (EJSON) */
export class BackupFetchDocsDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_.-]{1,120}$/, { message: 'نام کالکشن معتبر نیست.' })
  collection!: string;

  /** _idها به شکل EJSON (همان چیزی که ids/*.txt در باندل دارد) */
  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  ids!: string[];
}

/** POST /admin/backup/transfer — شروع انتقال کامل یک دیتابیس به مونگوی لوکال */
export class BackupTransferDto {
  /** نام دیتابیس روی سرور ابری (Atlas) */
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,64}$/, { message: 'نام دیتابیس معتبر نیست.' })
  database!: string;

  /** حذف کالکشن‌های هم‌نام مقصد پیش از کپی (پیش‌فرض true — کپی دقیق) */
  @IsOptional()
  @IsBoolean()
  dropTarget?: boolean;

  /**
   * نام دیتابیس مقصد — پیش‌فرض همان نام مبدأ. کاربرد پیشرفته (آزمون/آینه)
   * و در UI افشا نمی‌شود؛ گارد سرویس مانع انتقال یک سرور به خودش می‌شود.
   */
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,64}$/, { message: 'نام دیتابیس مقصد معتبر نیست.' })
  targetDatabase?: string;
}

/** POST /admin/backup/getJob — وضعیت لحظه‌ای جاب انتقال */
export class BackupJobDto {
  @IsString()
  @MaxLength(64)
  jobId!: string;
}

// ─── ری‌استور لوکال (۲۹-۱۲ — پنل /admin/backup-restore) ──────────────────────

/** POST /admin/backup/restore/start — اعمال باندل موجود در فهرست لوکال */
export class BackupRestoreStartDto {
  /** شناسهٔ باندل در فهرست (bundles.json) */
  @IsString()
  @Matches(/^[A-Za-z0-9._-]{1,120}$/, { message: 'شناسهٔ باندل معتبر نیست.' })
  id!: string;

  /** فول ری‌استور: همهٔ کالکشن‌های غیرسیستمی دراپ و بعد باندل اعمال می‌شود */
  @IsOptional()
  @IsBoolean()
  wipe?: boolean;

  /** اعمال اسناد بدون همگام‌سازی تصاویر */
  @IsOptional()
  @IsBoolean()
  skipFiles?: boolean;

  /** حذف فایل‌های یتیم لوکال (که در جدول File زنده نیستند) */
  @IsOptional()
  @IsBoolean()
  pruneFiles?: boolean;
}

/** POST /admin/backup/restore/startFilesSync — فقط همگام‌سازی تصاویر */
export class BackupFilesSyncDto {
  @IsOptional()
  @IsBoolean()
  pruneFiles?: boolean;
}

/** POST /admin/backup/restore/startPull — همگام‌سازی یک‌کلیکی با سرور */
export class BackupPullDto {
  /** true = باندل کامل (like --full)؛ پیش‌فرض افزایشی از آخرین اسنپ‌شات */
  @IsOptional()
  @IsBoolean()
  full?: boolean;
}
