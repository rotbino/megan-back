import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { MarketingTaxonomyService } from './marketing-taxonomy.service';
import { STAGE_LABEL, STAGE_RANK } from './marketing-tokens';

/**
 * گزارش‌های پنل بازاریابی — قیف کلی، عملکرد کارشناسان فروش، پیشرفت دسته‌ها و روند
 * روزانهٔ کار تیم. یک پاسخ یکجا با کش ۶۰ ثانیه‌ای (الگوی reports ایمپورتر).
 *
 * دامنه: مدیر کل را می‌بیند؛ کارشناس فروش فقط آمار سرنخ‌های خودش
 * (خواستهٔ مالک: «هم کارشناس فروش و هم مدیر گزارش‌های رصدِ فعال شدن داشته باشند»).
 */

const TTL_MS = 60_000;
const DAY_MS = 86_400_000;

export interface CrmReport {
  generatedAt: string;
  scoped: boolean;
  funnel: { stage: string; label: string; count: number }[];
  totals: {
    leads: number;
    loggedIn: number;
    imported: number;
    active: number;
    optedOut: number;
    conversion: number;
    sms: number;
    calls: number;
    notes: number;
    tasksDone: number;
    tasksOverdue: number;
  };
  perSupporter: {
    id: string;
    name: string;
    phone: string;
    leads: number;
    loggedIn: number;
    imported: number;
    active: number;
    optedOut: number;
    callsToday: number;
    callsTotal: number;
    openTasks: number;
    referred: number;
  }[];
  perCategory: { categoryId: number; label: string; leads: number; loggedIn: number; imported: number; active: number }[];
  daily: { day: string; started: number; calls: number; loggedIn: number; active: number }[];
}

@Injectable()
export class MarketingReportsService {
  private cache = new Map<string, { at: number; data: CrmReport }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly taxonomy: MarketingTaxonomyService,
  ) {}

  async overview(supporterId: string | null): Promise<CrmReport> {
    const key = supporterId ?? 'all';
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.data;

    const leadWhere: Prisma.CrmLeadWhereInput = supporterId ? { supporterId } : {};
    const noteWhere: Prisma.CrmLeadNoteWhereInput = supporterId
      ? { leadId: { in: (await this.prisma.crmLead.findMany({ where: leadWhere, select: { id: true } })).map((l) => l.id) } }
      : {};

    const stages = await this.prisma.crmLead.groupBy({ by: ['stage'], where: leadWhere, _count: { _all: true } });
    const stageCount: Record<string, number> = {};
    for (const s of stages) stageCount[s.stage] = s._count._all;

    const leadsTotal = Object.values(stageCount).reduce((a, b) => a + b, 0);
    const ge = (stage: string): number =>
      Object.entries(stageCount)
        .filter(([k]) => (STAGE_RANK[k] ?? 0) >= (STAGE_RANK[stage] ?? 0) && k !== 'OPTED_OUT')
        .reduce((a, [, v]) => a + v, 0);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [sms, calls, notes, tasksDone, tasksOverdue, supporters, catGroup, dailyStart, dailyCalls, dailyEvents] = await Promise.all([
      this.prisma.crmLeadNote.count({ where: { ...noteWhere, kind: 'SMS' } }),
      this.prisma.crmLeadNote.count({ where: { ...noteWhere, kind: 'CALL' } }),
      this.prisma.crmLeadNote.count({ where: noteWhere }),
      this.prisma.crmTask.count({ where: { status: 'DONE', ...(supporterId ? { supporterId } : {}) } }),
      this.prisma.crmTask.count({ where: { status: 'OPEN', dueAt: { lt: todayStart }, ...(supporterId ? { supporterId } : {}) } }),
      this.prisma.crmSupporter.findMany({ where: supporterId ? { id: supporterId } : { isActive: true } }),
      this.prisma.crmLead.groupBy({ by: ['categoryId'], where: leadWhere, _count: { _all: true } }),
      this.prisma.crmLead.findMany({ where: { ...leadWhere, createdAt: { gte: new Date(Date.now() - 13 * DAY_MS) } }, select: { createdAt: true } }),
      this.prisma.crmLeadNote.findMany({ where: { ...noteWhere, kind: 'CALL', createdAt: { gte: new Date(Date.now() - 13 * DAY_MS) } }, select: { createdAt: true } }),
      this.prisma.crmLeadNote.findMany({ where: { ...noteWhere, kind: 'EVENT', createdAt: { gte: new Date(Date.now() - 13 * DAY_MS) } }, select: { createdAt: true, meta: true } }),
    ]);

    // ── روزهای ۱۴ روز اخیر ──
    const days: { day: string; started: number; calls: number; loggedIn: number; active: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d0 = new Date(todayStart.getTime() - i * DAY_MS);
      const d1 = new Date(d0.getTime() + DAY_MS);
      days.push({
        day: `${d0.getMonth() + 1}/${d0.getDate()}`,
        started: dailyStart.filter((l) => l.createdAt >= d0 && l.createdAt < d1).length,
        calls: dailyCalls.filter((n) => n.createdAt >= d0 && n.createdAt < d1).length,
        loggedIn: 0,
        active: 0,
      });
    }
    for (const ev of dailyEvents) {
      const m = (ev.meta ?? {}) as { stage?: string };
      const idx = days.findIndex((_, i) => {
        const d0 = new Date(todayStart.getTime() - (13 - i) * DAY_MS);
        const d1 = new Date(d0.getTime() + DAY_MS);
        return ev.createdAt >= d0 && ev.createdAt < d1;
      });
      if (idx >= 0) {
        if (m.stage === 'LOGGED_IN') days[idx].loggedIn++;
        if (m.stage === 'ACTIVE') days[idx].active++;
      }
    }

    // ── عملکرد کارشناسان فروش ──
    const perSupporter: CrmReport['perSupporter'] = [];
    for (const s of supporters) {
      const stages = await this.prisma.crmLead.groupBy({ by: ['stage'], where: { supporterId: s.id }, _count: { _all: true } });
      const sc: Record<string, number> = {};
      for (const x of stages) sc[x.stage] = x._count._all;
      const [callsToday, callsTotal, openTasks, referred] = await Promise.all([
        this.prisma.crmLeadNote.count({ where: { kind: 'CALL', authorId: s.id, createdAt: { gte: todayStart } } }),
        this.prisma.crmLeadNote.count({ where: { kind: 'CALL', authorId: s.id } }),
        this.prisma.crmTask.count({ where: { supporterId: s.id, status: 'OPEN' } }),
        s.userId ? this.prisma.user.count({ where: { referredById: s.userId } }) : 0,
      ]);
      perSupporter.push({
        id: s.id,
        name: s.name,
        phone: s.phone,
        leads: Object.values(sc).reduce((a, b) => a + b, 0),
        loggedIn: Object.entries(sc).filter(([k]) => (STAGE_RANK[k] ?? 0) >= STAGE_RANK.LOGGED_IN).reduce((a, [, v]) => a + v, 0),
        imported: Object.entries(sc).filter(([k]) => (STAGE_RANK[k] ?? 0) >= STAGE_RANK.IMPORTED).reduce((a, [, v]) => a + v, 0),
        active: sc['ACTIVE'] ?? 0,
        optedOut: sc['OPTED_OUT'] ?? 0,
        callsToday,
        callsTotal,
        openTasks,
        referred,
      });
    }

    // ── پیشرفت دسته‌ها ──
    const tree = await this.taxonomy.tree();
    const perCategory: CrmReport['perCategory'] = [];
    for (const g of catGroup) {
      const catId = g.categoryId;
      if (catId == null) continue;
      const stages = await this.prisma.crmLead.groupBy({ by: ['stage'], where: { categoryId: catId, ...leadWhere }, _count: { _all: true } });
      const sc: Record<string, number> = {};
      for (const x of stages) sc[x.stage] = x._count._all;
      perCategory.push({
        categoryId: catId,
        label: tree.byId.get(catId)?.name ?? `دستهٔ ${catId}`,
        leads: g._count._all,
        loggedIn: Object.entries(sc).filter(([k]) => (STAGE_RANK[k] ?? 0) >= STAGE_RANK.LOGGED_IN).reduce((a, [, v]) => a + v, 0),
        imported: Object.entries(sc).filter(([k]) => (STAGE_RANK[k] ?? 0) >= STAGE_RANK.IMPORTED).reduce((a, [, v]) => a + v, 0),
        active: sc['ACTIVE'] ?? 0,
      });
    }
    perCategory.sort((a, b) => b.leads - a.leads);

    const data: CrmReport = {
      generatedAt: new Date().toISOString(),
      scoped: !!supporterId,
      funnel: ['NEW', 'NO_ANSWER', 'CALLED', 'AGREED', 'LINK_SENT', 'LOGGED_IN', 'IMPORTED', 'ACTIVE', 'OPTED_OUT'].map((stage) => ({
        stage,
        label: STAGE_LABEL[stage] ?? stage,
        count: stageCount[stage] ?? 0,
      })),
      totals: {
        leads: leadsTotal,
        loggedIn: ge('LOGGED_IN'),
        imported: ge('IMPORTED'),
        active: ge('ACTIVE'),
        optedOut: stageCount['OPTED_OUT'] ?? 0,
        conversion: leadsTotal ? Math.round(((stageCount['ACTIVE'] ?? 0) / leadsTotal) * 1000) / 10 : 0,
        sms,
        calls,
        notes,
        tasksDone,
        tasksOverdue,
      },
      perSupporter,
      perCategory,
      daily: days,
    };
    this.cache.set(key, { at: Date.now(), data });
    return data;
  }
}
