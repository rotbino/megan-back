import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SiteSettingsService } from './site-settings.service';
import { ok } from '../common/api-response';

/**
 * تنظیمات عمومی — پیکربندی صورتحساب برای صفحات کیف پول/خریداران/بسته‌ها
 *
 * (۲۸-۱۲ برندبوک v8 — رفع ریشه‌ای) اندپوینت‌های رنگ برند (getBrandTheme
 * عمومی و admin/site-settings/setBrandTheme) به‌طور کامل حذف شدند — خواستهٔ
 * مالک: «اون تنظیم رو از ادمین بردار و بقیهٔ رنگ‌ها رو هم بردار و هاردکدی
 * به کل سایت قرمز دیواری رو اعمال کن». رنگ برند اکنون ثابت در کد فرانت
 * است (src/lib/theme.ts — قرمز دیواری #C32E2E) و از هیچ سروری نمی‌آید.
 */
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
}
