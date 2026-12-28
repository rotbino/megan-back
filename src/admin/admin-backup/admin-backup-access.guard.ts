import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AdminJwtAuthGuard } from '../admin-auth/admin-jwt.guard';
import { AdminBackupSyncService } from './admin-backup-sync.service';

interface BackupRequest {
  headers: Record<string, unknown>;
  adminId?: string;
  adminUsername?: string;
}

/**
 * گارد دو راههٔ بک‌آپ افزایشی (۲۸-۱۲ عصر): یا JWT ادمین (پنل) یا توکن بک‌آپ
 * (هدر x-backup-token — اسکریپت backup-pull روی سیستم مالک). توکن در
 * backups/meta.json زندگی می‌کند و فقط ادمین ارشد از پنل می‌تواند بچرخاند.
 */
@Injectable()
export class AdminBackupAccessGuard implements CanActivate {
  constructor(
    private readonly adminGuard: AdminJwtAuthGuard,
    private readonly sync: AdminBackupSyncService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      // مسیر اول: پنل ادمین با همان گارد JWT همیشگی
      return await this.adminGuard.canActivate(context);
    } catch (err) {
      // مسیر دوم: توکن بک‌آپ — فقط برای همین ماژول معتبر است
      const request = context.switchToHttp().getRequest<BackupRequest>();
      const token =
        typeof request.headers['x-backup-token'] === 'string'
          ? (request.headers['x-backup-token'] as string)
          : undefined;
      if (await this.sync.isValidBackupToken(token)) {
        // علامت گذاشته می‌شود تا AdminActionInterceptor (لاگ عملیات) و
        // ریزالوهای احتمالی بدانند این فراخوانی ادمین-انسانی نیست
        request.adminUsername = 'backup-token';
        return true;
      }
      throw err;
    }
  }
}
