import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AdminJwtAuthGuard } from '../admin-auth/admin-jwt.guard';
import { AdminBackupSyncService } from './admin-backup-sync.service';
import { AdminBackupRestoreService } from './admin-backup-restore.service';

interface BackupRequest {
  headers: Record<string, unknown>;
  adminId?: string;
  adminUsername?: string;
}

/**
 * گارد ری‌استور لوکال (۲۹-۱۲) — سخت‌گیرتر از گارد بک‌آپ:
 *
 *  ۰) IMCH_RESTORE_ENABLED=1 الزامی است — روی سرور آنلاین (خاموش) هیچ
 *     مسیر ری‌استوری باز نیست؛ «پاک‌سازی کامل» از پنل آنلاین غیرممکن است.
 *  ۱) JWT ادمین (پنل لوکال، بعد از اولین ری‌استور با همان اکانت سرور)
 *  ۲) توکن بک‌آپ هدر x-backup-token — یا همان توکنِ backups/meta.json یا
 *     مقدار IMCH_BACKUP_TOKEN در .env لوکال (همان توکن پنل سایت)
 *  ۳) بوت‌استرپ: دیتابیس کاملاً خالی (اولین فول ری‌استور بدون لاگین)
 */
@Injectable()
export class AdminRestoreAccessGuard implements CanActivate {
  constructor(
    private readonly adminGuard: AdminJwtAuthGuard,
    private readonly sync: AdminBackupSyncService,
    private readonly restore: AdminBackupRestoreService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.restore.isRestoreEnabled()) {
      throw new ForbiddenException({
        code: 'RESTORE_DISABLED',
        message:
          'ری‌استور روی این سرور فعال نیست — این صفحه فقط روی سیستم لوکال کار می‌کند (IMCH_RESTORE_ENABLED=1 در .env بک‌اند لوکال).',
      });
    }
    const request = context.switchToHttp().getRequest<BackupRequest>();
    const headerToken =
      typeof request.headers['x-backup-token'] === 'string'
        ? (request.headers['x-backup-token'] as string)
        : undefined;

    // ۱) JWT ادمین
    try {
      return await this.adminGuard.canActivate(context);
    } catch (err) {
      // ۲) توکن بک‌آپ — meta.json یا env لوکال
      if (headerToken && (await this.sync.isValidBackupToken(headerToken))) {
        request.adminUsername = 'backup-token';
        return true;
      }
      const envToken = (process.env.IMCH_BACKUP_TOKEN || '').trim();
      if (headerToken && envToken && headerToken === envToken) {
        request.adminUsername = 'backup-token';
        return true;
      }
      // ۳) بوت‌استرپ — دیتابیس خالی (اولین فول ری‌استور)
      if (await this.restore.isBootstrapAllowed()) {
        request.adminUsername = 'restore-bootstrap';
        return true;
      }
      throw err;
    }
  }
}
