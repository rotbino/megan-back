import { Body, Controller, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { AdminJwtAuthGuard } from '../admin-auth/admin-jwt.guard';
import { AdminBackupAccessGuard } from './admin-backup-access.guard';
import { AdminRestoreAccessGuard } from './admin-backup-restore-access.guard';
import { ok } from '../../common/api-response';
import { AdminBackupService } from './admin-backup.service';
import { AdminBackupSyncService } from './admin-backup-sync.service';
import { AdminBackupRestoreService } from './admin-backup-restore.service';
import {
  BackupBundleIdDto,
  BackupFetchDocsDto,
  BackupFilesSyncDto,
  BackupJobDto,
  BackupPrepareDto,
  BackupPullDto,
  BackupRestoreStartDto,
  BackupTransferDto,
} from './dto';

/**
 * بک‌آپ دیتابیس (تسک ۳۳ — ۲۱-۱۱): کپی کامل دیتابیس‌های Atlas به مونگوی لوکالِ
 * ماشینِ اجرای بک‌اند. + (۲۸-۱۲ عصر) همگام‌سازی افزایشی به «سیستم مالک»:
 * باندل دلتا (docs/ids/indexes) + دانلود + اسکریپت restore/pull لوکال.
 *
 * نام‌گذاری اندپوینت‌های خواندنی با «get» شروع می‌شود تا AdminActionInterceptor
 * آن‌ها را mutation نبیند؛ فقط transfer/prepare/rotateToken در لاگ عملیات
 * می‌آیند (توکن‌محورها با username=«backup-token»).
 *
 * گارد: مسیرهای افزایشی دو-راهه‌اند (JWT ادمین یا توکن بک‌آپ — گارد
 * AdminBackupAccessGuard)؛ توکن‌ها فقط با JWT ادمین قابل مشاهده/چرخش‌اند.
 */
@ApiTags('admin-backup')
@ApiBearerAuth()
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('admin/backup')
export class AdminBackupController {
  constructor(
    private readonly backup: AdminBackupService,
    private readonly sync: AdminBackupSyncService,
    private readonly restore: AdminBackupRestoreService,
  ) {}

  // ─── انتقال کامل (تسک ۳۳) — فقط JWT ادمین ─────────────────────────────────

  @Post('getInfo')
  @UseGuards(AdminJwtAuthGuard)
  @ApiOperation({ summary: 'دیتابیس‌های سرور ابری و لوکال + وضعیت اتصال هر دو' })
  async getInfo() {
    return ok(await this.backup.getInfo());
  }

  @Post('transfer')
  @UseGuards(AdminJwtAuthGuard)
  @ApiOperation({ summary: 'انتقال کامل یک دیتابیس ابری به مونگوی لوکال (کپی دقیق + ایندکس‌ها)' })
  async transfer(@Body() dto: BackupTransferDto) {
    return ok(await this.backup.startTransfer(dto));
  }

  @Post('getJob')
  @UseGuards(AdminJwtAuthGuard)
  @ApiOperation({ summary: 'وضعیت لحظه‌ای جاب انتقال — پیشرفت کالکشن‌به‌کالکشن' })
  async getJob(@Body() dto: BackupJobDto) {
    return ok(await this.backup.getJob(dto.jobId));
  }

  // ─── همگام‌سازی افزایشی (۲۸-۱۲ عصر) — JWT ادمین یا توکن بک‌آپ ─────────────

  @Post('getSyncInfo')
  @UseGuards(AdminBackupAccessGuard)
  @ApiOperation({ summary: 'دیتابیس/کالکشن‌ها/فایل‌ها + چک‌پوینت آخر — وضعیت صفحهٔ بک‌آپ' })
  async getSyncInfo() {
    return ok(await this.sync.getSyncInfo());
  }

  @Post('prepare')
  @UseGuards(AdminBackupAccessGuard)
  @ApiOperation({ summary: 'ساخت باندل افزایشی در پس‌زمینه — since=null یعنی کامل (بار اول)' })
  async prepare(@Body() dto: BackupPrepareDto) {
    return ok(await this.sync.prepare(dto));
  }

  @Post('getPrepareJob')
  @UseGuards(AdminBackupAccessGuard)
  @ApiOperation({ summary: 'پیشرفت لحظه‌ای ساخت باندل' })
  async getPrepareJob(@Body() dto: BackupJobDto) {
    return ok(await this.sync.getPrepareJob(dto.jobId));
  }

  @Post('listBundles')
  @UseGuards(AdminBackupAccessGuard)
  @ApiOperation({ summary: 'باندل‌های آمادهٔ اخیر' })
  async listBundles() {
    return ok(await this.sync.listBundles());
  }

  @Post('downloadBundle')
  @UseGuards(AdminBackupAccessGuard)
  @ApiOperation({ summary: 'دانلود فایل باندل (tar.gz) — پاسخ باینری' })
  async downloadBundle(@Body() dto: BackupBundleIdDto, @Res() reply: FastifyReply) {
    const file = await this.sync.bundleFile(dto.id);
    reply
      .status(200)
      .header('content-type', 'application/gzip')
      .header('content-disposition', `attachment; filename="${file.name}"`)
      .header('content-length', String(file.size))
      .header('cache-control', 'no-store');
    return reply.send(createReadStream(file.path));
  }

  @Post('fetchDocs')
  @UseGuards(AdminBackupAccessGuard)
  @ApiOperation({ summary: 'خودترمیمی — اسناد مشخص با _id برای التیام اختلاف مهر زمانی' })
  async fetchDocs(@Body() dto: BackupFetchDocsDto) {
    return ok(await this.sync.fetchDocs(dto));
  }

  // ─── توکن بک‌آپ — فقط JWT ادمین ──────────────────────────────────────────

  @Post('getToken')
  @UseGuards(AdminJwtAuthGuard)
  @ApiOperation({ summary: 'توکن فعلی بک‌آپ (برای اسکریپت pull روی سیستم مالک)' })
  async getToken() {
    return ok(await this.sync.getBackupToken());
  }

  @Post('rotateToken')
  @UseGuards(AdminJwtAuthGuard)
  @ApiOperation({ summary: 'چرخاندن توکن بک‌آپ — توکن قدیمی بلافاصله بی‌اعتبار می‌شود' })
  async rotateToken() {
    return ok(await this.sync.rotateBackupToken());
  }

  // ─── ری‌استور لوکال (۲۹-۱۲) — صفحهٔ /admin/backup-restore ───────────────────

  @Post('restore/getStatus')
  @ApiOperation({ summary: 'فعال/غیرفعال بودن ری‌استور + تنظیم سرور — بدون دادهٔ حساس، بدون گارد' })
  async restoreStatus() {
    return ok(this.restore.getStatus());
  }

  @Post('restore/getInfo')
  @UseGuards(AdminRestoreAccessGuard)
  @ApiOperation({ summary: 'وضعیت کامل ری‌استور: دیتابیس لوکال، آخرین همگام‌سازی، باندل‌های محلی' })
  async restoreInfo() {
    return ok(await this.restore.getInfo());
  }

  @Post('restore/uploadBundle')
  @UseGuards(AdminRestoreAccessGuard)
  @ApiOperation({ summary: 'آپلود باندل tar.gz (بدنهٔ خام application/gzip) + خواندن manifest' })
  async restoreUpload(@Req() req: FastifyRequest, @Query('name') _name?: string) {
    return ok(await this.restore.uploadBundle(req));
  }

  @Post('restore/start')
  @UseGuards(AdminRestoreAccessGuard)
  @ApiOperation({ summary: 'اعمال باندل روی دیتابیس لوکال — wipe=true یعنی پاک‌سازی کامل و جایگزینی' })
  async restoreStart(@Body() dto: BackupRestoreStartDto) {
    return ok(await this.restore.startRestore(dto));
  }

  @Post('restore/startFilesSync')
  @UseGuards(AdminRestoreAccessGuard)
  @ApiOperation({ summary: 'فقط همگام‌سازی تصاویر — دانلود فایل‌های غایب از جدول File' })
  async restoreFiles(@Body() dto: BackupFilesSyncDto) {
    return ok(await this.restore.startFilesSync(dto));
  }

  @Post('restore/startPull')
  @UseGuards(AdminRestoreAccessGuard)
  @ApiOperation({ summary: 'همگام‌سازی یک‌کلیکی با سرور — باندل افزایشی می‌گیرد و اعمال می‌کند' })
  async restorePull(@Body() dto: BackupPullDto) {
    return ok(await this.restore.startPull(dto));
  }

  @Post('restore/getJob')
  @UseGuards(AdminRestoreAccessGuard)
  @ApiOperation({ summary: 'پیشرفت لحظه‌ای ری‌استور/همگام‌سازی تصاویر/pull' })
  async restoreJob(@Body() dto: BackupJobDto) {
    return ok(await this.restore.getJob(dto.jobId));
  }
}
