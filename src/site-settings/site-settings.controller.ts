import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminJwtAuthGuard } from '../admin/admin-auth/admin-jwt.guard';
import { AdminId } from '../admin/admin-auth/admin-auth.controller';
import { SiteSettingsService } from './site-settings.service';
import { ok } from '../common/api-response';
import { IsOptional, IsString, Matches } from 'class-validator';

/** انتخاب برندبوک — admin/site-settings/setBrandTheme
 *  (۲۴-۱۲) کلید دلخواه «custom:#RRGGBB» پذیرفته می‌شود — کتاب شناخته‌شده یا
 *  هگز معتبر؛ نامعتبر → نرمالایزر به blue برمی‌گردد. */
class SetBrandThemeDto {
  @IsOptional()
  @IsString()
  @Matches(/^custom:#[0-9a-fA-F]{6}$/, { message: 'رنگ دلخواه باید به شکل custom:#RRGGBB باشد.' })
  custom?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(blue|gold|amber|teal|green|violet|rose|slate|divar|red)$/)
  key?: string;
}

/** تنظیمات عمومی — پیکربندی صورتحساب برای صفحات کیف پول/خریداران/بسته‌ها */
@ApiTags('site-settings')
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('site-settings')
export class SiteSettingsController {
  constructor(private readonly settings: SiteSettingsService) {}

  @Post('getBillingConfig')
  @ApiOperation({ summary: 'پکیج‌های شارژ + قواعد شارژ دلخواه + نردبان + قیمت‌های پیشنهاد تامین' })
  async getBillingConfig(@Body() _body: unknown) {
    return ok(await this.settings.publicBilling());
  }

  // (۲۴-۱۲ — خواستهٔ مالک) آمار واقعی صفحهٔ اول: عدد سرِ زبانِ هر روز، نه هاردکد
  // «خریدار = کل کاربران» (هر عضو آیمچ بالقوه خریدار است)، «فروشنده = کاربر با
  // حداقل یک آگهی»، «محصول = تعداد آگهی‌ها». کش ۱۵ دقیقه‌ای — صفحهٔ اول
  // پرمخاطب است و Atlas M0 نفس تازه می‌خواهد.
  @Post('getPublicStats')
  @ApiOperation({ summary: 'آمار عمومی صفحهٔ اول — خریداران/فروشندگان/محصولات (واقعی، کش‌شده)' })
  async getPublicStats() {
    return ok(await this.settings.publicStats());
  }

  // (۲۴-۱۲ — خواستهٔ مالک) برندبوک فعال — عمومی؛ فرانت CSS vars برند را
  // می‌سازد. پالت کامل + فهرست برندبوک‌ها برای نمایش است.
  @Post('getBrandTheme')
  @ApiOperation({ summary: 'برندبوک فعال + فهرست برندبوک‌ها — عمومی برای فرانت' })
  async getBrandTheme() {
    return ok(await this.settings.publicBrandTheme());
  }
}

/** پنل ادمین — انتخاب برندبوک فعال (۲۴-۱۲) */
@ApiTags('admin-site-settings')
@UseGuards(AdminJwtAuthGuard)
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('admin/site-settings')
export class AdminSiteSettingsController {
  constructor(private readonly settings: SiteSettingsService) {}

  @Post('setBrandTheme')
  @ApiOperation({ summary: 'انتخاب برندبوک رنگ برند — کل کلاینتها بعد از رفرش تغییر می‌کنند' })
  async setBrandTheme(@AdminId() adminId: string, @Body() dto: SetBrandThemeDto) {
    // (۲۴-۱۲) updatedBy ستون ObjectId است — رشتهٔ ثابت «admin» خطای
    // Malformed ObjectID می‌داد؛ id واقعی ادمینِ احرازشده پاس می‌شود.
    // کلید دلخواه custom:#hex یا کلید کتاب شناخته‌شده — سرویس نرمال می‌کند.
    return ok(await this.settings.setBrandTheme(dto.custom ?? dto.key, adminId));
  }
}
