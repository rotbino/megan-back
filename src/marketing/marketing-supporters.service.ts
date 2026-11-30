import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { hashPassword } from '../common/password';
import { uniqueUserName } from '../common/user-name';
import { MarketingTaxonomyService } from './marketing-taxonomy.service';

/**
 * مدیریت کارشناسان فروش — فقط مدیر ارشد.
 *
 * هر کارشناس فروش سه ساقه دارد که با هم ساخته/به‌روز می‌شوند:
 *  · AdminUser(role=SUPPORTER) — حساب ورود پنل بازاریابی (username = شماره موبایل)
 *  · User همتا — برای کد رفرال و شمردن زیرمجموعه‌های لینک دعوت
 *  · CrmSupporter — دسته‌های سپرده‌شده + سهمیهٔ تماس
 */

export interface SupporterRow {
  id: string;
  name: string;
  phone: string;
  categoryIds: number[];
  categoryNames: string[];
  dailyTarget: number;
  commissionPercent: number;
  isActive: boolean;
  note: string | null;
  referralCode: string | null;
  referralLink: string | null;
  adminUserId: string | null;
  createdAt: string;
  stats: {
    leads: number;
    active: number;
    openTasks: number;
    callsToday: number;
    callsTotal: number;
    referred: number;
  };
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

@Injectable()
export class MarketingSupportersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taxonomy: MarketingTaxonomyService,
  ) {}

  /** کد رفرال یکتا (رشته‌ای عددی) — User.referralCode */
  private async nextReferralCode(): Promise<string> {
    for (let i = 0; i < 25; i++) {
      const code = String(10_000 + Math.floor(Math.random() * 89_999));
      const dup = await this.prisma.user.findFirst({ where: { referralCode: code }, select: { id: true } });
      if (!dup) return code;
    }
    throw new ConflictException('تولید کد رفرال یکتا ناموفق بود؛ دوباره تلاش کنید');
  }

  private async ensureReferralUser(phone: string, name: string): Promise<{ userId: string; referralCode: string }> {
    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user) {
      const code = await this.nextReferralCode();
      user = await this.prisma.user.create({
        data: { phone, userName: await uniqueUserName(this.prisma), firstName: name, referralCode: code },
      });
    } else if (user.referralCode == null) {
      const code = await this.nextReferralCode();
      user = await this.prisma.user.update({ where: { id: user.id }, data: { referralCode: code } });
    }
    return { userId: user.id, referralCode: user.referralCode! };
  }

  async list(): Promise<SupporterRow[]> {
    const supporters = await this.prisma.crmSupporter.findMany({ orderBy: { createdAt: 'asc' } });
    const todayStart = startOfToday();
    const rows: SupporterRow[] = [];
    for (const s of supporters) {
      const [user, leads, active, openTasks, callsToday, callsTotal, referred] = await Promise.all([
        s.userId ? this.prisma.user.findUnique({ where: { id: s.userId }, select: { referralCode: true } }) : null,
        this.prisma.crmLead.count({ where: { supporterId: s.id } }),
        this.prisma.crmLead.count({ where: { supporterId: s.id, stage: 'ACTIVE' } }),
        this.prisma.crmTask.count({ where: { supporterId: s.id, status: 'OPEN' } }),
        this.prisma.crmLeadNote.count({ where: { kind: 'CALL', authorId: s.id, createdAt: { gte: todayStart } } }),
        this.prisma.crmLeadNote.count({ where: { kind: 'CALL', authorId: s.id } }),
        s.userId ? this.prisma.user.count({ where: { referredById: s.userId } }) : 0,
      ]);
      rows.push({
        id: s.id,
        name: s.name,
        phone: s.phone,
        categoryIds: s.categoryIds,
        categoryNames: await this.categoryNames(s.categoryIds),
        dailyTarget: s.dailyTarget,
        commissionPercent: s.commissionPercent,
        isActive: s.isActive,
        note: s.note,
        referralCode: user?.referralCode ?? null,
        referralLink: user?.referralCode ? `https://imach.ir/?ref=${user.referralCode}` : null,
        adminUserId: s.adminUserId,
        createdAt: s.createdAt.toISOString(),
        stats: { leads, active, openTasks, callsToday, callsTotal, referred },
      });
    }
    return rows;
  }

  private async categoryNames(ids: number[]): Promise<string[]> {
    const tree = await this.taxonomy.tree();
    return ids.map((id) => tree.byId.get(id)?.name ?? `دستهٔ ${id}`);
  }

  async create(dto: { name: string; phone: string; password?: string; categoryIds?: number[]; dailyTarget?: number; commissionPercent?: number; note?: string }): Promise<SupporterRow> {
    const phone = dto.phone?.trim();
    if (!/^09\d{9}$/.test(phone ?? '')) throw new BadRequestException('شمارهٔ موبایل معتبر نیست (۰۹xxxxxxxxx)');

    const dup = await this.prisma.crmSupporter.findUnique({ where: { phone } });
    if (dup) throw new ConflictException('پشتیبانی با این شماره از قبل ثبت شده است');

    // حساب ورود — AdminUser با role=SUPPORTER (username = شماره)
    let admin = await this.prisma.adminUser.findUnique({ where: { username: phone } });
    if (admin && admin.role !== 'SUPPORTER')
      throw new ConflictException('این شماره حساب دیگری با نقش متفاوت دارد؛ ابتدا از بخش ادمین‌ها بررسی کنید');
    if (!admin) {
      if (!dto.password || dto.password.length < 6) throw new BadRequestException('رمز اولیه (حداقل ۶ نویسه) لازم است');
      admin = await this.prisma.adminUser.create({
        data: { username: phone, passwordHash: await hashPassword(dto.password), name: dto.name, role: 'SUPPORTER' },
      });
    }

    const { userId, referralCode } = await this.ensureReferralUser(phone, dto.name);

    const supporter = await this.prisma.crmSupporter.create({
      data: {
        name: dto.name,
        phone,
        adminUserId: admin.id,
        userId,
        categoryIds: dto.categoryIds ?? [],
        dailyTarget: dto.dailyTarget ?? 30,
        commissionPercent: dto.commissionPercent ?? 10,
        note: dto.note ?? null,
      },
    });

    return (await this.list()).find((r) => r.id === supporter.id)!;
  }

  async update(
    id: string,
    dto: { name?: string; phone?: string; password?: string; categoryIds?: number[]; dailyTarget?: number; commissionPercent?: number; isActive?: boolean; note?: string | null },
  ): Promise<SupporterRow> {
    const s = await this.prisma.crmSupporter.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('کارشناس فروش پیدا نشد');

    const data: Prisma.CrmSupporterUpdateInput = {};
    if (dto.name != null) data.name = dto.name;
    if (dto.categoryIds != null) data.categoryIds = dto.categoryIds;
    if (dto.dailyTarget != null) data.dailyTarget = dto.dailyTarget;
    if (dto.commissionPercent != null) data.commissionPercent = Math.max(0, Math.min(90, dto.commissionPercent));
    if (dto.isActive != null) data.isActive = dto.isActive;
    if (dto.note !== undefined) data.note = dto.note ?? null;

    // شمارهٔ جدید → AdminUser همتای جدید + User همتای جدید
    if (dto.phone && dto.phone !== s.phone) {
      if (!/^09\d{9}$/.test(dto.phone)) throw new BadRequestException('شمارهٔ موبایل معتبر نیست');
      const dup = await this.prisma.crmSupporter.findUnique({ where: { phone: dto.phone } });
      if (dup) throw new ConflictException('این شماره برای کارشناس فروش دیگری ثبت است');
      const adminNew = await this.prisma.adminUser.findUnique({ where: { username: dto.phone } });
      if (!adminNew) {
        if (!dto.password || dto.password.length < 6) throw new BadRequestException('برای تغییر شماره، رمز اولیهٔ حساب جدید لازم است');
        const admin = await this.prisma.adminUser.create({
          data: { username: dto.phone, passwordHash: await hashPassword(dto.password), name: dto.name ?? s.name, role: 'SUPPORTER' },
        });
        data.adminUserId = admin.id;
      } else {
        if (adminNew.role !== 'SUPPORTER') throw new ConflictException('شمارهٔ جدید حساب مدیریتی دیگری است');
        data.adminUserId = adminNew.id;
      }
      const { userId } = await this.ensureReferralUser(dto.phone, dto.name ?? s.name);
      data.userId = userId;
      data.phone = dto.phone;
    }
    if (dto.password && dto.phone === undefined) {
      // تغییر رمز حساب همتای فعلی
      if (s.adminUserId) {
        await this.prisma.adminUser.update({ where: { id: s.adminUserId }, data: { passwordHash: await hashPassword(dto.password) } });
      }
    }

    await this.prisma.crmSupporter.update({ where: { id }, data });
    return (await this.list()).find((r) => r.id === id)!;
  }

  async remove(id: string): Promise<{ ok: true }> {
    // حذف نرم — غیرفعال + رها کردن سرنخ‌ها (برگشت به استخر، بدون از دست دادن تاریخچه)
    const s = await this.prisma.crmSupporter.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('کارشناس فروش پیدا نشد');
    await this.prisma.crmSupporter.update({ where: { id }, data: { isActive: false } });
    await this.prisma.crmLead.updateMany({ where: { supporterId: id }, data: { supporterId: null } });
    return { ok: true };
  }
}
