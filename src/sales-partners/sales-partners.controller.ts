import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../common/guards';
import { AdminJwtAuthGuard } from '../admin/admin-auth/admin-jwt.guard';
import { AdminId } from '../admin/admin-auth/admin-auth.controller';
import { CurrentUser, MaybeCurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/guards';
import { ok } from '../common/api-response';
import { SalesPartnersService } from './sales-partners.service';
import {
  AdminGrantV2Dto,
  AdminPartnerSettingsDto,
  AdminSetStatusV2Dto,
  CreatePartnerV2Dto,
  GetListDto,
  GetListV2Dto,
  GetProfileDto,
  PartnerCodeDto,
  RemoveCustomerV2Dto,
  RespondProposalDto,
  SaveMyProfileDto,
  SendOfferV2Dto,
  SendProposalDto,
  SetMyStatusV2Dto,
  UpdatePartnerV2Dto,
} from './dto';

/**
 * همکار فروش (۳۱-۱۲) — نقش سوم آیمچ: صاحب شبکهٔ خریداران.
 *
 * عمومی (بدون ورود): getList، getProfile، getListV2، getPublicV2 — بقیه ورود
 * می‌خواهند؛ گارد روش‌به‌روش است نه کلاس‌سطح (هم‌قاعدهٔ products/catalog).
 *
 * v2 (۳۱-۱۲ شب — بازطراحی سادهٔ مالک): کد عمومی، «مشتریان»، یک شهر/صنف،
 * آستانهٔ ۱۰ مشتری، پورسانت متنی. اندپوینت‌های v1 موقتاً می‌مانند تا تعویض
 * کامل فرانت؛ پس از آن حذف می‌شوند.
 */
@ApiTags('sales-partners')
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('sales-partners')
export class SalesPartnersController {
  constructor(private readonly partners: SalesPartnersService) {}

  // ─── عمومی — v1 (موقت) ─────────────────────────────────────────────────

  @Post('getList')
  @ApiOperation({ summary: 'v1 — لیست همکاران فروش درج‌شده (جستجوی صنف/شهر/نام)' })
  async getList(@Body() dto: GetListDto) {
    return ok(await this.partners.getList(dto));
  }

  @Post('getProfile')
  @ApiOperation({ summary: 'v1 — پروفایل عمومی با userName؛ null = 404' })
  async getProfile(@Body() dto: GetProfileDto) {
    return ok(await this.partners.getProfile(dto.userName));
  }

  // ─── عمومی — v2 ────────────────────────────────────────────────────────

  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth()
  @Post('getListV2')
  @ApiOperation({ summary: 'v2 — لیست عمومی همکاران فعال (آستانه ۱۰)؛ فیلتر نام استان/صنف + سورت' })
  async getListV2(@MaybeCurrentUser() viewer: AuthUser | null, @Body() dto: GetListV2Dto) {
    return ok(await this.partners.getListV2(dto, viewer));
  }

  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth()
  @Post('getPublicV2')
  @ApiOperation({ summary: 'v2 — پروفایل عمومی با کد (لینک مستقیم حتی قبل از فعال‌سازی)؛ null = 404' })
  async getPublicV2(@MaybeCurrentUser() viewer: AuthUser | null, @Body() dto: PartnerCodeDto) {
    return ok(await this.partners.getPublicV2(dto, viewer));
  }

  // ─── پنل — v1 (موقت) ───────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('getMyProfile')
  @ApiOperation({ summary: 'v1 — وضعیت من: ثبت‌نشده / در حال ساخت شبکه / درج‌شده' })
  async getMyProfile(@CurrentUser() user: AuthUser) {
    return ok(await this.partners.getMyProfile(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('saveMyProfile')
  @ApiOperation({ summary: 'v1 — ثبت/ویرایش پروفایل همکار فروش (هر کاربری)' })
  async saveMyProfile(@CurrentUser() user: AuthUser, @Body() dto: SaveMyProfileDto) {
    return ok(await this.partners.saveMyProfile(user, dto));
  }

  // ─── پنل — v2 ──────────────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('getMineV2')
  @ApiOperation({ summary: 'v2 — پروفایل همکاری من؛ null = ثبت‌نام نکرده (آنبوردینگ)' })
  async getMineV2(@CurrentUser() user: AuthUser) {
    return ok(await this.partners.getMineV2(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('createV2')
  @ApiOperation({ summary: 'v2 — ثبت‌نام همکاری: یک شهر + یک صنف + کسب‌وکار/درباره/سابقه/روش‌ها' })
  async createV2(@CurrentUser() user: AuthUser, @Body() dto: CreatePartnerV2Dto) {
    return ok(await this.partners.createV2(user, dto));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('updateV2')
  @ApiOperation({ summary: 'v2 — ویرایش بخش‌های آزاد پروفایل (شهر/صنف با ادمین)' })
  async updateV2(@CurrentUser() user: AuthUser, @Body() dto: UpdatePartnerV2Dto) {
    return ok(await this.partners.updateV2(user, dto));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('setMyStatusV2')
  @ApiOperation({ summary: 'v2 — توقف/ادامهٔ موقت نمایش در لیست — خودِ همکار' })
  async setMyStatusV2(@CurrentUser() user: AuthUser, @Body() dto: SetMyStatusV2Dto) {
    return ok(await this.partners.setMyStatusV2(user, dto));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('getMyCustomersV2')
  @ApiOperation({ summary: 'v2 — شبکهٔ مشتریان من (ذخیره‌کنندگان + رفرال)؛ بدون تلفن (حریم خصوصی)' })
  async getMyCustomersV2(@CurrentUser() user: AuthUser) {
    return ok(await this.partners.getMyCustomersV2(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('removeMyCustomerV2')
  @ApiOperation({ summary: 'v2 — حذف مشتری از شبکه (قطع رابطه — دوطرفه)' })
  async removeMyCustomerV2(@CurrentUser() user: AuthUser, @Body() dto: RemoveCustomerV2Dto) {
    return ok(await this.partners.removeMyCustomerV2(user, dto));
  }

  // ─── پیشنهادهای همکاری ─────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('sendProposal')
  @ApiOperation({ summary: 'v1 — ارسال پیشنهاد همکاری (فروشنده → همکار با userName)' })
  async sendProposal(@CurrentUser() user: AuthUser, @Body() dto: SendProposalDto) {
    return ok(await this.partners.sendProposal(user, dto));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('sendOfferV2')
  @ApiOperation({ summary: 'v2 — ارسال پیشنهاد همکاری (فروشنده → همکار با کد + پورسانت متنی)' })
  async sendOfferV2(@CurrentUser() user: AuthUser, @Body() dto: SendOfferV2Dto) {
    return ok(await this.partners.sendOfferV2(user, dto));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('getMyProposals')
  @ApiOperation({ summary: 'v1 — پیشنهادهای همکاری من — دریافت‌شده‌ها و ارسال‌شده‌ها' })
  async getMyProposals(@CurrentUser() user: AuthUser) {
    return ok(await this.partners.getMyProposals(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('getMyOffersV2')
  @ApiOperation({ summary: 'v2 — صندوق پیشنهادهای دریافتی همکار' })
  async getMyOffersV2(@CurrentUser() user: AuthUser) {
    return ok(await this.partners.getMyOffersV2(user));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('respondProposal')
  @ApiOperation({ summary: 'پاسخ به پیشنهاد همکاری — قبول/رد توسط خودِ همکار (v1 و v2 مشترک)' })
  async respondProposal(@CurrentUser() user: AuthUser, @Body() dto: RespondProposalDto) {
    return ok(await this.partners.respondProposal(user, dto));
  }

  // ─── عضویت در شبکه (سمت خریدار) ────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('savePartner')
  @ApiOperation({ summary: 'v2 — ذخیرهٔ پروفایل همکار = عضویت در شبکهٔ مشتریان او (toggle)' })
  async savePartner(@CurrentUser() user: AuthUser, @Body() dto: PartnerCodeDto) {
    return ok(await this.partners.savePartner(user, dto));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('isSavedPartner')
  @ApiOperation({ summary: 'v2 — آیا من مشتری این همکار هستم؟' })
  async isSavedPartner(@CurrentUser() user: AuthUser, @Body() dto: PartnerCodeDto) {
    return ok(await this.partners.isSavedPartner(user, dto));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('claimReferral')
  @ApiOperation({ summary: 'v2 — ثبت‌نام با لینک دعوت (?ref=کد) = ذخیرهٔ خودکار = مشتری او؛ idempotent' })
  async claimReferral(@CurrentUser() user: AuthUser, @Body() dto: PartnerCodeDto) {
    return ok(await this.partners.claimReferral(user, dto));
  }

  // ─── ادمین — توکن ادمین (نه کاربر) ─────────────────────────────────────

  @UseGuards(AdminJwtAuthGuard)
  @ApiBearerAuth()
  @Post('adminGetPartners')
  @ApiOperation({ summary: 'v2 — ادمین: همهٔ همکاران + موبایل + شبکه + وضعیت' })
  async adminGetPartners() {
    return ok(await this.partners.adminGetPartnersV2());
  }

  @UseGuards(AdminJwtAuthGuard)
  @ApiBearerAuth()
  @Post('adminSetPartnerSettings')
  @ApiOperation({ summary: 'v2 — ادمین: حداقل مشتری برای درج در لیست عمومی (پیش‌فرض ۰)' })
  async adminSetPartnerSettings(@AdminId() adminId: string, @Body() dto: AdminPartnerSettingsDto) {
    return ok(
      await this.partners.adminSetPartnerSettingsV2(adminId, dto),
      'تنظیمات نمایش همکاران فروش ذخیره شد.',
    );
  }

  @UseGuards(AdminJwtAuthGuard)
  @ApiBearerAuth()
  @Post('adminSetPartnerStatus')
  @ApiOperation({ summary: 'v2 — ادمین: تعلیق/رفع تعلیق همکار' })
  async adminSetPartnerStatus(@Body() dto: AdminSetStatusV2Dto) {
    return ok(await this.partners.adminSetPartnerStatusV2(dto));
  }

  @UseGuards(AdminJwtAuthGuard)
  @ApiBearerAuth()
  @Post('adminGrant')
  @ApiOperation({ summary: 'v2 — ادمین: اعطای صنف/شهر بیشتر (پاداش رشد)' })
  async adminGrant(@Body() dto: AdminGrantV2Dto) {
    return ok(await this.partners.adminGrantV2(dto));
  }
}
