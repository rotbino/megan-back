import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { AdminBackupController } from './admin-backup.controller';
import { AdminBackupService } from './admin-backup.service';
import { AdminBackupSyncService } from './admin-backup-sync.service';
import { AdminBackupAccessGuard } from './admin-backup-access.guard';

/** بک‌آپ دیتابیس — AdminAuthModule برای گارد ادمین (JwtModule + AdminJwtAuthGuard).
 *  (۲۸-۱۲ عصر) سرویس همگام‌سازی افزایشی + گارد دو-راهه (JWT ادمین / توکن بک‌آپ). */
@Module({
  imports: [AdminAuthModule],
  controllers: [AdminBackupController],
  providers: [AdminBackupService, AdminBackupSyncService, AdminBackupAccessGuard],
})
export class AdminBackupModule {}
