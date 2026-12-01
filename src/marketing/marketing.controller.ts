import { Body, Controller, createParamDecorator, Delete, ExecutionContext, ForbiddenException, Get, HttpCode, Param, Patch, Post, Query, SetMetadata, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ok } from '../common/api-response';
import { AdminJwtAuthGuard } from '../admin/admin-auth/admin-jwt.guard';
import { AdminRolesGuard } from '../admin/admin-auth/admin-roles.guard';
import { PrismaService } from '../common/prisma/prisma.module';
import { MarketingService, type ActorCtx } from './marketing.service';
import { MarketingSupportersService } from './marketing-supporters.service';
import { MarketingReportsService } from './marketing-reports.service';
import { MarketingTaxonomyService } from './marketing-taxonomy.service';
import { MarketingWalletService } from './marketing-wallet.service';
import {
  CrmAccountDto,
  CrmNoteDto,
  CrmNotificationsReadDto,
  CrmPanelLinkDto,
  CrmPoolQueryDto,
  CrmRecordCallDto,
  CrmScopeSizeDto,
  CrmStartDto,
  CrmSupporterCreateDto,
  CrmSupporterUpdateDto,
  CrmTaskDoneDto,
  CrmTasksQueryDto,
  CrmWaitingQueryDto,
  CrmWithdrawDto,
  CrmWithdrawReviewDto,
} from './dto';

/** هویت ادمین + سرنخِ بازیِ مدیر — پشت AdminJwtAuthGuard روی request قرار دارد */
export interface AdminActorInfo {
  adminId: string;
  adminRole: string;
  adminUsername: string;
  actingSupporter?: string;
}

export { publicWebUrl, siteLink, panelProductsLink, catalogLink, catalogPublicIdOf } from './marketing-links';
import { siteLink, publicWebUrl } from './marketing-links';

export const AdminActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): AdminActorInfo => {
  const request = ctx.switchToHttp().getRequest<{
    adminId?: string;
    adminRole?: string;
    adminUsername?: string;
    headers?: Record<string, string>;
  }>();
  return {
    adminId: request.adminId ?? '',
    adminRole: request.adminRole ?? '',
    adminUsername: request.adminUsername ?? '',
    actingSupporter: (request.headers?.['x-marketing-supporter'] as string) ?? undefined,
  };
});

/**
 * پنل بازاریابی — پنل تیم فعال‌سازی کاربران باسکولی (۳۰-۱۱ طرح مالک).
 *
 * بازیگر: مدیر ارشد (دید کل + می‌تواند با هدر x-marketing-supporter به‌جای هر
 * کارشناس فروش بازی کند — برای پیش‌نمایش و پشتیبانی خودش) یا کارشناس فروش
 * (AdminUser با role=SUPPORTER — فقط دسته‌های سپرده‌شده و سرنخ‌های خودش).
 *
 * مدیریت کارشناسان فروش فقط مدیر است؛ بقیهٔ اندپوینت‌ها مشترک با دامنهٔ بازیگر.
 */
@ApiTags('marketing')
@Throttle({ default: { limit: 240, ttl: 60_000 } })
@UseGuards(AdminJwtAuthGuard)
@Controller('marketing')
export class MarketingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly marketing: MarketingService,
    private readonly supporters: MarketingSupportersService,
    private readonly reporting: MarketingReportsService,
    private readonly taxonomy: MarketingTaxonomyService,
    private readonly wallet: MarketingWalletService,
  ) {}

  /** بازیگر فعلی را حل می‌کند — مدیر، یا کارشناس فروشِ همین حساب (یا کارشناس فروشِ انتخاب مدیر) */
  private async actor(a: AdminActorInfo): Promise<ActorCtx> {
    const manager = a.adminRole === 'SUPER_ADMIN';
    if (!manager && a.adminRole !== 'SUPPORTER') {
      throw new ForbiddenException({ code: 'MARKETING_ROLE', message: 'این پنل برای مدیران و کارشناسان فروش دعوت است.' });
    }

    let supporterId: string | null = null;
    if (manager) {
      const h = a.actingSupporter;
      if (h && h !== 'none' && /^[0-9a-f]{24}$/i.test(h)) {
        const s = await this.prisma.crmSupporter.findUnique({ where: { id: h } });
        if (s?.isActive) supporterId = s.id;
      }
    } else {
      const s = await this.prisma.crmSupporter.findFirst({ where: { adminUserId: a.adminId } });
      if (!s || !s.isActive)
        throw new ForbiddenException({ code: 'MARKETING_NOT_EXPERT', message: 'حساب شما کارشناس فروش فعال پنل بازاریابی نیست؛ با مدیر هماهنگ کنید.' });
      supporterId = s.id;
    }

    let name = 'مدیر ایمچ';
    let categoryIds: number[] = [];
    let dailyTarget = 30;
    if (supporterId) {
      const s = await this.prisma.crmSupporter.findUniqueOrThrow({ where: { id: supporterId } });
      name = s.name;
      categoryIds = s.categoryIds;
      dailyTarget = s.dailyTarget;
    }
    return { manager, supporterId, supporterName: name, categoryIds, dailyTarget };
  }

  /** کد رفرال کارشناس فروش بازیگر — کد داخل توکن دعوت می‌نشیند (معرفِ ورود
   *  مستقیم) و در لینک‌های دیگر (پنل/کاتالوگ) هم می‌آید؛ link = لینک عمومی
   *  سهم‌گستره («زیرمجموعه من») — صفحهٔ اصلی سایت با کد رفرال */
  private async referralOf(actor: ActorCtx): Promise<{ code: string | null; link: string }> {
    if (!actor.supporterId) return { code: null, link: `${publicWebUrl()}/` };
    const s = await this.prisma.crmSupporter.findUnique({ where: { id: actor.supporterId } });
    if (s?.userId) {
      const u = await this.prisma.user.findUnique({ where: { id: s.userId }, select: { referralCode: true } });
      if (u?.referralCode) return { code: u.referralCode, link: siteLink(u.referralCode) };
    }
    return { code: null, link: `${publicWebUrl()}/` };
  }

  /** داده‌های «من» — نقش، دامنه و لینک دعوت کارشناس فروش (برای ارسال پیامک) */
  @Get('me')
  @ApiOperation({ summary: 'بازیگر فعلی: مدیر یا کارشناس فروش + دامنهٔ دسته‌ها + کد رفرال' })
  async me(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    const referral = await this.referralOf(actor);
    if (!actor.supporterId) {
      const supporters = await this.supporters.list();
      return ok({
        role: 'MANAGER' as const,
        supporterId: null,
        name: actor.supporterName,
        categoryIds: [] as number[],
        categoryNames: [] as string[],
        dailyTarget: actor.dailyTarget,
        referral,
        supporters: supporters.map((s) => ({ id: s.id, name: s.name, phone: s.phone, referralLink: s.referralLink })),
      });
    }
    const s = await this.prisma.crmSupporter.findUniqueOrThrow({ where: { id: actor.supporterId } });
    const tree = await this.taxonomy.tree();
    const catNames = s.categoryIds.map((c) => tree.byId.get(c)?.name ?? `دستهٔ ${c}`);
    return ok({
      role: 'SUPPORTER' as const,
      supporterId: s.id,
      name: s.name,
      categoryIds: s.categoryIds,
      categoryNames: catNames,
      dailyTarget: s.dailyTarget,
      referral,
    });
  }

  @Get('overview')
  @ApiOperation({ summary: 'داشبورد: قیف، کارتابل، تماس‌های امروز، اطلاع‌رسانی‌ها، آمار تیم (مدیر)' })
  async overview(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.marketing.overview(actor));
  }

  /** استخر کامل فقط برای مدیر (دید بدون کارشناس فروش) — کارشناسان فروش فقط سرِ لیست «منتظر دعوت» را می‌بینند (حریم داده‌ها) */
  @Get('pool')
  @ApiOperation({ summary: 'استخر کامل سرنخ‌ها — فقط مدیر' })
  async pool(@AdminActor() a: AdminActorInfo, @Query() dto: CrmPoolQueryDto) {
    const actor = await this.actor(a);
    if (!actor.manager || actor.supporterId) {
      throw new ForbiddenException({ code: 'MARKETING_POOL_MANAGER_ONLY', message: 'استخر کامل دعوت فقط برای مدیر است — کارشناسان فروش از «کاربران منتظر دعوت» کار می‌کنند.' });
    }
    return ok(await this.marketing.pool(actor, dto));
  }

  /** کاربران منتظر دعوت — حداکثر ۱۰ نفر با بالاترین امتیاز؛ فیلتر استان/شهر (کش ۱ ساعته) */
  @Get('waiting')
  @ApiOperation({ summary: 'کاربران منتظر دعوت — سرِ استخر + جواب‌نداده‌ها؛ حداکثر ۱۰ نفر' })
  async waiting(@AdminActor() a: AdminActorInfo, @Query() dto: CrmWaitingQueryDto) {
    const actor = await this.actor(a);
    return ok(
      await this.marketing.waiting(actor, { provinceId: dto.provinceId, cityId: dto.cityId }),
    );
  }

  /** ثبت نتیجهٔ تماس — جریان ساده: جواب نداد / جواب داد (زمان تماس بعدی) / موافقت (لینک دعوت) */
  @Post('call')
  @HttpCode(200)
  @ApiOperation({ summary: 'ثبت نتیجهٔ تماس — leadId یا userId؛ سرنخ نبود همان لحظه ساخته می‌شود' })
  async recordCall(@AdminActor() a: AdminActorInfo, @Body() dto: CrmRecordCallDto) {
    const actor = await this.actor(a);
    const referral = await this.referralOf(actor);
    return ok(
      await this.marketing.recordCall(
        actor,
        { leadId: dto.leadId, userId: dto.userId, outcome: dto.outcome, text: dto.text, days: dto.days, messengers: dto.messengers },
        referral,
      ),
    );
  }

  /** ارسال لینک دعوت (خواستهٔ مالک ۱-۲ نهایی): لینک اصلی = لینک توکن‌دارِ
   *  ورود مستقیم برای همین فروشنده — کلیک = ورود خودکار + دیدن مستقیم
   *  فهرست محصولاتش؛ «لینک‌های دیگر» (پنل + کاتالوگ با کد دعوت) برای نیاز
   *  بازاریاب */
  @Post('panel-link')
  @HttpCode(200)
  @ApiOperation({ summary: 'لینک دعوت مستقیم — leadId یا userId؛ متن آماده + لینک‌های پنل/کاتالوگ با کد دعوت' })
  async panelLink(@AdminActor() a: AdminActorInfo, @Body() dto: CrmPanelLinkDto) {
    const actor = await this.actor(a);
    const referral = await this.referralOf(actor);
    return ok(await this.marketing.panelLink(actor, { leadId: dto.leadId, userId: dto.userId }, referral));
  }

  /** تیک «لینک ورود به پنل را برای کاربر ارسال کردم» (خواستهٔ مالک ۱-۱۲-۴) —
   *  مهر linkSentAt روی سرنخ ثبت می‌شود؛ تب «وارد نشده» با همین مهر ساخته می‌شود */
  @Post('leads/:id/link-sent')
  @HttpCode(200)
  @ApiOperation({ summary: 'تیک ارسال لینک — تایید کارشناسِ ارسالِ واقعی لینک ورود به پنل' })
  async linkSent(@AdminActor() a: AdminActorInfo, @Param('id') id: string) {
    const actor = await this.actor(a);
    return ok(await this.marketing.confirmLinkSent(actor, id));
  }

  /** تب‌های صفحهٔ «کاربران و دعوت» (خواستهٔ مالک ۱-۱۲-۴) — به‌جز تب اول
   *  (منتظر دعوت = همان /waiting): واردنشده/واردشده/فعال/بدون‌پکیج/ویژه + شمارش‌ها */
  @Get('invite-tabs')
  @ApiOperation({ summary: 'تب‌های کاربران و دعوت — فقط دامنهٔ بازیگر (مدیر: همهٔ کارشناسان)' })
  async inviteTabs(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.marketing.inviteTabs(actor));
  }

  /** کاتالوگ فروشنده — کالاهایش پیش از تماس (آگاهی کامل کارشناس فروش) */
  @Get('catalog/:userId')
  @ApiOperation({ summary: 'کاتالوگ کاربر — ۴۰ کالای آخر با قیمت/موجودی/دسته' })
  async catalog(@AdminActor() a: AdminActorInfo, @Param('userId') userId: string) {
    await this.actor(a);
    return ok(await this.marketing.catalog(userId));
  }

  @Post('leads/start')
  @ApiOperation({ summary: 'شروع دعوت (حداکثر ۱۰۰ کاربر): سرنخ + تسک تماس اول می‌سازد' })
  async start(@AdminActor() a: AdminActorInfo, @Body() dto: CrmStartDto) {
    const actor = await this.actor(a);
    return ok(await this.marketing.start(actor, dto.userIds));
  }

  @Get('leads')
  @ApiOperation({ summary: 'سرنخ‌های بازیگر (مدیر: همه/به تفکیک) با فیلتر مرحله' })
  async leads(
    @AdminActor() a: AdminActorInfo,
    @Query('stage') stage?: string,
    @Query('supporter') supporter?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: string,
  ) {
    const actor = await this.actor(a);
    return ok(
      await this.marketing.leads(actor, {
        stage,
        supporter,
        page: page ? Number(page) : undefined,
        pageSize: pageSize ? Number(pageSize) : undefined,
        sort,
      }),
    );
  }

  @Get('leads/:id')
  @ApiOperation({ summary: 'جزئیات سرنخ: پروفایل، آمار آگهی، تایم‌لاین کامل، تسک‌ها' })
  async lead(@AdminActor() a: AdminActorInfo, @Param('id') id: string) {
    const actor = await this.actor(a);
    return ok(await this.marketing.lead(actor, id));
  }

  @Post('leads/:id/note')
  @ApiOperation({ summary: 'یاداشت آزاد روی تایم‌لاین سرنخ' })
  async note(@AdminActor() a: AdminActorInfo, @Param('id') id: string, @Body() dto: CrmNoteDto) {
    const actor = await this.actor(a);
    return ok(await this.marketing.note(actor, id, dto.text));
  }

  @Post('leads/:id/sms-link')
  @ApiOperation({ summary: 'ارسال لینک دعوت با کد رفرال کارشناس فروش — متن ثبت و مرحله جلو می‌رود' })
  async smsLink(@AdminActor() a: AdminActorInfo, @Param('id') id: string) {
    const actor = await this.actor(a);
    const referral = await this.referralOf(actor);
    return ok(await this.marketing.smsLink(actor, id, referral));
  }

  @Post('leads/:id/account')
  @ApiOperation({ summary: 'فعال/غیرفعال کردن اکانت کاربر — پنهان‌سازی آگهی‌ها از نمایش عمومی' })
  async account(@AdminActor() a: AdminActorInfo, @Param('id') id: string, @Body() dto: CrmAccountDto) {
    const actor = await this.actor(a);
    return ok(await this.marketing.setAccountActive(actor, id, dto.active));
  }

  @Get('tasks/count')
  @ApiOperation({ summary: 'شمارش کارتابل — برای نشان قرمز منو' })
  async taskCounts(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.marketing.taskCounts(actor));
  }

  @Get('tasks')
  @ApiOperation({ summary: 'کارتابل: سررسی/امروز/آینده + تماس‌های امروز + پیشنهاد منتظرها' })
  async tasks(@AdminActor() a: AdminActorInfo, @Query() dto: CrmTasksQueryDto) {
    const actor = await this.actor(a);
    return ok(await this.marketing.tasks(actor, { includeSuggestions: dto.includeSuggestions }));
  }

  @Post('tasks/:id/done')
  @HttpCode(200)
  @ApiOperation({ summary: 'انجام تسک — تا این را نزنیم در کارتابل می‌ماند' })
  async taskDone(@AdminActor() a: AdminActorInfo, @Param('id') id: string, @Body() dto: CrmTaskDoneDto) {
    const actor = await this.actor(a);
    return ok(await this.marketing.taskDone(actor, id, dto.result));
  }

  @Post('tasks/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'لغو تسک' })
  async taskCancel(@AdminActor() a: AdminActorInfo, @Param('id') id: string) {
    const actor = await this.actor(a);
    return ok(await this.marketing.taskCancel(actor, id));
  }

  @Get('notifications')
  @ApiOperation({ summary: 'اطلاع‌رسانی‌های بازیگر + شمار خوانده‌نشده' })
  async notifications(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.marketing.notifications(actor));
  }

  @Post('notifications/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'خواندن اطلاع‌رسانی‌ها (تکی یا همه)' })
  async notificationsRead(@AdminActor() a: AdminActorInfo, @Body() dto: CrmNotificationsReadDto) {
    const actor = await this.actor(a);
    return ok(await this.marketing.notificationsRead(actor, dto.ids, dto.all));
  }

  @Post('sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'سینک دستی رویدادهای کاربران (ورود/ایمپورت/قیمت) با سرنخ‌ها' })
  async sync(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.marketing.sync(actor, true));
  }

  @Get('reports/overview')
  @ApiOperation({ summary: 'گزارش‌ها: قیف، عملکرد کارشناسان فروش، پیشرفت دسته‌ها، روند ۱۴ روزه' })
  async reports(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.reporting.overview(actor.supporterId));
  }

  @Get('taxonomy')
  @ApiOperation({ summary: 'درخت دسته‌ها برای انتخاب‌گر گروه/زیرگروه (مدیریت کارشناسان فروش)' })
  async taxonomyTree() {
    return ok(await this.taxonomy.pickerTree());
  }

  @Get('taxonomy/counts')
  @ApiOperation({ summary: 'شمار کاربر/آگهی زیردرخت هر گره — برنامه‌ریزی بار دعوت (کش ۲ دقیقه)' })
  async taxonomyCounts() {
    return ok(await this.taxonomy.counts());
  }

  @Post('taxonomy/scope-size')
  @HttpCode(200)
  @ApiOperation({ summary: 'مجموع دقیق کاربران/آگهی‌های اجتماع زیردرخت‌های انتخابی — بار تماس کارشناس فروش' })
  async scopeSize(@Body() dto: CrmScopeSizeDto) {
    return ok(await this.taxonomy.scopeSize(dto.categoryIds));
  }

  /* ───────────── مدیریت کارشناسان فروش — فقط مدیر ارشد ───────────── */

    /* ─────────────── زیرمجموعه من + کیف پول کارشناس فروش (خواستهٔ مالک ۱-۱۲) ─────────────── */

  @Get('my-team')
  @ApiOperation({ summary: 'زیرمجموعه‌های کارشناس: ثبت‌نام‌شده‌ها با لینک دعوت + درآمد از خریدهایشان' })
  async myTeam(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.wallet.myTeam(actor));
  }

  @Get('my-wallet')
  @ApiOperation({ summary: 'کیف پول کارشناس: موجودی + در دسترس + تاریخچهٔ درآمد/برداشت' })
  async myWallet(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.wallet.myWallet(actor));
  }

  @Post('my-wallet/withdraw')
  @ApiOperation({ summary: 'درخواست برداشت — واریز کارت‌به‌کارت دستی؛ مدیر پس از واریز تأیید می‌کند' })
  async withdraw(@AdminActor() a: AdminActorInfo, @Body() dto: CrmWithdrawDto) {
    const actor = await this.actor(a);
    return ok(await this.wallet.withdraw(actor, dto.amount), 'درخواست برداشت ثبت شد — پس از واریز کارت‌به‌کارت و ارسال فیش، تأیید می‌شود.');
  }

  @Get('withdrawals')
  @ApiOperation({ summary: 'مدیر: صف درخواست‌های برداشت کارشناسان (فیلتر وضعیت اختیاری)' })
  async withdrawals(@AdminActor() a: AdminActorInfo, @Query('status') status?: string) {
    const actor = await this.actor(a);
    return ok(await this.wallet.withdrawals(actor, status));
  }

  @Post('withdrawals/:id/review')
  @ApiOperation({ summary: 'مدیر: تأیید (کم می‌شود از موجودی) یا رد (با دلیل) درخواست برداشت' })
  async reviewWithdrawal(@AdminActor() a: AdminActorInfo, @Param('id') id: string, @Body() dto: CrmWithdrawReviewDto) {
    const actor = await this.actor(a);
    return ok(await this.wallet.reviewWithdrawal({ ...actor, adminId: a.adminId }, id, dto.approve, dto.note));
  }

@Get('supporters')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @ApiOperation({ summary: 'فهرست کارشناسان فروش + آمار عملکرد + کد رفرال هر کدام' })
  async supportersList() {
    return ok(await this.supporters.list());
  }

  @Get('supporters/scope-sizes')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @ApiOperation({ summary: 'شمار کاربران/آگهی دامنهٔ هر کارشناس فروش — برنامه‌ریزی بار دعوت (کش ۲ دقیقه)' })
  async supportersScopeSizes() {
    const rows = await this.prisma.crmSupporter.findMany({ select: { id: true, categoryIds: true } });
    const map = await this.taxonomy.scopeSizes(rows.map((r) => ({ id: r.id, categoryIds: r.categoryIds })));
    const out: Record<string, { users: number; ads: number }> = {};
    for (const [k, v] of map) out[k] = v;
    return ok(out);
  }

  @Post('supporters')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @ApiOperation({ summary: 'ثبت کارشناس فروش جدید: حساب ورود + کد رفرال + دسته‌های سپرده‌شده' })
  async supportersCreate(@Body() dto: CrmSupporterCreateDto) {
    return ok(await this.supporters.create(dto));
  }

  @Patch('supporters/:id')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @ApiOperation({ summary: 'ویرایش کارشناس فروش: دسته‌ها/سهمیه/وضعیت/رمز' })
  async supportersUpdate(@Param('id') id: string, @Body() dto: CrmSupporterUpdateDto) {
    return ok(await this.supporters.update(id, dto));
  }

  @Delete('supporters/:id')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @HttpCode(200)
  @ApiOperation({ summary: 'غیرفعال‌سازی کارشناس فروش — سرنخ‌ها به استخر برمی‌گردند' })
  async supportersRemove(@Param('id') id: string) {
    return ok(await this.supporters.remove(id));
  }
}
