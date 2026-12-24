import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminJwtAuthGuard } from '../admin-auth/admin-jwt.guard';
import { ok } from '../../common/api-response';
import { AtlasTransferService } from './atlas-transfer.service';
import { AtlasTransferJobDto, AtlasTransferStartDto } from './dto';

/**
 * انتقال تدریجی اطلس → مونگوی پارس‌پک (خواستهٔ مالک ۱۹-۱۲) — صفحهٔ
 * «انتقال اطلس و تصاویر باسکول» در بخش دیتا ایمپورت. کاربر به کاربر:
 * اسناد + تصاویر؛ پیشرفت در کالکشن __atlasTransfer مقصد ماندگار است.
 */
@ApiTags('admin-atlas-transfer')
@UseGuards(AdminJwtAuthGuard)
@ApiBearerAuth()
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('admin/atlas-transfer')
export class AtlasTransferController {
  constructor(private readonly transfer: AtlasTransferService) {}

  @Post('getInfo')
  @ApiOperation({ summary: 'وضعیت مبدأ (اطلس) و مقصد (پارس‌پک) + پیشرفت کلی' })
  async getInfo() {
    return ok(await this.transfer.getInfo());
  }

  @Post('start')
  @ApiOperation({
    summary: 'شروع/ادامهٔ انتقال per-user — limit کاربر از offset؛ تصاویر با حذف واترمارک باسکول',
  })
  async start(@Body() dto: AtlasTransferStartDto) {
    return ok(await this.transfer.start(dto));
  }

  // (۲۴-۱۲ — خواستهٔ مالک) مهاجرت دیمت: کاربران و آگهی‌هایشان «بدون تصویر»
  // (سرچشمهٔ عکس دیمت/آروان مرده است) عیناً به مقصد؛ کاربران بعداً خودشان
  // عکس آپلود می‌کنند. idempotent — اجرای دوباره فقط بخش‌های جاافتاده را می‌گیرد.
  @Post('startDaymat')
  @ApiOperation({ summary: 'مهاجرت دیمت — کاربران + آگهی‌ها بدون تصویر به مقصد' })
  async startDaymat() {
    return ok(this.transfer.startDaymat());
  }

  @Post('getJob')
  @ApiOperation({ summary: 'وضعیت لحظه‌ای جاب — لاگ/شمارنده‌های زنده' })
  async getJob(@Body() dto: AtlasTransferJobDto) {
    const job = this.transfer.getJob(dto.jobId);
    if (!job) return ok(null, 'چنین جابی یافت نشد — جاب‌ها در حافظهٔ پروسه‌اند');
    return ok(job);
  }

  @Post('stop')
  @ApiOperation({ summary: 'توقف جاب — پیشرفت ذخیره؛ ادامه با start بعدی از همان‌جا' })
  async stop(@Body() dto: AtlasTransferJobDto) {
    return ok(this.transfer.stop(dto.jobId));
  }

  @Post('pause')
  @ApiOperation({ summary: 'توقف موقت جاب' })
  async pause(@Body() dto: AtlasTransferJobDto) {
    return ok(this.transfer.pause(dto.jobId));
  }

  @Post('resume')
  @ApiOperation({ summary: 'ادامهٔ جاب بعد از توقف موقت' })
  async resume(@Body() dto: AtlasTransferJobDto) {
    return ok(this.transfer.resume(dto.jobId));
  }
}
