import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { CrmTaxonomyService } from './crm-taxonomy.service';
import {
  CALL_OUTCOME_LABEL,
  DAY_MS,
  STAGE_LABEL,
  STAGE_RANK,
  SYNC_THROTTLE_MS,
  TASK_TYPE_LABEL,
} from './crm-tokens';

/**
 * سرویس اصلی CRM دعوت — استخر سرنخ‌ها (پول)، سرنخ‌ها/تایم‌لاین/اقدامات،
 * کارتابل تسک‌ها، اطلاع‌رسانی‌ها و موتور سینک خودکار.
 *
 * بازیگر (Actor): مدیر (بدون پشتیبان = دید کل) یا پشتیبان (دیدِ دسته‌های
 * سپرده‌شده). کنترلر بازیگر را حل کرده و به‌صورت ActorCtx پاس می‌دهد؛
 * مدیر می‌تواند با هدر x-crm-supporter به‌جای یک پشتیبان خاص بازی کند.
 */
export interface ActorCtx {
  /** مدیر ارشد — دید کل و همه‌ی اختیارات */
  manager: boolean;
  /** پشتیبان بازیگر (مدیر بدون این است؛ یا با هدر به یک پشتیبان خاص محدود شده) */
  supporterId: string | null;
  supporterName: string;
  /** دسته‌های سپرده‌شدهٔ بازیگر فعلی — خالی یعنی بدون محدودیت (مدیر) */
  categoryIds: number[];
  /** سهمیهٔ تماس روزانهٔ بازیگر */
  dailyTarget: number;
}

/* ─────────────────────────── ردیف‌های پاسخ ─────────────────────────── */

export interface PoolRow {
  id: string;
  phone: string;
  name: string;
  userName: string;
  bUserName: string | null;
  avatarUrl: string | null;
  provinceId: number | null;
  cityId: number | null;
  provinceName: string | null;
  cityName: string | null;
  adsCount: number;
  /** آخرین آپدیت قیمتِ باسکولی (پر تازگی‌ترین مهر روی آگهی‌هایش) */
  lastPriceUpdateAt: string | null;
  lastLoginAt: string | null;
  isPremium: boolean;
  categoryId: number | null;
  score: number;
}

export interface LeadRow {
  id: string;
  userId: string;
  phone: string;
  name: string;
  avatarUrl: string | null;
  stage: string;
  stageLabel: string;
  supporterId: string | null;
  supporterName: string | null;
  adsCount: number;
  score: number;
  lastLoginAt: string | null;
  lastPriceUpdateAt: string | null;
  lastEventAt: string | null;
  provinceId: number | null;
  cityId: number | null;
  provinceName: string | null;
  cityName: string | null;
  categoryId: number | null;
  nextTask: { id: string; type: string; title: string; dueAt: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteRow {
  id: string;
  authorType: string;
  authorName: string | null;
  kind: string;
  text: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface TaskRow {
  id: string;
  leadId: string;
  type: string;
  typeLabel: string;
  title: string;
  dueAt: string;
  status: string;
  doneAt: string | null;
  result: string | null;
  leadPhone: string;
  leadName: string;
  leadStage: string;
  leadStageLabel: string;
}

export interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
}

/* ─────────────────────────── کمکی‌ها ─────────────────────────── */

const OID_RE = /^[0-9a-f]{24}$/i;
const iso = (d: Date | string | null | undefined): string | null => {
  if (d == null || d === '') return null;
  const t = new Date(d as string | Date).getTime();
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** ObjectId در EJSON به شکل {$oid} می‌آید — رشتهٔ یکتای قابل‌لینک */
function toId(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === 'string') return /^[0-9a-f]{24}$/i.test(v) ? v : null;
  if (typeof v === 'object') {
    const oid = (v as { $oid?: unknown }).$oid;
    if (typeof oid === 'string') return oid;
  }
  const hex = String(v);
  return /^[0-9a-f]{24}$/i.test(hex) ? hex : null;
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** امتیاز اهمیت ۰..۱۰۰ — همان فرمول پایپ‌لاین پول (تازگی + تعداد + پرمیوم/احراز) */
export function computeScore(recencyMs: number, adsCount: number, isPremium: boolean, isVerified: boolean): number {
  const days = recencyMs > 0 ? Math.max(0, recencyMs) / DAY_MS : Infinity;
  let s = 0;
  if (Number.isFinite(days)) {
    if (days <= 7) s = 50;
    else if (days <= 30) s = 42;
    else if (days <= 90) s = 30;
    else if (days <= 180) s = 20;
    else if (days <= 365) s = 12;
    else s = 5;
  }
  s += Math.min(30, adsCount * 3);
  s += isPremium ? 10 : 0;
  s += isVerified ? 5 : 0;
  return Math.max(0, Math.min(100, Math.round(s)));
}

type LeadRecord = { id: string; userId: string; phone: string; supporterId: string | null; stage: string; stageChangedAt: Date | null; adsCount: number; lastPriceUpdateAt: Date | null; lastLoginAt: Date | null; provinceId: number | null; cityId: number | null; categoryId: number | null; score: number; lastEventAt: Date | null; createdAt: Date; updatedAt: Date };

interface UserMini {
  id: string;
  phone: string;
  firstName: string;
  lastName: string;
  userName: string;
  avatarUrl: string | null;
  provinceId: number | null;
  cityId: number | null;
  b: Prisma.JsonValue | null;
}

@Injectable()
export class CrmService {
  /** سینک خودکار — هر بازیگر حداکثر یک‌بار در پنجرهٔ ۳۰ ثانیه */
  private syncAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly taxonomy: CrmTaxonomyService,
  ) {}

  private async run<T>(collection: string, pipeline: Record<string, unknown>[]): Promise<T[]> {
    const res = (await this.prisma.$runCommandRaw({
      aggregate: collection,
      pipeline: pipeline as unknown as Prisma.InputJsonObject[],
      cursor: { batchSize: 200_000 },
    })) as unknown as { cursor?: { firstBatch?: T[] } };
    return res?.cursor?.firstBatch ?? [];
  }

  private async locationNames(rows: { provinceId?: number | null; cityId?: number | null }[]): Promise<{
    provinces: Map<number, string>;
    cities: Map<number, string>;
  }> {
    const pIds = [...new Set(rows.map((r) => r.provinceId).filter((x): x is number => x != null))];
    const cIds = [...new Set(rows.map((r) => r.cityId).filter((x): x is number => x != null))];
    const locs = await this.prisma.location.findMany({
      where: { buskolId: { in: [...pIds, ...cIds] } },
      select: { buskolId: true, type: true, name: true },
    });
    const provinces = new Map<number, string>();
    const cities = new Map<number, string>();
    for (const l of locs) {
      if (l.type === 'province') provinces.set(l.buskolId, l.name);
      else if (l.type === 'city') cities.set(l.buskolId, l.name);
    }
    return { provinces, cities };
  }

  /* ═══════════════════════ استخر سرنخ‌ها (پول) ═══════════════════════ */

  /** کش نتیجهٔ پول — هر ترکیب فیلتر ۶۰ ثانیه (اولین اجرای سرد روی Atlas M0 طولانی است) */
  private readonly poolCache = new Map<string, { at: number; data: { rows: PoolRow[]; total: number; page: number; pageSize: number; scoped: boolean } }>();

  async pool(
    actor: ActorCtx,
    q: PoolQuery,
  ): Promise<{ rows: PoolRow[]; total: number; page: number; pageSize: number; scoped: boolean }> {
    const page = Math.max(1, Math.floor(q.page ?? 1));
    const pageSize = Math.min(50, Math.max(5, Math.floor(q.pageSize ?? 20)));

    const startedVersion = await this.prisma.crmLead.count();
    const cacheKey = JSON.stringify([actor.supporterId ?? 'm', actor.categoryIds, startedVersion, q, page, pageSize]);
    const hit = this.poolCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 60_000) return hit.data;

    const filter: Record<string, unknown> = { is_active: true, failed_import: { $ne: true } };

    // دامنهٔ دید پشتیبان: کاربران مرتبط با زیردرخت دسته‌هایش
    let scoped = false;
    if (!actor.manager && actor.categoryIds.length > 0) {
      scoped = true;
      const { userIds, subtree } = await this.taxonomy.userIdsForScope(actor.categoryIds);
      filter.$or = [{ _id: { $in: [...userIds].map((u) => ({ $oid: u })) } }, { 'b.categoryId': { $in: [...subtree] } }];
    }

    const search = q.q?.trim();
    if (search) {
      const re = { $regex: escapeRegex(search), $options: 'i' };
      filter.$and = [
        {
          $or: [
            { phone: re },
            { first_name: re },
            { last_name: re },
            { user_name: re },
            { b_user_name: re },
          ],
        },
      ];
    }
    if (q.provinceId != null) filter.province_id = q.provinceId;
    if (q.cityId != null) filter.city_id = q.cityId;
    if (q.loginStatus === 'never') filter.last_login_at = null;
    else if (q.loginStatus === 'logged') filter.last_login_at = { $ne: null };
    if (q.premiumOnly) filter['b.premium.isPremium'] = true;
    if (q.contactableOnly) filter['b.contactedAt'] = null; // هنوز تماس نگرفته‌ایم

    // سرنخ‌های شروع‌شده از پول خارج می‌مانند (یک کاربر یک فرایند دارد)
    const started = await this.prisma.crmLead.findMany({ select: { userId: true } });
    if (started.length) {
      filter._id = { ...(filter._id as object | undefined), $nin: started.map((s) => ({ $oid: s.userId })) };
    }

    const nowMs = Date.now();
    const pipeline: Record<string, unknown>[] = [
      { $match: filter },
      {
        $lookup: {
          from: 'Product',
          let: { uid: '$_id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$user_id', '$$uid'] } } },
            { $group: { _id: null, n: { $sum: 1 }, lastMs: { $max: { $ifNull: [{ $toLong: '$price_updated_at' }, 0] } } } },
          ],
          as: '_pc',
        },
      },
      {
        $addFields: {
          productsCount: { $ifNull: [{ $arrayElemAt: ['$_pc.n', 0] }, 0] },
          lastMs: { $ifNull: [{ $arrayElemAt: ['$_pc.lastMs', 0] }, 0] },
        },
      },
      {
        $addFields: {
          score: {
            $sum: [
              {
                $switch: {
                  branches: [
                    { case: { $eq: ['$lastMs', 0] }, then: 0 },
                    { case: { $lte: [{ $divide: [{ $subtract: [nowMs, '$lastMs'] }, DAY_MS] }, 7] }, then: 50 },
                    { case: { $lte: [{ $divide: [{ $subtract: [nowMs, '$lastMs'] }, DAY_MS] }, 30] }, then: 42 },
                    { case: { $lte: [{ $divide: [{ $subtract: [nowMs, '$lastMs'] }, DAY_MS] }, 90] }, then: 30 },
                    { case: { $lte: [{ $divide: [{ $subtract: [nowMs, '$lastMs'] }, DAY_MS] }, 180] }, then: 20 },
                    { case: { $lte: [{ $divide: [{ $subtract: [nowMs, '$lastMs'] }, DAY_MS] }, 365] }, then: 12 },
                  ],
                  default: 5,
                },
              },
              { $min: [30, { $multiply: ['$productsCount', 3] }] },
              { $cond: [{ $eq: [{ $ifNull: ['$b.premium.isPremium', false] }, true] }, 10, 0] },
              { $cond: [{ $eq: [{ $ifNull: ['$b.isVerified', false] }, true] }, 5, 0] },
            ],
          },
        },
      },
    ];

    // فیلترهای بعد از محاسبهٔ آگهی/امتیاز
    if (q.recencyDays != null) {
      pipeline.push({ $match: { $expr: { $gte: ['$lastMs', nowMs - q.recencyDays * DAY_MS] } } });
    }
    if (q.adsMin != null) {
      pipeline.push({ $match: { $expr: { $gte: ['$productsCount', q.adsMin] } } });
    }

    const sort = q.sort === 'recency' ? { lastMs: -1, productsCount: -1, _id: 1 } : q.sort === 'ads' ? { productsCount: -1, lastMs: -1, _id: 1 } : { score: -1, productsCount: -1, _id: 1 };
    pipeline.push({
      $facet: {
        rows: [
          { $sort: sort },
          { $skip: (page - 1) * pageSize },
          { $limit: pageSize },
          { $project: { phone: 1, first_name: 1, last_name: 1, user_name: 1, b_user_name: 1, avatar_url: 1, province_id: 1, city_id: 1, last_login_at: 1, 'b.premium.isPremium': 1, 'b.categoryId': 1, productsCount: 1, lastMs: 1, score: 1 } },
        ],
        total: [{ $count: 'n' }],
      },
    });

    const agg = await this.run<Record<string, unknown>>('User', pipeline);
    const facet = (agg[0] ?? {}) as { rows?: Record<string, unknown>[]; total?: { n?: number }[] };
    const raw = facet.rows ?? [];
    const total = Number(facet.total?.[0]?.n ?? 0);

    const locs = await this.locationNames(raw as unknown as { provinceId?: number | null; cityId?: number | null }[]);
    const rows: PoolRow[] = raw.map((r) => {
      const b = (r.b ?? {}) as { premium?: { isPremium?: boolean }; categoryId?: number | null };
      return {
        id: toId(r._id) ?? '',
        phone: String(r.phone ?? ''),
        name: `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim(),
        userName: String(r.user_name ?? ''),
        bUserName: (r.b_user_name as string) ?? null,
        avatarUrl: (r.avatar_url as string) ?? null,
        provinceId: (r.province_id as number) ?? null,
        cityId: (r.city_id as number) ?? null,
        provinceName: locs.provinces.get((r.province_id as number) ?? -1) ?? null,
        cityName: locs.cities.get((r.city_id as number) ?? -1) ?? null,
        adsCount: Number(r.productsCount ?? 0),
        lastPriceUpdateAt: r.lastMs ? new Date(Number(r.lastMs)).toISOString() : null,
        lastLoginAt: iso(r.last_login_at as Date | null),
        isPremium: b.premium?.isPremium === true,
        categoryId: b.categoryId ?? null,
        score: Math.min(100, Number(r.score ?? 0)),
      };
    });

    const out = { rows, total, page, pageSize, scoped };
    if (this.poolCache.size > 80) this.poolCache.clear();
    this.poolCache.set(cacheKey, { at: Date.now(), data: out });
    return out;
  }

  /* ═══════════════════════ شروع دعوت (ساخت سرنخ) ═══════════════════════ */

  async start(actor: ActorCtx, userIds: string[]): Promise<{ started: number; skipped: number }> {
    if (!userIds.length) throw new BadRequestException('فهرست کاربران خالی است');
    if (userIds.length > 100) throw new BadRequestException('حداکثر ۱۰۰ کاربر در هر دفعه');
    if (userIds.some((u) => !OID_RE.test(u))) throw new BadRequestException('شناسهٔ کاربر نامعتبر است');

    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, phone: true, firstName: true, lastName: true, provinceId: true, cityId: true, b: true },
    });

    // آمار آگهی‌ها در یک aggregation برای همه
    const stats = await this.run<{ _id?: unknown; n?: number; lastMs?: number }>('Product', [
      { $match: { user_id: { $in: userIds.map((u) => ({ $oid: u })) } } },
      { $group: { _id: '$user_id', n: { $sum: 1 }, lastMs: { $max: { $ifNull: [{ $toLong: '$price_updated_at' }, 0] } } } },
    ]);
    const statByUser = new Map<string, { n: number; lastMs: number }>();
    for (const s of stats) {
      const hex = toId(s._id);
      if (!hex) continue;
      statByUser.set(hex, { n: Number(s.n ?? 0), lastMs: Number(s.lastMs ?? 0) });
    }
    // دستهٔ اصلی کاربر = پرمصرف‌ترین دستهٔ آگهی‌هایش
    const catStats = await this.run<{ _id?: { u?: unknown; c?: number }; n?: number }>('Product', [
      { $match: { user_id: { $in: userIds.map((u) => ({ $oid: u })) }, sub_category_id: { $ne: null } } },
      { $group: { _id: { u: '$user_id', c: '$sub_category_id' }, n: { $sum: 1 } } },
      { $sort: { n: -1 } },
    ]);
    const catByUser = new Map<string, number>();
    for (const r of catStats) {
      const hex = toId(r._id?.u);
      if (!hex || catByUser.has(hex)) continue;
      catByUser.set(hex, Number(r._id?.c ?? 0));
    }

    const existingLeads = await this.prisma.crmLead.findMany({ where: { phone: { in: users.map((u) => u.phone) } }, select: { phone: true } });
    const existingPhones = new Set(existingLeads.map((l) => l.phone));

    let started = 0;
    let skipped = 0;
    const now = new Date();
    /* مدیر بدون انتخاب پشتیبان، دعوت‌ها را به نام «خودِ مدیر» شروع می‌کند
       (خواستهٔ مالک: «من به‌عنوان مدیر هم برای خودم پشتیبانم») — یک‌بار ساخته می‌شود */
    if (!actor.supporterId && actor.manager) {
      const mine = await this.prisma.crmSupporter.findFirst({ where: { isManager: true } });
      actor.supporterId =
        mine?.id ??
        (
          await this.prisma.crmSupporter.create({
            data: { name: actor.supporterName, phone: '00000000000', categoryIds: [], isManager: true, dailyTarget: 30 },
          })
        ).id;
      actor.supporterName = `${actor.supporterName} (خودم)`;
    }
    for (const u of users) {
      if (existingPhones.has(u.phone)) {
        skipped++;
        continue;
      }
      const b = (u.b ?? {}) as { premium?: { isPremium?: boolean }; isVerified?: boolean; categoryId?: number | null };
      const st = statByUser.get(u.id) ?? { n: 0, lastMs: 0 };
      const score = computeScore(st.lastMs ? Date.now() - st.lastMs : 0, st.n, b.premium?.isPremium === true, b.isVerified === true);
      const lead = await this.prisma.crmLead.create({
        data: {
          userId: u.id,
          phone: u.phone,
          supporterId: actor.supporterId,
          stage: 'NEW',
          stageChangedAt: now,
          adsCount: st.n,
          lastPriceUpdateAt: st.lastMs ? new Date(st.lastMs) : null,
          provinceId: u.provinceId,
          cityId: u.cityId,
          categoryId: catByUser.get(u.id) ?? b.categoryId ?? null,
          score,
          lastEventAt: now,
        },
      });
      await this.prisma.crmLeadNote.create({
        data: {
          leadId: lead.id,
          authorType: 'SYSTEM',
          authorId: null,
          authorName: 'سیستم',
          kind: 'START',
          text: `فرایند دعوت توسط ${actor.supporterName} آغاز شد — امتیاز اهمیت ${score}`,
          meta: { score, adsCount: st.n },
        },
      });
      await this.prisma.crmTask.create({
        data: {
          leadId: lead.id,
          supporterId: actor.supporterId!,
          type: 'FIRST_CALL',
          title: `تماس اول با ${u.firstName || u.lastName || u.phone}`,
          dueAt: now,
        },
      });
      started++;
    }
    return { started, skipped };
  }

  /* ═══════════════════════ فهرست سرنخ‌های من ═══════════════════════ */

  async leads(
    actor: ActorCtx,
    q: { stage?: string; supporter?: string; page?: number; pageSize?: number; sort?: string },
  ): Promise<{ rows: LeadRow[]; total: number; page: number; pageSize: number }> {
    const page = Math.max(1, Math.floor(q.page ?? 1));
    const pageSize = Math.min(50, Math.max(5, Math.floor(q.pageSize ?? 20)));

    const where: Prisma.CrmLeadWhereInput = {};
    if (!actor.manager) where.supporterId = actor.supporterId ?? '__none__';
    else if (q.supporter === 'all') where.supporterId = { not: null };
    else if (q.supporter && OID_RE.test(q.supporter)) where.supporterId = q.supporter;
    if (q.stage === 'OPEN') where.stage = { in: ['NEW', 'CALLED', 'AGREED', 'LINK_SENT'] };
    else if (q.stage === 'DONE') where.stage = { in: ['LOGGED_IN', 'IMPORTED', 'ACTIVE'] };
    else if (q.stage && q.stage !== 'ALL') where.stage = q.stage;

    const orderBy: Prisma.CrmLeadOrderByWithRelationInput =
      q.sort === 'score' ? { score: 'desc' } : q.sort === 'ads' ? { adsCount: 'desc' } : { updatedAt: 'desc' };

    const [total, leads] = await Promise.all([
      this.prisma.crmLead.count({ where }),
      this.prisma.crmLead.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
    ]);

    const userIds = leads.map((l) => l.userId);
    const users = userIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true, avatarUrl: true } })
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));

    const supporterIds = [...new Set(leads.map((l) => l.supporterId).filter((x): x is string => !!x))];
    const supporters = supporterIds.length
      ? await this.prisma.crmSupporter.findMany({ where: { id: { in: supporterIds } }, select: { id: true, name: true } })
      : [];
    const supById = new Map(supporters.map((s) => [s.id, s.name]));

    const leadIds = leads.map((l) => l.id);
    const openTasks = leadIds.length
      ? await this.prisma.crmTask.findMany({ where: { leadId: { in: leadIds }, status: 'OPEN' }, orderBy: { dueAt: 'asc' } })
      : [];
    const nextTaskByLead = new Map<string, typeof openTasks[number]>();
    for (const t of openTasks) if (!nextTaskByLead.has(t.leadId)) nextTaskByLead.set(t.leadId, t);

    const locs = await this.locationNames(leads);
    const rows: LeadRow[] = leads.map((l) => {
      const u = userById.get(l.userId);
      const nt = nextTaskByLead.get(l.id);
      return {
        id: l.id,
        userId: l.userId,
        phone: l.phone,
        name: u ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || l.phone : l.phone,
        avatarUrl: u?.avatarUrl ?? null,
        stage: l.stage,
        stageLabel: STAGE_LABEL[l.stage] ?? l.stage,
        supporterId: l.supporterId,
        supporterName: l.supporterId ? supById.get(l.supporterId) ?? null : null,
        adsCount: l.adsCount,
        score: l.score,
        lastLoginAt: iso(l.lastLoginAt),
        lastPriceUpdateAt: iso(l.lastPriceUpdateAt),
        lastEventAt: iso(l.lastEventAt),
        provinceId: l.provinceId,
        cityId: l.cityId,
        provinceName: locs.provinces.get(l.provinceId ?? -1) ?? null,
        cityName: locs.cities.get(l.cityId ?? -1) ?? null,
        categoryId: l.categoryId,
        nextTask: nt ? { id: nt.id, type: nt.type, title: nt.title, dueAt: nt.dueAt.toISOString() } : null,
        createdAt: l.createdAt.toISOString(),
        updatedAt: l.updatedAt.toISOString(),
      };
    });
    return { rows, total, page, pageSize };
  }

  /* ═══════════════════════ جزئیات سرنخ ═══════════════════════ */

  async lead(actor: ActorCtx, id: string): Promise<{
    lead: LeadRow & { userIsActive: boolean };
    user: {
      userName: string;
      bUserName: string | null;
      createdAt: string;
      lastSeenAt: string | null;
      isVerified: boolean;
      isPremium: boolean;
      packageTitle: string | null;
      bContactedAt: string | null;
    };
    products: { total: number; confirmed: number; lastPriceUpdateAt: string | null };
    notes: NoteRow[];
    tasks: TaskRow[];
    ownActions: { action: string; at: string; after: string }[];
    imports: { status: string; mode: string; finishedAt: string | null; createdAt: string }[];
  }> {
    const lead = await this.getLeadOrThrow(id);
    this.assertAccess(actor, lead);

    const user = await this.prisma.user.findUnique({ where: { id: lead.userId } });
    if (!user) throw new NotFoundException('کاربر این سرنخ پیدا نشد');

    const [pStats] = await this.run<{ n?: number; confirmed?: number; lastMs?: number }>('Product', [
      { $match: { user_id: { $oid: lead.userId } } },
      {
        $group: {
          _id: null,
          n: { $sum: 1 },
          confirmed: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } },
          lastMs: { $max: { $ifNull: [{ $toLong: '$price_updated_at' }, 0] } },
        },
      },
    ]);

    const [notes, tasks, ownActions, imports] = await Promise.all([
      this.prisma.crmLeadNote.findMany({ where: { leadId: id }, orderBy: { createdAt: 'desc' }, take: 120 }),
      this.prisma.crmTask.findMany({ where: { leadId: id }, orderBy: { dueAt: 'desc' }, take: 30 }),
      this.prisma.productEditHistory.findMany({ where: { userId: lead.userId }, orderBy: { createdAt: 'desc' }, take: 10 }),
      this.prisma.webImportSession.findMany({ where: { userId: lead.userId }, orderBy: { createdAt: 'desc' }, take: 3 }),
    ]);

    const locs = await this.locationNames([lead]);
    const b = (user.b ?? {}) as {
      premium?: { isPremium?: boolean; packageType?: number };
      contactedAt?: string | null;
    };

    const supName = lead.supporterId
      ? (await this.prisma.crmSupporter.findUnique({ where: { id: lead.supporterId }, select: { name: true } }))?.name ?? null
      : null;

    const leadRow: LeadRow & { userIsActive: boolean } = {
      id: lead.id,
      userId: lead.userId,
      phone: lead.phone,
      name: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || lead.phone,
      avatarUrl: user.avatarUrl,
      stage: lead.stage,
      stageLabel: STAGE_LABEL[lead.stage] ?? lead.stage,
      supporterId: lead.supporterId,
      supporterName: supName,
      adsCount: lead.adsCount,
      score: lead.score,
      lastLoginAt: iso(lead.lastLoginAt),
      lastPriceUpdateAt: iso(lead.lastPriceUpdateAt),
      lastEventAt: iso(lead.lastEventAt),
      provinceId: lead.provinceId,
      cityId: lead.cityId,
      provinceName: locs.provinces.get(lead.provinceId ?? -1) ?? null,
      cityName: locs.cities.get(lead.cityId ?? -1) ?? null,
      categoryId: lead.categoryId,
      nextTask: null,
      createdAt: lead.createdAt.toISOString(),
      updatedAt: lead.updatedAt.toISOString(),
      userIsActive: user.isActive,
    };

    return {
      lead: leadRow,
      user: {
        userName: user.userName,
        bUserName: user.bUserName,
        createdAt: user.createdAt.toISOString(),
        lastSeenAt: iso(user.lastSeenAt),
        isVerified: user.isVerified,
        isPremium: b.premium?.isPremium === true,
        packageTitle: b.premium?.packageType ? String(b.premium.packageType) : null,
        bContactedAt: b.contactedAt ?? null,
      },
      products: {
        total: Number(pStats?.n ?? 0),
        confirmed: Number(pStats?.confirmed ?? 0),
        lastPriceUpdateAt: pStats?.lastMs ? new Date(Number(pStats.lastMs)).toISOString() : null,
      },
      notes: notes.map((n) => ({
        id: n.id,
        authorType: n.authorType,
        authorName: n.authorName,
        kind: n.kind,
        text: n.text,
        meta: (n.meta as Record<string, unknown> | null) ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
      tasks: tasks.map((t) => ({
        id: t.id,
        leadId: t.leadId,
        type: t.type,
        typeLabel: TASK_TYPE_LABEL[t.type] ?? t.type,
        title: t.title,
        dueAt: t.dueAt.toISOString(),
        status: t.status,
        doneAt: iso(t.doneAt),
        result: t.result,
        leadPhone: lead.phone,
        leadName: leadRow.name,
        leadStage: lead.stage,
        leadStageLabel: STAGE_LABEL[lead.stage] ?? lead.stage,
      })),
      ownActions: ownActions.map((h) => ({ action: h.action, at: h.createdAt.toISOString(), after: lead.createdAt.toISOString() })),
      imports: imports.map((s) => ({ status: s.status, mode: s.mode, finishedAt: iso(s.finishedAt), createdAt: s.createdAt.toISOString() })),
    };
  }

  /* ═══════════════════════ اقدامات روی سرنخ ═══════════════════════ */

  private async getLeadOrThrow(id: string): Promise<LeadRecord & { id: string }> {
    if (!OID_RE.test(id)) throw new BadRequestException('شناسهٔ سرنخ نامعتبر است');
    const lead = await this.prisma.crmLead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException('سرنخ پیدا نشد');
    return lead;
  }

  private assertAccess(actor: ActorCtx, lead: { supporterId: string | null }): void {
    if (actor.manager) return;
    if (lead.supporterId !== actor.supporterId) throw new NotFoundException('این سرنخ متعلق به شما نیست');
  }

  private async addNote(
    lead: { id: string },
    actor: ActorCtx,
    kind: string,
    text: string,
    meta?: Record<string, unknown>,
  ): Promise<void> {
    await this.prisma.crmLeadNote.create({
      data: {
        leadId: lead.id,
        authorType: actor.manager && !actor.supporterId ? 'MANAGER' : 'SUPPORTER',
        authorId: actor.supporterId,
        authorName: actor.supporterName,
        kind,
        text,
        meta: (meta ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  /** مهر «تماس/دعوت» روی سند کاربر — گزارش‌های موجود ایمپورتر (came-after-contact) از همین می‌خوانند */
  private async touchUserContacted(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { b: true } });
    if (!user?.b) return;
    const b = (user.b as Record<string, unknown>) ?? {};
    b.contactedAt = new Date().toISOString();
    await this.prisma.user.update({ where: { id: userId }, data: { b: b as object } });
  }

  private async advanceStage(lead: { id: string; stage: string }, stage: string, actor: ActorCtx, reason: string): Promise<void> {
    if ((STAGE_RANK[stage] ?? 0) <= (STAGE_RANK[lead.stage] ?? 0)) return;
    await this.prisma.crmLead.update({ where: { id: lead.id }, data: { stage, stageChangedAt: new Date() } });
    await this.addNote(lead, actor, 'STAGE', `مرحله ← «${STAGE_LABEL[stage]}» — ${reason}`);
  }

  /** ثبت یاداشت آزاد */
  async note(actor: ActorCtx, id: string, text: string): Promise<{ ok: true }> {
    const lead = await this.getLeadOrThrow(id);
    this.assertAccess(actor, lead);
    if (!text.trim()) throw new BadRequestException('متن یاداشت خالی است');
    await this.addNote(lead, actor, 'NOTE', text.trim());
    return { ok: true };
  }

  /** ثبت تماس — نتیجه + یاداشت + تسک بعدی اختیاری */
  async call(
    actor: ActorCtx,
    id: string,
    dto: { outcome: string; text?: string; followUpDays?: number; taskId?: string },
  ): Promise<{ ok: true; followUpDue: string | null }> {
    const lead = await this.getLeadOrThrow(id);
    this.assertAccess(actor, lead);
    const outcome = dto.outcome;

    const label = CALL_OUTCOME_LABEL[outcome];
    if (!label) throw new BadRequestException('نتیجهٔ تماس نامعتبر است');

    await this.addNote(lead, actor, 'CALL', dto.text?.trim() || `تماس — ${label}`, { outcome, ...(dto.followUpDays ? { followUpDays: dto.followUpDays } : {}) });
    await this.touchUserContacted(lead.userId);

    // بستن تسک‌های بازِ همین سرنخ (تا انجام نشود در کارتابل می‌ماند — اینجا انجامش می‌کنیم)
    if (dto.taskId && OID_RE.test(dto.taskId)) {
      await this.prisma.crmTask.updateMany({ where: { id: dto.taskId, status: 'OPEN' }, data: { status: 'DONE', doneAt: new Date(), result: label } });
    } else {
      await this.prisma.crmTask.updateMany({
        where: { leadId: lead.id, status: 'OPEN', type: { in: ['FIRST_CALL', 'FOLLOWUP'] } },
        data: { status: 'DONE', doneAt: new Date(), result: label },
      });
    }

    // گذر مرحله
    if (outcome === 'AGREED') await this.advanceStage(lead, 'AGREED', actor, 'موافقت در تماس');
    else if (outcome === 'OPT_OUT') {
      await this.prisma.user.update({ where: { id: lead.userId }, data: { isActive: false } });
      await this.addNote(lead, actor, 'ACCOUNT', 'اکانت به درخواست خود کاربر غیرفعال شد — آگهی‌ها از نمایش عمومی خارج شدند؛ هر زمان با بازگشتش فعال می‌شود');
      await this.prisma.crmLead.update({ where: { id: lead.id }, data: { stage: 'OPTED_OUT', stageChangedAt: new Date() } });
      return { ok: true, followUpDue: null };
    } else {
      await this.advanceStage(lead, 'CALLED', actor, 'تماس اول انجام شد');
    }

    // تسک پیگیری بعدی
    let followUpDue: string | null = null;
    const days =
      dto.followUpDays ?? (outcome === 'NO_ANSWER' ? 2 : outcome === 'CALL_LATER' ? 3 : outcome === 'AGREED' ? 2 : null);
    if (days != null && days >= 0 && days <= 60) {
      const due = new Date(Date.now() + days * DAY_MS);
      followUpDue = due.toISOString();
      await this.prisma.crmTask.create({
        data: {
          leadId: lead.id,
          supporterId: actor.supporterId ?? lead.supporterId ?? undefined,
          type: outcome === 'AGREED' ? 'TRAINING' : 'FOLLOWUP',
          title: outcome === 'AGREED' ? 'پیگیری ورود و آموزش ایمپورت' : `پیگیری تماس — ${label}`,
          dueAt: due,
        },
      });
    }
    return { ok: true, followUpDue };
  }

  /** ارسال لینک دعوت (پیامک) — متن ثبت می‌شود تا سرویس پیامکی واقعی وصل شود */
  async smsLink(actor: ActorCtx, id: string, referral: { code: string | null; link: string }): Promise<{ ok: true; text: string }> {
    const lead = await this.getLeadOrThrow(id);
    this.assertAccess(actor, lead);
    const name = lead.phone;
    const text =
      `${name} عزیز؛ ایمچ (imach.ir) بازار خرید و فروش عمده است. پنل شما و کالاهایتان آماده است — رایگان:\n` +
      `${referral.link}\n` +
      `پشتیبان شما: ${actor.supporterName}${referral.code ? ` — کد ${referral.code}` : ''}`;
    await this.addNote(lead, actor, 'SMS', text, { link: referral.link, code: referral.code });
    await this.touchUserContacted(lead.userId);
    await this.advanceStage(lead, 'LINK_SENT', actor, 'لینک دعوت پیامک شد');
    return { ok: true, text };
  }

  /** زمان‌بندی تسک بعدی روی سرنخ */
  async schedule(actor: ActorCtx, id: string, dto: { type?: string; title?: string; dueAt: string }): Promise<{ ok: true }> {
    const lead = await this.getLeadOrThrow(id);
    this.assertAccess(actor, lead);
    const due = new Date(dto.dueAt);
    if (Number.isNaN(due.getTime())) throw new BadRequestException('زمان موعد نامعتبر است');
    const type = ['FIRST_CALL', 'FOLLOWUP', 'TRAINING', 'PRICE', 'OTHER'].includes(dto.type ?? '') ? dto.type! : 'FOLLOWUP';
    await this.prisma.crmTask.create({
      data: {
        leadId: lead.id,
        supporterId: actor.supporterId ?? lead.supporterId ?? undefined,
        type,
        title: dto.title?.trim() || 'پیگیری',
        dueAt: due,
      },
    });
    await this.addNote(lead, actor, 'NOTE', `زمان‌بندی شد: «${dto.title?.trim() || 'پیگیری'}» — موعد ${due.toISOString()}`);
    return { ok: true };
  }

  /** فعال/غیرفعال کردن اکانت کاربر (پنهان‌سازی آگهی‌ها) */
  async setAccountActive(actor: ActorCtx, id: string, active: boolean): Promise<{ ok: true; isActive: boolean }> {
    const lead = await this.getLeadOrThrow(id);
    this.assertAccess(actor, lead);
    await this.prisma.user.update({ where: { id: lead.userId }, data: { isActive: active } });
    await this.addNote(
      lead,
      actor,
      'ACCOUNT',
      active
        ? 'اکانت دوباره فعال شد — آگهی‌ها به نمایش عمومی برگشتند'
        : 'اکانت غیرفعال شد — آگهی‌ها دیگر نمایش داده نمی‌شوند؛ هر زمان که خودش بخواهد فعال می‌شود',
    );
    if (!active) {
      await this.prisma.crmLead.update({ where: { id: lead.id }, data: { stage: 'OPTED_OUT', stageChangedAt: new Date() } });
    } else if (lead.stage === 'OPTED_OUT') {
      await this.prisma.crmLead.update({ where: { id: lead.id }, data: { stage: 'LINK_SENT', stageChangedAt: new Date() } });
    }
    return { ok: true, isActive: active };
  }

  /* ═══════════════════════ کارتابل تسک‌ها ═══════════════════════ */

  async tasks(
    actor: ActorCtx,
    q: { includeSuggestions?: boolean },
  ): Promise<{
    overdue: TaskRow[];
    today: TaskRow[];
    upcoming: TaskRow[];
    quota: { done: number; target: number };
    suggestions: PoolRow[];
  }> {
    const where: Prisma.CrmTaskWhereInput = { status: 'OPEN' };
    if (!actor.manager) where.supporterId = actor.supporterId ?? '__none__';

    const openTasks = await this.prisma.crmTask.findMany({ where, orderBy: { dueAt: 'asc' }, take: 400 });
    const todayStart = startOfToday();
    const tomorrowStart = new Date(todayStart.getTime() + DAY_MS);

    const overdue = openTasks.filter((t) => t.dueAt < todayStart);
    const today = openTasks.filter((t) => t.dueAt >= todayStart && t.dueAt < tomorrowStart);
    const upcoming = openTasks.filter((t) => t.dueAt >= tomorrowStart);

    // اطلاعات سرنخ/کاربر برای ردیف‌ها
    const leadIds = [...new Set(openTasks.map((t) => t.leadId))];
    const leads = leadIds.length ? await this.prisma.crmLead.findMany({ where: { id: { in: leadIds } } }) : [];
    const leadById = new Map(leads.map((l) => [l.id, l]));
    const users = leads.length
      ? await this.prisma.user.findMany({ where: { id: { in: leads.map((l) => l.userId) } }, select: { id: true, firstName: true, lastName: true } })
      : [];
    const userNameById = new Map(users.map((u) => [u.id, `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()]));

    const toRow = (t: { id: string; leadId: string; type: string; title: string; dueAt: Date; status: string; doneAt: Date | null; result: string | null }): TaskRow => {
      const lead = leadById.get(t.leadId);
      const name = lead ? userNameById.get(lead.userId) || lead.phone : '؟';
      return {
        id: t.id,
        leadId: t.leadId,
        type: t.type,
        typeLabel: t.type,
        title: t.title,
        dueAt: t.dueAt.toISOString(),
        status: t.status,
        doneAt: iso(t.doneAt),
        result: t.result,
        leadPhone: lead?.phone ?? '',
        leadName: name,
        leadStage: lead?.stage ?? '',
        leadStageLabel: lead ? STAGE_LABEL[lead.stage] ?? lead.stage : '',
      };
    };

    // سهمیهٔ امروز — تماس‌های ثبت‌شدهٔ امروز
    const callsToday = await this.prisma.crmLeadNote.count({
      where: {
        kind: 'CALL',
        createdAt: { gte: todayStart },
        ...(actor.manager ? {} : { authorId: actor.supporterId ?? '__none__' }),
      },
    });

    let suggestions: PoolRow[] = [];
    if (q.includeSuggestions) {
      const pool = await this.pool(actor, { page: 1, pageSize: 5, sort: 'score' });
      suggestions = pool.rows;
    }

    return {
      overdue: overdue.slice(0, 60).map(toRow),
      today: today.slice(0, 60).map(toRow),
      upcoming: upcoming.slice(0, 60).map(toRow),
      quota: { done: callsToday, target: actor.dailyTarget },
      suggestions,
    };
  }

  async taskDone(actor: ActorCtx, taskId: string, result?: string): Promise<{ ok: true }> {
    if (!OID_RE.test(taskId)) throw new BadRequestException('شناسهٔ تسک نامعتبر است');
    const task = await this.prisma.crmTask.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('تسک پیدا نشد');
    if (!actor.manager && task.supporterId !== actor.supporterId) throw new NotFoundException('این تسک متعلق به شما نیست');
    await this.prisma.crmTask.update({ where: { id: taskId }, data: { status: 'DONE', doneAt: new Date(), result: result ?? task.result ?? 'انجام شد' } });
    return { ok: true };
  }

  async taskCancel(actor: ActorCtx, taskId: string): Promise<{ ok: true }> {
    if (!OID_RE.test(taskId)) throw new BadRequestException('شناسهٔ تسک نامعتبر است');
    const task = await this.prisma.crmTask.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('تسک پیدا نشد');
    if (!actor.manager && task.supporterId !== actor.supporterId) throw new NotFoundException('این تسک متعلق به شما نیست');
    await this.prisma.crmTask.update({ where: { id: taskId }, data: { status: 'CANCELED' } });
    return { ok: true };
  }

  /* ═══════════════════════ اطلاع‌رسانی ═══════════════════════ */

  async notifications(actor: ActorCtx): Promise<{ rows: NotificationRow[]; unread: number }> {
    const where: Prisma.CrmNotificationWhereInput = {};
    if (!actor.manager) where.supporterId = actor.supporterId ?? '__none__';
    const [rows, unread] = await Promise.all([
      this.prisma.crmNotification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.prisma.crmNotification.count({ where: { ...where, readAt: null } }),
    ]);
    return {
      rows: rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, readAt: iso(n.readAt), createdAt: n.createdAt.toISOString() })),
      unread,
    };
  }

  async notificationsRead(actor: ActorCtx, ids?: string[], all = false): Promise<{ ok: true }> {
    const where: Prisma.CrmNotificationWhereInput = { readAt: null };
    if (!actor.manager) where.supporterId = actor.supporterId ?? '__none__';
    if (!all) {
      if (!ids?.length) return { ok: true };
      where.id = { in: ids.filter((i) => OID_RE.test(i)) };
    }
    await this.prisma.crmNotification.updateMany({ where, data: { readAt: new Date() } });
    return { ok: true };
  }

  /* ═══════════════════════ موتور سینک خودکار ═══════════════════════ */

  /**
   * رویدادهای واقعی کاربر (ورود/ایمپورت وب/ویرایش خودش) را با سرنخ‌ها سینک
   * می‌کند: مرحله بالا می‌رود + یاداشت سیستمی + اطلاع‌رسانی پشتیبان.
   *  · ورود        ← User.last_login_at بعد از شروع دعوت
   *  · ایمپورت     ← WebImportSession(status=done) یا ProductEditHistory(web-import)
   *  · قیمت/آگهی   ← ProductEditHistory(edit|create) — فعل خود کاربر، نه اسکن ایمپورتر
   */
  async sync(actor: ActorCtx, force = false): Promise<{ checked: number; advanced: number; notified: number }> {
    const key = actor.manager ? 'manager' : actor.supporterId ?? 'none';
    const last = this.syncAt.get(key) ?? 0;
    if (!force && Date.now() - last < SYNC_THROTTLE_MS) return { checked: 0, advanced: 0, notified: 0 };
    this.syncAt.set(key, Date.now());

    const where: Prisma.CrmLeadWhereInput = {};
    if (!actor.manager) where.supporterId = actor.supporterId ?? '__none__';
    const leads = await this.prisma.crmLead.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 400 });
    if (!leads.length) return { checked: 0, advanced: 0, notified: 0 };

    const userIds = [...new Set(leads.map((l) => l.userId))];
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, lastLoginAt: true, isActive: true },
    });
    const userById = new Map(users.map((u) => [u.id, u]));

    // آمار آگهی‌ها (شمار + آخرین مهر قیمت) برای تازه‌کردن snapshot
    const pStats = await this.run<{ _id?: unknown; n?: number; lastMs?: number }>('Product', [
      { $match: { user_id: { $in: userIds.map((u) => ({ $oid: u })) } } },
      { $group: { _id: '$user_id', n: { $sum: 1 }, lastMs: { $max: { $ifNull: [{ $toLong: '$price_updated_at' }, 0] } } } },
    ]);
    const statByUser = new Map<string, { n: number; lastMs: number }>();
    for (const s of pStats) {
      const hex = toId(s._id);
      if (!hex) continue;
      statByUser.set(hex, { n: Number(s.n ?? 0), lastMs: Number(s.lastMs ?? 0) });
    }

    // فعل‌های خود کاربر — ProductEditHistory
    const edits = await this.prisma.productEditHistory.findMany({
      where: { userId: { in: userIds } },
      orderBy: { createdAt: 'desc' },
      take: 3000,
      select: { userId: true, action: true, createdAt: true },
    });
    const lastEditByUser = new Map<string, { edit?: Date; import?: Date }>();
    for (const e of edits) {
      const cur = lastEditByUser.get(e.userId) ?? {};
      if ((e.action === 'edit' || e.action === 'create') && (!cur.edit || e.createdAt > cur.edit)) cur.edit = e.createdAt;
      if (e.action === 'web-import' && (!cur.import || e.createdAt > cur.import)) cur.import = e.createdAt;
      lastEditByUser.set(e.userId, cur);
    }

    // ایمپورت از وب — جلسهٔ کامل‌شده
    const imports = await this.prisma.webImportSession.findMany({
      where: { userId: { in: userIds }, status: 'done' },
      select: { userId: true, finishedAt: true, createdAt: true },
    });
    const lastImportByUser = new Map<string, Date>();
    for (const s of imports) {
      const t = s.finishedAt ?? s.createdAt;
      const cur = lastImportByUser.get(s.userId);
      if (!cur || t > cur) lastImportByUser.set(s.userId, t);
    }

    let advanced = 0;
    let notified = 0;
    const now = new Date();
    for (const lead of leads) {
      const user = userById.get(lead.userId);
      const cutoff = Math.max(lead.lastEventAt?.getTime() ?? 0, lead.createdAt.getTime());
      const st = statByUser.get(lead.userId) ?? { n: 0, lastMs: 0 };
      const edit = lastEditByUser.get(lead.userId)?.edit;
      const importDone = lastImportByUser.get(lead.userId) ?? lastEditByUser.get(lead.userId)?.import;
      const loginAt = user?.lastLoginAt;

      type Ev = { stage: string; at: Date; label: string };
      const events: Ev[] = [];
      if (loginAt && loginAt.getTime() > cutoff) events.push({ stage: 'LOGGED_IN', at: loginAt, label: `${'کاربر وارد پنل ایمچ شد'}` });
      if (importDone && importDone.getTime() > cutoff) events.push({ stage: 'IMPORTED', at: importDone, label: 'کاربر کالاهایش را با «ایمپورت از وب» به ایمچ آورد' });
      if (edit && edit.getTime() > cutoff) events.push({ stage: 'ACTIVE', at: edit, label: 'کاربر خودش قیمت/موجودی آگهی‌اش را آپدیت کرد (کاربر فعال)' });

      let changed = false;
      let targetStage = lead.stage;
      let lastEventAt = lead.lastEventAt;
      for (const ev of events) {
        // یاداشت سیستمی + اطلاع‌رسانی — یک‌بار برای هر رویداد
        await this.prisma.crmLeadNote.create({
          data: {
            leadId: lead.id,
            authorType: 'SYSTEM',
            authorName: 'سیستم',
            kind: 'EVENT',
            text: ev.label,
            meta: { stage: ev.stage, at: ev.at.toISOString() },
          },
        });
        if (lead.supporterId) {
          await this.prisma.crmNotification.create({
            data: {
              supporterId: lead.supporterId,
              leadId: lead.id,
              type: ev.stage === 'LOGGED_IN' ? 'LOGIN' : ev.stage === 'IMPORTED' ? 'IMPORT' : 'PRICE',
              title: `${lead.phone} — ${STAGE_LABEL[ev.stage] ?? ev.stage}`,
              body: ev.label,
              readAt: null, // مونگو: فیلد باید واقعا null باشد تا فیلتر null بخوردش (نه غایب)
            },
          });
          notified++;
        }
        if ((STAGE_RANK[ev.stage] ?? 0) > (STAGE_RANK[targetStage] ?? 0)) targetStage = ev.stage;
        if (!lastEventAt || ev.at > lastEventAt) lastEventAt = ev.at;
        changed = true;
      }

      if (targetStage !== lead.stage) advanced++;

      const snapshot = {
        adsCount: st.n,
        lastPriceUpdateAt: st.lastMs ? new Date(st.lastMs) : null,
        lastLoginAt: loginAt ?? null,
        ...(changed ? { lastEventAt, stage: targetStage, stageChangedAt: now } : {}),
      };
      await this.prisma.crmLead.update({ where: { id: lead.id }, data: snapshot });
    }

    return { checked: leads.length, advanced, notified };
  }

  /* ═══════════════════════ داشبورد ═══════════════════════ */

  async overview(actor: ActorCtx): Promise<{
    funnel: Record<string, number>;
    tasks: { overdue: number; today: number; upcoming: number };
    quota: { done: number; target: number };
    notifications: { unread: number };
    recentActivity: { at: string; text: string; leadPhone: string; leadStage: string }[];
    team?: { id: string; name: string; phone: string; leads: number; active: number; callsToday: number; openTasks: number }[];
    pool?: { total: number };
  }> {
    await this.sync(actor);

    const leadWhere: Prisma.CrmLeadWhereInput = {};
    if (!actor.manager) leadWhere.supporterId = actor.supporterId ?? '__none__';

    const stageCounts = await this.prisma.crmLead.groupBy({ by: ['stage'], where: leadWhere, _count: { _all: true } });
    const funnel: Record<string, number> = {};
    for (const s of stageCounts) funnel[s.stage] = s._count._all;

    const taskWhere: Prisma.CrmTaskWhereInput = { status: 'OPEN' };
    if (!actor.manager) taskWhere.supporterId = actor.supporterId ?? '__none__';
    const openTasks = await this.prisma.crmTask.findMany({ where: taskWhere, orderBy: { dueAt: 'asc' }, select: { dueAt: true } });
    const todayStart = startOfToday();
    const tomorrowStart = new Date(todayStart.getTime() + DAY_MS);

    const todayStart2 = todayStart;
    const callsToday = await this.prisma.crmLeadNote.count({
      where: { kind: 'CALL', createdAt: { gte: todayStart2 }, ...(actor.manager ? {} : { authorId: actor.supporterId ?? '__none__' }) },
    });

    const notifWhere: Prisma.CrmNotificationWhereInput = {};
    if (!actor.manager) notifWhere.supporterId = actor.supporterId ?? '__none__';
    const unread = await this.prisma.crmNotification.count({ where: { ...notifWhere, readAt: null } });

    // آخرین رویدادهای سیستمی — «چه کسی چه کرد» (دامنهٔ بازیگر)
    const sysNoteWhere: Prisma.CrmLeadNoteWhereInput = { kind: 'EVENT' };
    if (!actor.manager) {
      const myLeadIds = await this.prisma.crmLead.findMany({ where: { supporterId: actor.supporterId ?? '__none__' }, select: { id: true } });
      sysNoteWhere.leadId = { in: myLeadIds.map((l) => l.id) };
    }
    const sysNotes = await this.prisma.crmLeadNote.findMany({
      where: sysNoteWhere,
      orderBy: { createdAt: 'desc' },
      take: 8,
    });
    const noteLeadIds = [...new Set(sysNotes.map((n) => n.leadId))];
    const noteLeads = noteLeadIds.length ? await this.prisma.crmLead.findMany({ where: { id: { in: noteLeadIds } } }) : [];
    const leadById = new Map(noteLeads.map((l) => [l.id, l]));
    const recentActivity = sysNotes.map((n) => {
      const lead = leadById.get(n.leadId);
      return { at: n.createdAt.toISOString(), text: n.text, leadPhone: lead?.phone ?? '؟', leadStage: lead?.stage ?? '' };
    });

    let team: Awaited<ReturnType<CrmService['teamStats']>> | undefined;
    let pool: { total: number } | undefined;
    if (actor.manager) {
      team = await this.teamStats();
      pool = { total: Math.max(0, (await this.prisma.user.count({ where: { isActive: true } })) - (await this.prisma.crmLead.count())) };
    }

    return {
      funnel,
      tasks: {
        overdue: openTasks.filter((t) => t.dueAt < todayStart).length,
        today: openTasks.filter((t) => t.dueAt >= todayStart && t.dueAt < tomorrowStart).length,
        upcoming: openTasks.filter((t) => t.dueAt >= tomorrowStart).length,
      },
      quota: { done: callsToday, target: actor.dailyTarget },
      notifications: { unread },
      recentActivity,
      team,
      pool,
    };
  }

  /** آمار تیم برای مدیر — ردیف هر پشتیبان */
  async teamStats(): Promise<{ id: string; name: string; phone: string; leads: number; active: number; callsToday: number; openTasks: number }[]> {
    const supporters = await this.prisma.crmSupporter.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });
    const todayStart = startOfToday();
    const out = [];
    for (const s of supporters) {
      const [leads, active, callsToday, openTasks] = await Promise.all([
        this.prisma.crmLead.count({ where: { supporterId: s.id } }),
        this.prisma.crmLead.count({ where: { supporterId: s.id, stage: 'ACTIVE' } }),
        this.prisma.crmLeadNote.count({ where: { kind: 'CALL', authorId: s.id, createdAt: { gte: todayStart } } }),
        this.prisma.crmTask.count({ where: { supporterId: s.id, status: 'OPEN' } }),
      ]);
      out.push({ id: s.id, name: s.name, phone: s.phone, leads, active, callsToday, openTasks });
    }
    return out;
  }
}

/* ─────────────────────────── رابط‌های پرس‌وجو ─────────────────────────── */

export interface PoolQuery {
  q?: string;
  page?: number;
  pageSize?: number;
  provinceId?: number;
  cityId?: number;
  recencyDays?: number;
  adsMin?: number;
  premiumOnly?: boolean;
  contactableOnly?: boolean;
  loginStatus?: 'never' | 'logged';
  sort?: 'score' | 'recency' | 'ads';
}
