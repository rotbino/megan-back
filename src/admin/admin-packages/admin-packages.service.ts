import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AppError } from '../../common/errors/app-error';
import {
  PackagesService,
  readTiers,
  effectivePurchaseCount,
  type CampaignTier,
} from '../../packages/packages.service';
import { planDefByKey } from '../../packages/plan-defs';
import {
  GetAdminPackageOrdersDto,
  ReviewAdminPackageOrderDto,
  UpdatePlanNumbersDto,
  GetCampaignsDto,
  UpsertCampaignDto,
  DeleteCampaignDto,
  SetCampaignDiscountDto,
  SetCampaignPurchaseCountDto,
} from './dto';
import { paidPlanFeatureRows } from '../../packages/plan-defs';

const OID_RE = /^[0-9a-fA-F]{24}$/;

/**
 * مدیریت بسته‌های اشتراک و کمپین‌های فروش (admin/packages/*):
 *  • بسته‌ها (۲۸-۱۲): ساختار (تعداد/نوع/عنوان/مدت/ویژگی‌ها) در کد قفل شد
 *    (src/packages/plan-defs.ts)؛ ادمین فقط «اعداد» را ویرایش می‌کند — قیمت
 *    پایه، سهمیهٔ نردبان هر ماه و سقف روزانهٔ دسترسی به خریداران. ساخت/حذف
 *    بسته و تایپِ آزادِ امکانات حذف شد (خواستهٔ مالک: «هیچ کنترلی روی تخصیص
 *    امکانات نباشد»).
 *  • کمپین‌ها: زمانی (٪ ثابت تا پایان) و تعدادی (پله‌ای: ۱۰ نفر اول ۷۰٪، …) +
 *    کاربران جدید (۹-۱۱: ٪ تخفیف تا N روز پس از ثبت‌نام و تا M خرید برای هر
 *    کاربر — مهلت شخصی، شمارشگر معکوس) + تغییر دستی درصد جاری + آمار جذب.
 * منطق صف و بازبینی سفارش‌ها از PackagesService مصرف می‌شود — کپی نمی‌شود.
 */
@Injectable()
export class AdminPackagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly packages: PackagesService,
  ) {}

  // ─── سفارش‌های بسته (صف فیش‌ها) ───────────────────────────────────────────

  /** POST /admin/packages/getPackageOrders — صف فیش‌های بسته با فیلتر وضعیت */
  async getPackageOrders(dto: GetAdminPackageOrdersDto) {
    return this.packages.getPackageOrders({
      status: dto.status,
      page: dto.page,
      perPage: dto.perPage,
    });
  }

  /**
   * POST /admin/packages/reviewPackageOrder — تأیید → بسته فعال/تمدید می‌شود؛
   * رد → دلیل. reviewedBy = شناسه ادمین؛ username به‌عنوان phone ساختگی
   * تا شکل AuthUser کامل بماند (همان قرارداد A5).
   */
  async reviewPackageOrder(adminId: string, adminUsername: string, dto: ReviewAdminPackageOrderDto) {
    return this.packages.reviewPackageOrder(
      { id: adminId, phone: adminUsername, role: 'ADMIN' },
      { orderId: dto.orderId, approve: dto.approve, rejectionReason: dto.rejectionReason },
    );
  }

  // ─── بسته‌ها (۲۸-۱۲ — ساختار ثابت؛ فقط اعداد) ──────────────────────────

  /** POST /admin/packages/getPlans — سه بستهٔ ثابت کد + اعدادِ زنده + آمار جذب.
   *  عنوان/مدت/ردیف‌های امکانات خواندنی‌اند و از کد می‌آیند؛ ردیف‌های قدیمیِ
   *  خارج از تعریف (از دورِ تعریف آزاد) نمایش داده نمی‌شوند. */
  async getPlans() {
    const pairs = await this.packages.defPlanRows();
    const rows = await this.prisma.plan.findMany({
      where: { key: { in: pairs.map((p) => p.def.key) } },
      select: { key: true, soldCount: true },
    });
    const soldBykey = new Map(rows.map((r) => [r.key, r.soldCount]));
    const orderCounts = await this.prisma.packageOrder.groupBy({
      by: ['planKey'],
      _count: { _all: true },
    });
    const orderMap = new Map(orderCounts.map((c) => [c.planKey, c._count._all]));

    return {
      items: pairs.map(({ def, row }) => {
        const nums = PackagesService.planNumbers(row);
        return {
          id: row.id,
          key: def.key,
          title: def.title,
          months: def.months,
          pakageType: def.pakageType,
          bestSeller: def.bestSeller,
          /** ردیف‌های کارت قیمت — فقط خواندنی (از کد) */
          features: paidPlanFeatureRows(nums),
          /** اعدادِ قابل ویرایش ادمین */
          amount: row.amount,
          ladderQuota: nums.ladderQuota,
          dailyContactLimit: nums.dailyContactLimit,
          /** آمار جذب */
          soldCount: soldBykey.get(def.key) ?? row.soldCount,
          orderCount: orderMap.get(def.key) ?? 0,
          updatedAt: row.updatedAt,
        };
      }),
    };
  }

  /** POST /admin/packages/updatePlanNumbers — ویرایش فقط اعداد یک بستهٔ ثابت.
   *  کلید باید از تعریفِ کد باشد؛ مقادیر با گیرهٔ دامنه ذخیره می‌شوند. */
  async updatePlanNumbers(dto: UpdatePlanNumbersDto) {
    const plan = await this.prisma.plan.findUnique({ where: { key: dto.key } });
    if (!plan || !planDefByKey(dto.key)) {
      throw AppError.notFound('بستهٔ تعریف‌شده‌ای با این کلید وجود ندارد.');
    }
    const updated = await this.prisma.plan.update({
      where: { id: plan.id },
      data: {
        amount: dto.amount,
        ladderQuota: dto.ladderQuota,
        dailyContactLimit: dto.dailyContactLimit,
      },
    });
    return {
      id: updated.id,
      key: updated.key,
      amount: updated.amount,
      ladderQuota: updated.ladderQuota,
      dailyContactLimit: updated.dailyContactLimit,
    };
  }

  // ─── مدیریت کمپین‌ها (CRUD + درصد جاری) ──────────────────────────────────

  /** POST /admin/packages/getCampaigns — همه کمپین‌ها + وضعیت/آمار جاری.
   *  گزارش پله جاری شامل جاهای باقی‌مانده است تا ادمین دقیقاً همان چیزی را
   *  ببیند که کاربر در صفحه بسته‌ها می‌بیند («فقط N نفر جا داره»). */
  async getCampaigns(dto: GetCampaignsDto) {
    const where = { ...(dto.status ? { isActive: dto.status === 'active' } : {}) };
    const campaigns = await this.prisma.salesCampaign.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
    const now = new Date();
    return {
      items: campaigns.map((c) => {
        const expired = c.endsAt != null && c.endsAt <= now;
        const running = c.isActive && c.startsAt <= now && !expired;
        const tiers = readTiers(c.tiers);
        const effectiveCount = effectivePurchaseCount(c.purchaseCount, c.manualPurchaseCount);
        const type = c.type === 'quantity' ? 'quantity' : c.type === 'new_user' ? 'new_user' : 'time';
        return {
          id: c.id,
          title: c.title,
          description: c.description,
          type,
          discountPercent: c.discountPercent,
          manualDiscountPercent: c.manualDiscountPercent,
          finalPercent: c.finalPercent ?? null,
          manualPurchaseCount: c.manualPurchaseCount ?? null,
          /** نوع کاربران جدید — پنجره پس از ثبت‌نام و سقف خرید (خواسته مالک ۹-۱۱) */
          newUserDays: type === 'new_user' ? (c.newUserDays ?? 7) : null,
          newUserMaxPurchases: type === 'new_user' ? (c.newUserMaxPurchases ?? 1) : null,
          startsAt: c.startsAt,
          endsAt: c.endsAt,
          isActive: c.isActive,
          expired,
          running,
          /** درصد جاری مؤثر (روی صفحه بسته‌ها همین اعمال می‌شود) — در
           *  کاربران جدید: درصد تبلیغ‌شده برای بینندهٔ واجد شرایط */
          currentPercent: running
            ? this.packages.currentPercent(c, c.purchaseCount)
            : 0,
          /** شمار واقعی خریدهای ثبت‌شده */
          purchaseCount: c.purchaseCount,
          /** شمار مؤثر = بیشینهٔ واقعی/دستی — عدد نمایشی صفحه بسته‌ها */
          effectiveCount,
          /** گزارش پله جاری (تعدادی) — عین چیزی که کاربر می‌بیند */
          currentTier: PackagesService.tierReport(tiers, c.finalPercent ?? null, effectiveCount),
          tiers,
          createdAt: c.createdAt,
        };
      }),
    };
  }

  /** POST /admin/packages/upsertCampaign — ساخت/ویرایش کمپین (id خالی = ساخت) */
  async upsertCampaign(dto: UpsertCampaignDto) {
    const title = dto.title.trim();
    if (title.length < 3) {
      throw AppError.badRequest('عنوان کمپین حداقل ۳ نویسه است.', 'CAMPAIGN_TITLE_INVALID');
    }
    const type = dto.type === 'quantity' ? 'quantity' : dto.type === 'new_user' ? 'new_user' : 'time';
    const percent = Math.max(0, Math.min(100, Math.round(dto.discountPercent)));
    if ((type === 'time' || type === 'new_user') && percent <= 0) {
      throw AppError.badRequest('درصد تخفیف کمپین باید بزرگ‌تر از صفر باشد.', 'CAMPAIGN_PERCENT_INVALID');
    }

    // پیکربندی کمپین کاربران جدید — پنجره پس از ثبت‌نام + سقف خرید (خواسته مالک ۹-۱۱)
    let newUserDays: number | null = null;
    let newUserMaxPurchases: number | null = null;
    if (type === 'new_user') {
      newUserDays = Math.min(365, Math.max(1, Math.round(dto.newUserDays ?? 7)));
      newUserMaxPurchases = Math.min(100, Math.max(1, Math.round(dto.newUserMaxPurchases ?? 3)));
    }

    // اعتبارسنجی پله‌ها (فقط تعدادی) — از مجاور و صعودی
    let tiers: CampaignTier[] = [];
    if (type === 'quantity') {
      tiers = readTiers(dto.tiers ?? []);
      if (tiers.length === 0) {
        throw AppError.badRequest(
          'کمپین تعدادی حداقل یک پله لازم دارد (مثلاً «۱۰ نفر اول ۷۰٪»).',
          'CAMPAIGN_TIERS_INVALID',
        );
      }
      let prevTo = 0;
      for (const t of tiers) {
        if (t.from !== prevTo + 1) {
          throw AppError.badRequest(
            'پله‌ها باید پیوسته باشند — هر پله از «تعداد قبلی + ۱» شروع شود.',
            'CAMPAIGN_TIERS_INVALID',
          );
        }
        prevTo = t.to ?? Number.MAX_SAFE_INTEGER;
      }
    }

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date();
    if (Number.isNaN(startsAt.getTime())) {
      throw AppError.badRequest('تاریخ شروع نامعتبر است.', 'CAMPAIGN_DATE_INVALID');
    }
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (endsAt && Number.isNaN(endsAt.getTime())) {
      throw AppError.badRequest('تاریخ پایان نامعتبر است.', 'CAMPAIGN_DATE_INVALID');
    }
    if (endsAt && endsAt <= startsAt) {
      throw AppError.badRequest('تاریخ پایان باید بعد از شروع باشد.', 'CAMPAIGN_DATE_INVALID');
    }
    const manual =
      dto.manualDiscountPercent == null
        ? null
        : Math.max(0, Math.min(100, Math.round(dto.manualDiscountPercent)));
    const finalPercent =
      dto.finalPercent == null || dto.finalPercent <= 0
        ? null
        : Math.max(0, Math.min(100, Math.round(dto.finalPercent)));
    const manualPurchaseCount =
      dto.manualPurchaseCount == null || dto.manualPurchaseCount < 0
        ? null
        : Math.round(dto.manualPurchaseCount);

    const data = {
      title,
      description: dto.description?.trim() || null,
      type,
      discountPercent: percent,
      manualDiscountPercent: manual,
      finalPercent,
      manualPurchaseCount,
      newUserDays,
      newUserMaxPurchases,
      startsAt,
      endsAt,
      isActive: dto.isActive,
      tiers: (type === 'quantity' ? tiers : null) as unknown as Prisma.InputJsonValue,
    };

    if (dto.id) {
      if (!OID_RE.test(dto.id)) throw AppError.notFound('کمپین یافت نشد.');
      const existing = await this.prisma.salesCampaign.findUnique({ where: { id: dto.id } });
      if (!existing) throw AppError.notFound('کمپین یافت نشد.');
      const c = await this.prisma.salesCampaign.update({ where: { id: dto.id }, data });
      return { id: c.id, created: false };
    }
    const c = await this.prisma.salesCampaign.create({ data });
    return { id: c.id, created: true };
  }

  /** POST /admin/packages/deleteCampaign — حذف کمپین (سفارش‌ها snapshot دارند) */
  async deleteCampaign(dto: DeleteCampaignDto) {
    if (!OID_RE.test(dto.id)) throw AppError.notFound('کمپین یافت نشد.');
    const c = await this.prisma.salesCampaign.findUnique({ where: { id: dto.id } });
    if (!c) throw AppError.notFound('کمپین یافت نشد.');
    await this.prisma.salesCampaign.delete({ where: { id: dto.id } });
    return { id: dto.id };
  }

  /**
   * POST /admin/packages/setCampaignDiscount — تغییر سریع درصد جاری (خواسته
   * مالک: «روی چند هست رو خودم توی تنظیمات کمپین جاری تغییر بدم»).
   * manual=null یعنی برگشت به محاسبه خودکار پله‌ای.
   */
  async setCampaignDiscount(dto: SetCampaignDiscountDto) {
    if (!OID_RE.test(dto.id)) throw AppError.notFound('کمپین یافت نشد.');
    const c = await this.prisma.salesCampaign.findUnique({ where: { id: dto.id } });
    if (!c) throw AppError.notFound('کمپین یافت نشد.');
    const updated = await this.prisma.salesCampaign.update({
      where: { id: dto.id },
      data: { manualDiscountPercent: dto.manualDiscountPercent },
    });
    return {
      id: updated.id,
      manualDiscountPercent: updated.manualDiscountPercent,
      currentPercent: this.packages.currentPercent(updated, updated.purchaseCount),
    };
  }

  /**
   * POST /admin/packages/setCampaignPurchaseCount — تغییر سریع شمار دستی/نمایشی
   * خریداران (خواسته مالک ۳۱-۱۰: «بتونم الکی بگم ۱۹ نفر خریدن تا بنویسه
   * تخفیف ۵۰٪ فقط برای ۲ نفر دیگر»). manual=null یعنی فقط شمار واقعی ملاک باشد.
   */
  async setCampaignPurchaseCount(dto: SetCampaignPurchaseCountDto) {
    if (!OID_RE.test(dto.id)) throw AppError.notFound('کمپین یافت نشد.');
    const c = await this.prisma.salesCampaign.findUnique({ where: { id: dto.id } });
    if (!c) throw AppError.notFound('کمپین یافت نشد.');
    const manual =
      dto.manualPurchaseCount == null || dto.manualPurchaseCount < 0
        ? null
        : Math.round(dto.manualPurchaseCount);
    const updated = await this.prisma.salesCampaign.update({
      where: { id: dto.id },
      data: { manualPurchaseCount: manual },
    });
    const effective = effectivePurchaseCount(updated.purchaseCount, updated.manualPurchaseCount);
    const tiers = readTiers(updated.tiers);
    return {
      id: updated.id,
      manualPurchaseCount: updated.manualPurchaseCount,
      purchaseCount: updated.purchaseCount,
      effectiveCount: effective,
      currentPercent: this.packages.currentPercent(updated, updated.purchaseCount),
      currentTier: PackagesService.tierReport(tiers, updated.finalPercent ?? null, effective),
    };
  }
}
