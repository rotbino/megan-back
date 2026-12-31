import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/guards';
import { ok } from '../common/api-response';
import { SalesPartnersService } from './sales-partners.service';
import { GetListDto, GetProfileDto, RespondProposalDto, SaveMyProfileDto, SendProposalDto } from './dto';

/**
 * همکار فروش (۳۱-۱۲) — نقش سوم آیمچ: صاحب شبکهٔ خریداران.
 *
 * عمومی (بدون ورود): getList، getProfile — بقیه ورود می‌خواهند؛ گارد
 * روش‌به‌روش است نه کلاس‌سطح (هم‌قاعدهٔ products/catalog).
 */
@ApiTags('sales-partners')
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('sales-partners')
export class SalesPartnersController {
  constructor(private readonly partners: SalesPartnersService) {}

  // ─── عمومی — /partners ────────────────────────────────────────────────

  @Post('getList')
  @ApiOperation({ summary: 'لیست همکاران فروش درج‌شده — جستجوی صنف/شهر/نام در همان کادر' })
  async getList(@Body() dto: GetListDto) {
    return ok(await this.partners.getList(dto));
  }

  @Post('getProfile')
  @ApiOperation({ summary: 'پروفایل عمومی همکار فروش — شبکه و اعضا (بدون اطلاعات تماس)؛ null = 404' })
  async getProfile(@Body() dto: GetProfileDto) {
    return ok(await this.partners.getProfile(dto.userName));
  }

  // ─── پنل ──────────────────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('getMyProfile')
  @ApiOperation({ summary: 'وضعیت من: ثبت‌نشده / در حال ساخت شبکه / درج‌شده + پیشنهادهای در انتظار' })
  async getMyProfile(@CurrentUser() user: AuthUser) {
    return ok(await this.partners.getMyProfile(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('saveMyProfile')
  @ApiOperation({ summary: 'ثبت/ویرایش پروفایل همکار فروش — هر کاربری (خریدار یا فروشنده)' })
  async saveMyProfile(@CurrentUser() user: AuthUser, @Body() dto: SaveMyProfileDto) {
    return ok(await this.partners.saveMyProfile(user, dto));
  }

  // ─── پیشنهادهای همکاری ─────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('sendProposal')
  @ApiOperation({ summary: 'ارسال پیشنهاد همکاری (فروشنده → همکار فروش) — پورسانت در ازای عرضه به شبکه' })
  async sendProposal(@CurrentUser() user: AuthUser, @Body() dto: SendProposalDto) {
    return ok(await this.partners.sendProposal(user, dto));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('getMyProposals')
  @ApiOperation({ summary: 'پیشنهادهای همکاری من — دریافت‌شده‌ها و ارسال‌شده‌ها' })
  async getMyProposals(@CurrentUser() user: AuthUser) {
    return ok(await this.partners.getMyProposals(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('respondProposal')
  @ApiOperation({ summary: 'پاسخ به پیشنهاد همکاری — قبول/رد توسط خودِ همکار' })
  async respondProposal(@CurrentUser() user: AuthUser, @Body() dto: RespondProposalDto) {
    return ok(await this.partners.respondProposal(user, dto));
  }
}
