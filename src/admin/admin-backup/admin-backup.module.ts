import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { AdminBackupController } from './admin-backup.controller';
import { AdminBackupService } from './admin-backup.service';
import { AdminBackupSyncService } from './admin-backup-sync.service';
import { AdminBackupRestoreService } from './admin-backup-restore.service';
import { AdminBackupAccessGuard } from './admin-backup-access.guard';
import { AdminRestoreAccessGuard } from './admin-backup-restore-access.guard';

/** بک‌آپ دیتابیس — AdminAuthModule برای گارد ادمین (JwtModule + AdminJwtAuthGuard).
 *  (۲۸-۱۲ عصر) سرویس همگام‌سازی افزایشی + گارد دو-راهه (JWT ادمین / توکن بک‌آپ).
 *  (۲۹-۱۲) سرویس ری‌استور لوکال + گارد مخصوصش (IMCH_RESTORE_ENABLED). */
@Module({
  imports: [AdminAuthModule],
  controllers: [AdminBackupController],
  providers: [
    AdminBackupService,
    AdminBackupSyncService,
    AdminBackupRestoreService,
    AdminBackupAccessGuard,
    AdminRestoreAccessGuard,
  ],
})
export class AdminBackupModule {}
