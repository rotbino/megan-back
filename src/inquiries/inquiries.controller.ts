import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/guards';
import { ok } from '../common/api-response';
import { InquiriesService } from './inquiries.service';
import {
  CreateInquiryDto,
  InquiryIdDto,
  QuoteProformaDto,
  RequestEditDto,
} from './dto';

/**
 * استعلام/پیش‌فاکتور کاتالوگ (۲۸-۱۲ «کاتالوگ حرفه‌ای») — همهٔ اندپوینت‌ها
 * ورود می‌خواهند؛ گاردها روش‌به‌روش (نه کلاس‌سطح) — الگوی بقیهٔ ماژول‌ها.
 * نامحدود برای همهٔ بسته‌ها (قاعدهٔ مالک ۲۸-۱۲) — فقط حد نرخ.
 */
@ApiTags('inquiries')
@Controller('inquiries')
export class InquiriesController {
  constructor(private readonly inquiries: InquiriesService) {}

  /** ثبت استعلام — خریدار (سبد کاتالوگ) */
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 12, ttl: 3_600_000 } })
  @Post('create')
  @ApiOperation({ summary: 'ثبت استعلام قیمت از کاتالوگ — سبد چندکالایی + یادداشت' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateInquiryDto) {
    return ok(await this.inquiries.create(user, dto));
  }

  /** لیست استعلام‌های دریافتی — فروشنده (پنل → کاتالوگ من) */
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('getForSeller')
  @ApiOperation({ summary: 'استعلام‌های کاتالوگ من + شمار جدید' })
  async getForSeller(@CurrentUser() user: AuthUser) {
    return ok(await this.inquiries.getForSeller(user));
  }

  /** لیست استعلام‌های ارسالی — خریدار (پنل → استعلام‌های من) */
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('getForBuyer')
  @ApiOperation({ summary: 'استعلام‌های ارسالی من + وضعیت پیش‌فاکتور' })
  async getForBuyer(@CurrentUser() user: AuthUser) {
    return ok(await this.inquiries.getForBuyer(user));
  }

  /** صدور/بازصدور پیش‌فاکتور — فروشنده */
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('quote')
  @ApiOperation({ summary: 'صدور پیش‌فاکتور در پاسخ استعلام (اقلام/حمل/اعتبار/شرایط)' })
  async quote(@CurrentUser() user: AuthUser, @Body() dto: QuoteProformaDto) {
    return ok(await this.inquiries.quote(user, dto));
  }

  /** تأیید پیش‌فاکتور — خریدار */
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('accept')
  @ApiOperation({ summary: 'تأیید پیش‌فاکتور — سند نهایی می‌شود' })
  async accept(@CurrentUser() user: AuthUser, @Body() dto: InquiryIdDto) {
    return ok(await this.inquiries.accept(user, dto.inquiryId));
  }

  /** درخواست اصلاح — خریدار */
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('requestEdit')
  @ApiOperation({ summary: 'درخواست اصلاح پیش‌فاکتور با یادداشت' })
  async requestEdit(@CurrentUser() user: AuthUser, @Body() dto: RequestEditDto) {
    return ok(await this.inquiries.requestEdit(user, dto.inquiryId, dto.note));
  }

  /** لغو — خریدار */
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('cancel')
  @ApiOperation({ summary: 'لغو استعلام توسط خریدار (فقط قبل از تأیید)' })
  async cancel(@CurrentUser() user: AuthUser, @Body() dto: InquiryIdDto) {
    return ok(await this.inquiries.cancelByBuyer(user, dto.inquiryId));
  }

  /** رد/بستن — فروشنده */
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('decline')
  @ApiOperation({ summary: 'بستن استعلام توسط فروشنده (فقط قبل از تأیید)' })
  async decline(@CurrentUser() user: AuthUser, @Body() dto: InquiryIdDto) {
    return ok(await this.inquiries.declineBySeller(user, dto.inquiryId));
  }
}
