import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import type { ActorCtx } from './marketing.service';
import { catalogPublicIdOf, siteLink } from './marketing-links';

/**
 * کیف پول و زیرمجموعه‌های کارشناس فروش (خواستهٔ مالک ۱-۱۲):
 *
 *  · زیرمجموعه‌ها — کاربرانی که با لینک دعوتِ کارشناس ثبت‌نام کرده‌اند
 *    (User.referredById = userId کارشناس). با درآمد از خرید بسته‌هایشان.
 *  · کیف پول — موجودی = جمع درآمدها − برداشت‌های تأییدشده. واریز/برداشت
 *    فعلاً کارت‌به‌کارت دستی است: کارشناس درخواست برداشت می‌زند → ما
 *    کارت‌به‌کارت می‌کنیم و فیش را برایش می‌فرستیم → مدیر تأیید می‌کند →
 *    مبلغ از موجودی کم می‌شود.
 */

export interface TeamMemberRow {
  id: string;
  phone: string;
  name: string;
  provinceName: string | null;
  cityName: string | null;
  createdAt: string;
  /** عنوان بستهٔ فعال زیرمجموعه (اگر دارد) */
  packageTitle: string | null;
  /** مجموع خریدهای تأییدشدهٔ او (تومان) */
  purchasesTotal: number;
  /** درآمد کارشناس از او (تومان) */
  earnedFrom: number;
  /** آیدی عمومی کاتالوگ (آیدی سفارشی یا userName) — لینک کاتالوگ با کد دعوت برای پیامک */
  catalogPublicId: string | null;
  /** تایید موبایل — با لینک دعوت کارشناس وارد شده است (خواستهٔ مالک ۱-۱۲) */
  mobileVerified: boolean;
  /** «عدم نمایش محصولات» — کاربر موقتاً محصولاتش را از جستجو/دسته کنار کرده */
  productsHidden: boolean;
}

export interface WalletHistoryRow {
  id: string;
  kind: 'EARNING' | 'WITHDRAWAL';
  title: string;
  amount: number;
  incoming: boolean;
  status?: 'pending' | 'approved' | 'rejected';
  at: string;
}

@Injectable()
export class MarketingWalletService {
  constructor(private readonly prisma: PrismaService) {}

  /** رکورد کارشناس بازیگر — باید supporterId داشته باشد */
  private async supporterOf(actor: ActorCtx) {
    if (!actor.supporterId) {
      throw new ForbiddenException({
        code: 'MARKETING_WALLET_NO_EXPERT',
        message: 'کیف پول و زیرمجموعه‌ها برای کارشناسان فروش است — مدیر باید به‌جای یک کارشناس بازی کند.',
      });
    }
    return this.prisma.crmSupporter.findUniqueOrThrow({
      where: { id: actor.supporterId },
      select: { id: true, userId: true, name: true, commissionPercent: true },
    });
  }

  /* ─────────────────────────── زیرمجموعه من ─────────────────────────── */

  async myTeam(actor: ActorCtx): Promise<{ rows: TeamMemberRow[]; commissionPercent: number; referral: { code: string | null; link: string } }> {
    const s = await this.supporterOf(actor);
    if (!s.userId) return { rows: [], commissionPercent: s.commissionPercent, referral: { code: null, link: 'https://imach.ir/' } };

    // لینک دعوت = صفحهٔ اصلی سایت با کد رفرال (خواستهٔ مالک ۱-۱۲ عصر)
    const me = await this.prisma.user.findUnique({ where: { id: s.userId }, select: { referralCode: true } });
    const referral = {
      code: me?.referralCode ?? null,
      link: me?.referralCode ? siteLink(me.referralCode) : 'https://imach.ir/',
    };

    // زیرمجموعه‌ها + آمار بسته/خریدشان (گروهی — بدون N+1)
    const members = await this.prisma.user.findMany({
      where: { referredById: s.userId },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, phone: true, firstName: true, lastName: true, userName: true, provinceId: true, cityId: true, createdAt: true, activePakageType: true, packageExpiresAt: true, mobileVerified: true, productsHidden: true },
    });
    if (members.length === 0) return { rows: [], commissionPercent: s.commissionPercent, referral };

    const ids = members.map((m) => m.id);

    // خریدهای تأییدشدهٔ بسته (مجموع هر نفر)
    const [orders, earnings, locations, catalogs] = await Promise.all([
      this.prisma.packageOrder.findMany({
        where: { userId: { in: ids }, status: 'approved' },
        select: { userId: true, amount: true },
      }),
      this.prisma.crmEarning.findMany({
        where: { supporterId: s.id },
        select: { userId: true, amount: true },
      }),
      this.prisma.location.findMany({
        where: { buskolId: { in: [...new Set([...members.map((m) => m.provinceId), ...members.map((m) => m.cityId)].filter((x): x is number => x != null))] } },
        select: { buskolId: true, type: true, name: true },
      }),
      this.prisma.userCatalog.findMany({
        where: { userId: { in: ids } },
        select: { userId: true, catalogId: true },
      }),
    ]);

    const purchaseByUser = new Map<string, number>();
    for (const o of orders) purchaseByUser.set(o.userId, (purchaseByUser.get(o.userId) ?? 0) + (o.amount ?? 0));
    const earnedByUser = new Map<string, number>();
    for (const e of earnings) earnedByUser.set(e.userId, (earnedByUser.get(e.userId) ?? 0) + e.amount);
    const locName = new Map<number, string>();
    for (const l of locations) locName.set(l.buskolId, l.name);
    const catIdByUser = new Map<string, string>();
    for (const c of catalogs) if (c.catalogId) catIdByUser.set(c.userId, c.catalogId);

    // عنوان بستهٔ فعال
    const pakageTitle = (u: { activePakageType: number; packageExpiresAt: Date | null }): string | null =>
      u.activePakageType > 0 && u.packageExpiresAt && u.packageExpiresAt > new Date()
        ? u.activePakageType === 3
          ? 'بسته یک‌ساله'
          : u.activePakageType === 2
            ? 'بسته شش‌ماهه'
            : 'بسته دو ماهه'
        : null;

    const rows: TeamMemberRow[] = members.map((m) => ({
      id: m.id,
      phone: m.phone,
      name: `${m.firstName ?? ''} ${m.lastName ?? ''}`.trim() || m.phone,
      provinceName: m.provinceId ? locName.get(m.provinceId) ?? null : null,
      cityName: m.cityId ? locName.get(m.cityId) ?? null : null,
      createdAt: m.createdAt.toISOString(),
      packageTitle: pakageTitle(m),
      purchasesTotal: purchaseByUser.get(m.id) ?? 0,
      earnedFrom: earnedByUser.get(m.id) ?? 0,
      catalogPublicId: catalogPublicIdOf(catIdByUser.get(m.id) ?? null, m.userName) || null,
      mobileVerified: m.mobileVerified === true,
      productsHidden: m.productsHidden === true,
    }));

    return { rows, commissionPercent: s.commissionPercent, referral };
  }

  /* ─────────────────────────── کیف پول من ─────────────────────────── */

  async myWallet(actor: ActorCtx): Promise<{
    balance: number;
    available: number;
    pendingWithdrawals: number;
    commissionPercent: number;
    earnedTotal: number;
    history: WalletHistoryRow[];
  }> {
    const s = await this.supporterOf(actor);

    const [earnings, withdrawals] = await Promise.all([
      this.prisma.crmEarning.findMany({
        where: { supporterId: s.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.crmWithdrawal.findMany({
        where: { supporterId: s.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    const earnedTotal = await this.prisma.crmEarning.aggregate({
      where: { supporterId: s.id },
      _sum: { amount: true },
    });
    const approvedWithdrawn = await this.prisma.crmWithdrawal.aggregate({
      where: { supporterId: s.id, status: 'approved' },
      _sum: { amount: true },
    });
    const pendingWithdrawals = await this.prisma.crmWithdrawal.aggregate({
      where: { supporterId: s.id, status: 'pending' },
      _sum: { amount: true },
    });

    const balance = (earnedTotal._sum.amount ?? 0) - (approvedWithdrawn._sum.amount ?? 0);
    const pending = pendingWithdrawals._sum.amount ?? 0;

    // نام زیرمجموعه‌ها برای عنوان درآمدها
    const userIds = [...new Set(earnings.map((e) => e.userId))];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true, phone: true },
        })
      : [];
    const nameById = new Map(users.map((u) => [u.id, `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.phone]));

    const history: WalletHistoryRow[] = [
      ...earnings.map((e) => ({
        id: `earn:${e.id}`,
        kind: 'EARNING' as const,
        title: `${nameById.get(e.userId) ?? 'زیرمجموعه'} — ${e.sourceTitle}`,
        amount: e.amount,
        incoming: true,
        at: e.createdAt.toISOString(),
      })),
      ...withdrawals.map((w) => ({
        id: `wd:${w.id}`,
        kind: 'WITHDRAWAL' as const,
        title: w.note ? `برداشت — ${w.note}` : 'برداشت از کیف پول',
        amount: w.amount,
        incoming: false,
        status: w.status as 'pending' | 'approved' | 'rejected',
        at: w.createdAt.toISOString(),
      })),
    ].sort((a, b) => b.at.localeCompare(a.at));

    return {
      balance,
      available: Math.max(0, balance - pending),
      pendingWithdrawals: pending,
      commissionPercent: s.commissionPercent,
      earnedTotal: earnedTotal._sum.amount ?? 0,
      history: history.slice(0, 60),
    };
  }

  /** درخواست برداشت — فقط وقتی موجودِ در دسترس کافی باشد */
  async withdraw(actor: ActorCtx, amount: number): Promise<{ id: string; amount: number; status: 'pending' }> {
    const s = await this.supporterOf(actor);
    const amt = Math.round(Number(amount));
    if (!Number.isFinite(amt) || amt < 100_000) {
      throw new ForbiddenException({
        code: 'MARKETING_WITHDRAW_MIN',
        message: 'حداقل مبلغ برداشت ۱۰۰٫۰۰۰ تومان است.',
      });
    }

    const [earned, withdrawn, pending] = await Promise.all([
      this.prisma.crmEarning.aggregate({ where: { supporterId: s.id }, _sum: { amount: true } }),
      this.prisma.crmWithdrawal.aggregate({ where: { supporterId: s.id, status: 'approved' }, _sum: { amount: true } }),
      this.prisma.crmWithdrawal.aggregate({ where: { supporterId: s.id, status: 'pending' }, _sum: { amount: true } }),
    ]);
    const balance = (earned._sum.amount ?? 0) - (withdrawn._sum.amount ?? 0);
    const available = balance - (pending._sum.amount ?? 0);
    if (available < amt) {
      throw new ForbiddenException({
        code: 'MARKETING_WITHDRAW_INSUFFICIENT',
        message: `موجودی در دسترس ${(available).toLocaleString('fa-IR')} تومان است — همین‌قدر (یا کمتر) می‌توانید برداشت کنید.`,
      });
    }

    const row = await this.prisma.crmWithdrawal.create({
      data: { supporterId: s.id, amount: amt },
    });
    return { id: row.id, amount: row.amount, status: 'pending' as const };
  }

  /* ─────────────── مدیر: صف برداشت‌ها + تأیید/رد ─────────────── */

  async withdrawals(actor: ActorCtx, status?: string): Promise<{
    rows: {
      id: string;
      amount: number;
      status: string;
      note: string | null;
      createdAt: string;
      reviewedAt: string | null;
      expert: { id: string; name: string; phone: string };
      balance: number;
    }[];
  }> {
    if (!actor.manager) {
      throw new ForbiddenException({
        code: 'MARKETING_WITHDRAW_MANAGER_ONLY',
        message: 'صف برداشت‌ها فقط برای مدیر است.',
      });
    }

    const rows = await this.prisma.crmWithdrawal.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    if (rows.length === 0) return { rows: [] };

    const supporterIds = [...new Set(rows.map((r) => r.supporterId))];
    const supporters = await this.prisma.crmSupporter.findMany({
      where: { id: { in: supporterIds } },
      select: { id: true, name: true, phone: true },
    });
    const supById = new Map(supporters.map((x) => [x.id, x]));

    // موجودی هر کارشناس برای تصمیم مدیر (گروهی)
    const earnings = await this.prisma.crmEarning.groupBy({
      by: ['supporterId'],
      _sum: { amount: true },
    });
    const withdrawnApproved = await this.prisma.crmWithdrawal.groupBy({
      by: ['supporterId'],
      where: { status: 'approved' },
      _sum: { amount: true },
    });
    const bal = new Map<string, number>();
    for (const e of earnings) bal.set(e.supporterId, e._sum.amount ?? 0);
    for (const w of withdrawnApproved) bal.set(w.supporterId, (bal.get(w.supporterId) ?? 0) - (w._sum.amount ?? 0));

    return {
      rows: rows.map((r) => {
        const s = supById.get(r.supporterId);
        return {
          id: r.id,
          amount: r.amount,
          status: r.status,
          note: r.note,
          createdAt: r.createdAt.toISOString(),
          reviewedAt: r.reviewedAt?.toISOString() ?? null,
          expert: { id: r.supporterId, name: s?.name ?? '—', phone: s?.phone ?? '' },
          balance: bal.get(r.supporterId) ?? 0,
        };
      }),
    };
  }

  /** تأیید → مبلغ از موجودی کم می‌شود (موجودی از جمع‌ها محاسبه می‌شود)؛ رد → دلیل */
  async reviewWithdrawal(
    actor: ActorCtx & { adminId: string },
    id: string,
    approve: boolean,
    note?: string,
  ): Promise<{ id: string; status: string }> {
    if (!actor.manager) {
      throw new ForbiddenException({
        code: 'MARKETING_WITHDRAW_MANAGER_ONLY',
        message: 'بررسی برداشت فقط برای مدیر است.',
      });
    }
    const OID = /^[0-9a-fA-F]{24}$/;
    if (!OID.test(id)) throw new NotFoundException('درخواست برداشت یافت نشد.');
    const row = await this.prisma.crmWithdrawal.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('درخواست برداشت یافت نشد.');
    if (row.status !== 'pending') {
      throw new ForbiddenException({
        code: 'MARKETING_WITHDRAW_REVIEWED',
        message: 'این درخواست قبلاً بررسی شده است.',
      });
    }
    if (!approve && !note?.trim()) {
      throw new ForbiddenException({
        code: 'MARKETING_WITHDRAW_REASON',
        message: 'دلیل رد را بنویسید (برای کارشناس نمایش داده می‌شود).',
      });
    }

    const updated = await this.prisma.crmWithdrawal.update({
      where: { id: row.id },
      data: {
        status: approve ? 'approved' : 'rejected',
        note: note?.trim() ?? null,
        reviewedAt: new Date(),
        reviewedBy: actor.adminId,
      },
    });

    // خبر به کارشناس
    await this.prisma.crmNotification.create({
      data: {
        supporterId: row.supporterId,
        type: 'WITHDRAWAL',
        title: approve ? 'برداشت تأیید شد' : 'برداشت رد شد',
        body: approve
          ? `برداشت ${row.amount.toLocaleString('fa-IR')} تومان تأیید شد و از موجودی شما کم شد؛ فیش واریزی برایتان پیامک/ارسال می‌شود.`
          : `برداشت ${row.amount.toLocaleString('fa-IR')} تومان رد شد${note?.trim() ? ` — ${note.trim()}` : ''}.`,
      },
    }).catch(() => undefined);

    return { id: updated.id, status: updated.status };
  }
}
