import { Body, Controller, createParamDecorator, Delete, ExecutionContext, ForbiddenException, Get, HttpCode, Param, Patch, Post, Query, SetMetadata, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ok } from '../common/api-response';
import { AdminJwtAuthGuard } from '../admin/admin-auth/admin-jwt.guard';
import { AdminRolesGuard } from '../admin/admin-auth/admin-roles.guard';
import { PrismaService } from '../common/prisma/prisma.module';
import { CrmService, type ActorCtx } from './crm.service';
import { CrmSupportersService } from './crm-supporters.service';
import { CrmReportsService } from './crm-reports.service';
import { CrmTaxonomyService } from './crm-taxonomy.service';
import {
  CrmAccountDto,
  CrmNoteDto,
  CrmNotificationsReadDto,
  CrmPoolQueryDto,
  CrmRecordCallDto,
  CrmScopeSizeDto,
  CrmStartDto,
  CrmSupporterCreateDto,
  CrmSupporterUpdateDto,
  CrmTaskDoneDto,
  CrmTasksQueryDto,
  CrmWaitingQueryDto,
} from './dto';

/** هویت ادمین + سرنخِ بازیِ مدیر — پشت AdminJwtAuthGuard روی request قرار دارد */
export interface AdminActorInfo {
  adminId: string;
  adminRole: string;
  adminUsername: string;
  actingSupporter?: string;
}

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
    actingSupporter: (request.headers?.['x-crm-supporter'] as string) ?? undefined,
  };
});

/**
 * سی‌آرام دعوت — پنل تیم فعال‌سازی کاربران باسکولی (۳۰-۱۱ طرح مالک).
 *
 * بازیگر: مدیر ارشد (دید کل + می‌تواند با هدر x-crm-supporter به‌جای هر
 * پشتیبان بازی کند — برای پیش‌نمایش و پشتیبانی خودش) یا پشتیبان
 * (AdminUser با role=SUPPORTER — فقط دسته‌های سپرده‌شده و سرنخ‌های خودش).
 *
 * مدیریت پشتیبان‌ها فقط مدیر است؛ بقیهٔ اندپوینت‌ها مشترک با دامنهٔ بازیگر.
 */
@ApiTags('crm')
@Throttle({ default: { limit: 240, ttl: 60_000 } })
@UseGuards(AdminJwtAuthGuard)
@Controller('crm')
export class CrmController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crm: CrmService,
    private readonly supporters: CrmSupportersService,
    private readonly reporting: CrmReportsService,
    private readonly taxonomy: CrmTaxonomyService,
  ) {}

  /** بازیگر فعلی را حل می‌کند — مدیر، یا پشتیبانِ همین حساب (یا پشتیبانِ انتخاب مدیر) */
  private async actor(a: AdminActorInfo): Promise<ActorCtx> {
    const manager = a.adminRole === 'SUPER_ADMIN';
    if (!manager && a.adminRole !== 'SUPPORTER') {
      throw new ForbiddenException({ code: 'CRM_ROLE', message: 'این پنل برای مدیران و پشتیبان‌های دعوت است.' });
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
        throw new ForbiddenException({ code: 'CRM_NOT_SUPPORTER', message: 'حساب شما پشتیبان فعال CRM نیست؛ با مدیر هماهنگ کنید.' });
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

  /** کد رفرال پشتیبان بازیگر — برای پیامک لینک دعوت */
  private async referralOf(actor: ActorCtx): Promise<{ code: string | null; link: string }> {
    if (!actor.supporterId) return { code: null, link: 'https://imach.ir/panel' };
    const s = await this.prisma.crmSupporter.findUnique({ where: { id: actor.supporterId } });
    if (s?.userId) {
      const u = await this.prisma.user.findUnique({ where: { id: s.userId }, select: { referralCode: true } });
      if (u?.referralCode) return { code: u.referralCode, link: `https://imach.ir/?ref=${u.referralCode}` };
    }
    return { code: null, link: 'https://imach.ir/panel' };
  }

  /** داده‌های «من» — نقش، دامنه و لینک دعوت پشتیبان (برای ارسال پیامک) */
  @Get('me')
  @ApiOperation({ summary: 'بازیگر فعلی: مدیر یا پشتیبان + دامنهٔ دسته‌ها + کد رفرال' })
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
    return ok(await this.crm.overview(actor));
  }

  /** استخر کامل فقط برای مدیر (دید بدون پشتیبان) — پشتیبان‌ها فقط سرِ لیست «منتظر دعوت» را می‌بینند (حریم داده‌ها) */
  @Get('pool')
  @ApiOperation({ summary: 'استخر کامل سرنخ‌ها — فقط مدیر' })
  async pool(@AdminActor() a: AdminActorInfo, @Query() dto: CrmPoolQueryDto) {
    const actor = await this.actor(a);
    if (!actor.manager || actor.supporterId) {
      throw new ForbiddenException({ code: 'CRM_POOL_MANAGER_ONLY', message: 'استخر کامل دعوت فقط برای مدیر است — پشتیبان‌ها از «کاربران منتظر دعوت» کار می‌کنند.' });
    }
    return ok(await this.crm.pool(actor, dto));
  }

  /** کاربران منتظر دعوت — حداکثر ۱۰ نفر با بالاترین امتیاز؛ فیلتر استان/شهر (کش ۱ ساعته) */
  @Get('waiting')
  @ApiOperation({ summary: 'کاربران منتظر دعوت — سرِ استخر + جواب‌نداده‌ها؛ حداکثر ۱۰ نفر' })
  async waiting(@AdminActor() a: AdminActorInfo, @Query() dto: CrmWaitingQueryDto) {
    const actor = await this.actor(a);
    return ok(
      await this.crm.waiting(actor, { provinceId: dto.provinceId, cityId: dto.cityId }),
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
      await this.crm.recordCall(
        actor,
        { leadId: dto.leadId, userId: dto.userId, outcome: dto.outcome, text: dto.text, days: dto.days },
        referral,
      ),
    );
  }

  /** کاتالوگ فروشنده — کالاهایش پیش از تماس (آگاهی کامل پشتیبان) */
  @Get('catalog/:userId')
  @ApiOperation({ summary: 'کاتالوگ کاربر — ۴۰ کالای آخر با قیمت/موجودی/دسته' })
  async catalog(@AdminActor() a: AdminActorInfo, @Param('userId') userId: string) {
    await this.actor(a);
    return ok(await this.crm.catalog(userId));
  }

  @Post('leads/start')
  @ApiOperation({ summary: 'شروع دعوت (حداکثر ۱۰۰ کاربر): سرنخ + تسک تماس اول می‌سازد' })
  async start(@AdminActor() a: AdminActorInfo, @Body() dto: CrmStartDto) {
    const actor = await this.actor(a);
    return ok(await this.crm.start(actor, dto.userIds));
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
      await this.crm.leads(actor, {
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
    return ok(await this.crm.lead(actor, id));
  }

  @Post('leads/:id/note')
  @ApiOperation({ summary: 'یاداشت آزاد روی تایم‌لاین سرنخ' })
  async note(@AdminActor() a: AdminActorInfo, @Param('id') id: string, @Body() dto: CrmNoteDto) {
    const actor = await this.actor(a);
    return ok(await this.crm.note(actor, id, dto.text));
  }

  @Post('leads/:id/sms-link')
  @ApiOperation({ summary: 'ارسال لینک دعوت با کد رفرال پشتیبان — متن ثبت و مرحله جلو می‌رود' })
  async smsLink(@AdminActor() a: AdminActorInfo, @Param('id') id: string) {
    const actor = await this.actor(a);
    const referral = await this.referralOf(actor);
    return ok(await this.crm.smsLink(actor, id, referral));
  }

  @Post('leads/:id/account')
  @ApiOperation({ summary: 'فعال/غیرفعال کردن اکانت کاربر — پنهان‌سازی آگهی‌ها از نمایش عمومی' })
  async account(@AdminActor() a: AdminActorInfo, @Param('id') id: string, @Body() dto: CrmAccountDto) {
    const actor = await this.actor(a);
    return ok(await this.crm.setAccountActive(actor, id, dto.active));
  }

  @Get('tasks/count')
  @ApiOperation({ summary: 'شمارش کارتابل — برای نشان قرمز منو' })
  async taskCounts(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.crm.taskCounts(actor));
  }

  @Get('tasks')
  @ApiOperation({ summary: 'کارتابل: سررسی/امروز/آینده + تماس‌های امروز + پیشنهاد منتظرها' })
  async tasks(@AdminActor() a: AdminActorInfo, @Query() dto: CrmTasksQueryDto) {
    const actor = await this.actor(a);
    return ok(await this.crm.tasks(actor, { includeSuggestions: dto.includeSuggestions }));
  }

  @Post('tasks/:id/done')
  @HttpCode(200)
  @ApiOperation({ summary: 'انجام تسک — تا این را نزنیم در کارتابل می‌ماند' })
  async taskDone(@AdminActor() a: AdminActorInfo, @Param('id') id: string, @Body() dto: CrmTaskDoneDto) {
    const actor = await this.actor(a);
    return ok(await this.crm.taskDone(actor, id, dto.result));
  }

  @Post('tasks/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'لغو تسک' })
  async taskCancel(@AdminActor() a: AdminActorInfo, @Param('id') id: string) {
    const actor = await this.actor(a);
    return ok(await this.crm.taskCancel(actor, id));
  }

  @Get('notifications')
  @ApiOperation({ summary: 'اطلاع‌رسانی‌های بازیگر + شمار خوانده‌نشده' })
  async notifications(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.crm.notifications(actor));
  }

  @Post('notifications/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'خواندن اطلاع‌رسانی‌ها (تکی یا همه)' })
  async notificationsRead(@AdminActor() a: AdminActorInfo, @Body() dto: CrmNotificationsReadDto) {
    const actor = await this.actor(a);
    return ok(await this.crm.notificationsRead(actor, dto.ids, dto.all));
  }

  @Post('sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'سینک دستی رویدادهای کاربران (ورود/ایمپورت/قیمت) با سرنخ‌ها' })
  async sync(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.crm.sync(actor, true));
  }

  @Get('reports/overview')
  @ApiOperation({ summary: 'گزارش‌ها: قیف، عملکرد پشتیبان‌ها، پیشرفت دسته‌ها، روند ۱۴ روزه' })
  async reports(@AdminActor() a: AdminActorInfo) {
    const actor = await this.actor(a);
    return ok(await this.reporting.overview(actor.supporterId));
  }

  @Get('taxonomy')
  @ApiOperation({ summary: 'درخت دسته‌ها برای انتخاب‌گر گروه/زیرگروه (مدیریت پشتیبان‌ها)' })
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
  @ApiOperation({ summary: 'مجموع دقیق کاربران/آگهی‌های اجتماع زیردرخت‌های انتخابی — بار تماس پشتیبان' })
  async scopeSize(@Body() dto: CrmScopeSizeDto) {
    return ok(await this.taxonomy.scopeSize(dto.categoryIds));
  }

  /* ───────────── مدیریت پشتیبان‌ها — فقط مدیر ارشد ───────────── */

  @Get('supporters')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @ApiOperation({ summary: 'فهرست پشتیبان‌ها + آمار عملکرد + کد رفرال هر کدام' })
  async supportersList() {
    return ok(await this.supporters.list());
  }

  @Get('supporters/scope-sizes')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @ApiOperation({ summary: 'شمار کاربران/آگهی دامنهٔ هر پشتیبان — برنامه‌ریزی بار دعوت (کش ۲ دقیقه)' })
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
  @ApiOperation({ summary: 'ثبت پشتیبان جدید: حساب ورود + کد رفرال + دسته‌های سپرده‌شده' })
  async supportersCreate(@Body() dto: CrmSupporterCreateDto) {
    return ok(await this.supporters.create(dto));
  }

  @Patch('supporters/:id')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @ApiOperation({ summary: 'ویرایش پشتیبان: دسته‌ها/سهمیه/وضعیت/رمز' })
  async supportersUpdate(@Param('id') id: string, @Body() dto: CrmSupporterUpdateDto) {
    return ok(await this.supporters.update(id, dto));
  }

  @Delete('supporters/:id')
  @UseGuards(AdminRolesGuard)
  @SetMetadata('adminRoles', ['SUPER_ADMIN'])
  @HttpCode(200)
  @ApiOperation({ summary: 'غیرفعال‌سازی پشتیبان — سرنخ‌ها به استخر برمی‌گردند' })
  async supportersRemove(@Param('id') id: string) {
    return ok(await this.supporters.remove(id));
  }
}
