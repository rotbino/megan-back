import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import { CacheService } from '../common/cache/cache.module';
import { AppError } from '../common/errors/app-error';
import { LocationsService } from '../locations/locations.service';
import { normalizeFa, tokenizeSearch } from '../common/search-fa';
import type { AuthUser } from '../common/guards';
import type { GetListDto, RespondProposalDto, SaveMyProfileDto, SendProposalDto } from './dto';

/**
 * ─── همکار فروش (۳۱-۱۲) ──────────────────────────────────────────────────────
 *
 * نقش سوم آیمچ: «صاحب شبکهٔ خریداران». معماری طبق تصمیم نهایی مالک:
 *  • کاتالوگ برای همه یکسان است — همکار فروش کاتالوگ جدا ندارد؛ از دید خریدار
 *    کاتالوگ او همان ویترین عادی است (بدون بج «بازاریاب» — اعتماد خراب نشود).
 *  • «ذخیرهٔ کاتالوگ» = «عضویت در شبکه» — یک مفهوم واحد، بدون پیچیدگی؛ اعضای
 *    شبکهٔ هر کس = ذخیره‌کنندگان کاتالوگش (SavedCatalog).
 *  • پروفایل همکار فروش صفحه‌ای جدا (/partners/{userName}) است: شبکه، آمار و
 *    اعضا (فقط نام کسب‌وکار/صنف/شهر — هرگز شماره تماس و چت — خواستهٔ مالک).
 *  • فروشنده از لیست /partners (جستجوی صنف یا شهر در همان کادر) همکار را پیدا
 *    می‌کند و پیشنهاد پورسانتی می‌فرستد؛ همکار قبول/رد می‌کند و پس از توافق،
 *    کالاهای فروشنده را با سلیقهٔ خودش در کاتالوگ خودش عرضه می‌کند.
 *  • آستانهٔ درج در لیست: حداقل ۱۰ عضو شبکه (خواستهٔ مالک — عدد انگیزه‌ساز و
 *    ضدشلوغی؛ قبل از آن پروفایل «در حال تکمیل شبکه» است و از لینک مستقیم
 *    دیده می‌شود).
 */

/** حداقل اعضای شبکه برای درج در لیست عمومی (خواستهٔ مالک: ۱۰ خریدار) */
export const MIN_FOLLOWERS_TO_LIST = 10;

const SPECIALTIES_MAX = 6;
const CITIES_MAX = 10;
const FIELD_MAX = 60;
const DESCRIPTION_MAX = 1000;
/** سقف لیست اعضای شبکه روی پروفایل — شمارش دقیق جدا برمی‌گردد */
const MEMBERS_TAKE = 100;
/** سقف‌های محافظ جفت‌داده‌ها برای شمارش درون‌حافظه‌ای (کل اکوسیستم کوچک است) */
const PAIRS_TAKE = 50_000;
const PER_PAGE = 16;
/** لیست عمومی مهمان هم می‌بیند — ۶۰ثانیه کش مثل کاتالوگ؛ تغییرات تگ را می‌شکند */
const LIST_TTL_MS = 60_000;
const LIST_TAG = 'sales-partners';
/** پیشنهادهای پنل — ۵۰ ردیف اخیر هر جهت */
const PROPOSALS_TAKE = 50;

const fmtDate = (d: Date | null | undefined): string =>
  d ? new Date(d).toISOString().slice(0, 19).replace('T', ' ') : '';

/** فیلدهای کسب‌وکار embedded — همان کلیدهای myuser_profiles که products می‌خواند */
interface BusinessFields {
  companyName?: string | null;
  businessCategory?: string | null;
}

function businessOf(profile: unknown): BusinessFields {
  return (profile ?? {}) as BusinessFields;
}

/** کارت همکار در لیست عمومی */
export interface SalesPartnerListItemDto {
  userName: string;
  name: string;
  avatarUrl: string | null;
  companyName: string | null;
  isVerified: boolean;
  cities: string[];
  specialties: string[];
  /** معرفی کوتاه — جستجو رویش می‌خوابد؛ کارت فقط چکیده‌اش را می‌بیند */
  description: string | null;
  /** اعضای شبکهٔ خریداران (ذخیره‌کنندگان کاتالوگ) */
  followers: number;
  /** اعضایی که حداقل یک استعلام زده‌اند */
  activeMembers: number;
}

export interface SalesPartnerListDto {
  items: SalesPartnerListItemDto[];
  total: number;
  page: number;
  perPage: number;
}

/** ردیف عضو شبکه روی پروفایل — فقط هویت تجاری؛ بدون تماس/چت (حریم خصوصی) */
export interface NetworkMemberRowDto {
  id: string;
  /** نام کسب‌وکار عضو اگر ثبت کرده؛ وگرنه نام او */
  displayName: string;
  personName: string;
  businessCategory: string | null;
  cityName: string | null;
  memberSince: string;
}

/** پروفایل عمومی همکار فروش — /partners/{userName} */
export interface SalesPartnerProfileDto {
  userName: string;
  name: string;
  avatarUrl: string | null;
  companyName: string | null;
  isVerified: boolean;
  /** سال/روز — «سابقه فعالیت در آیمچ» */
  memberSinceDays: number;
  createdAt: string;
  cities: string[];
  specialties: string[];
  description: string | null;
  network: {
    /** کل اعضا (دقیق) */
    followers: number;
    /** اعضای دارای استعلام */
    activeMembers: number;
    /** حداقل عضو برای درج در لیست — پیش‌فرض ۱۰ */
    minToList: number;
    /** در لیست عمومی هست؟ */
    listed: boolean;
    members: NetworkMemberRowDto[];
  };
  /** امتیاز نظرات تأییدشدهٔ کاتالوگ (به‌عنوان فروشنده) */
  review: { avg: number; count: number } | null;
  /** همکاری‌های پذیرفته‌شده تا امروز */
  acceptedProposals: number;
}

/** وضعیت من در پنل — هر سه حالت (ثبت‌نشده/در حال ساخت/درج‌شده) */
export interface MySalesPartnerDto {
  registered: boolean;
  userName: string;
  minToList: number;
  followers: number;
  activeMembers: number;
  listed: boolean;
  /** پیشنهادهای در انتظار پاسخ (بج پنل) */
  pendingProposals: number;
  profile: {
    specialties: string[];
    cities: string[];
    description: string | null;
  } | null;
}

/** پیشنهاد همکاری — ردیف پنل (دریافتی و ارسالی) */
export interface PartnerProposalRowDto {
  id: string;
  message: string;
  subject: string | null;
  commission: number | null;
  status: string;
  createdAt: string;
  respondedAt: string | null;
  /** طرف مقابل: دریافتیم = فروشندهٔ پیشنهاددهنده؛ ارسالی = همکار گیرنده */
  other: {
    userName: string;
    name: string;
    companyName: string | null;
    cityName: string | null;
    avatarUrl: string | null;
  };
}

@Injectable()
export class SalesPartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly locations: LocationsService,
  ) {}

  // ─── لیست عمومی — /partners (عمومی، جستجوی صنف/شهر/نام) ─────────────────

  /**
   * POST /sales-partners/getList — فقط همکارانِ «درج‌شده» (شبکه ≥ حداقل).
   * جستجو با همان موتور توکنی فارسی سایت (۳۱-۱۲): هر توکن باید در صنف/شهر/
   * نام/کسب‌وکار/معرفی بیاید (AND)؛ اگر هیچ، fallback وسیع (OR). چون جمعیت
   * همکاران کوچک است (و مدتی کوچک می‌ماند — بخش تازه‌راه‌اندازی)، فیلتر و
   * سورت درون‌حافظه‌ای انجام می‌شود؛ پاسخ پشت کش ۶۰ثانیه‌ای می‌نشیند.
   */
  async getList(dto: GetListDto): Promise<SalesPartnerListDto> {
    const q = (dto.q ?? '').trim();
    const page = Math.max(1, dto.page ?? 1);
    return this.cache.wrap(
      `sp:list:${normalizeFa(q) || '*'}:${page}`,
      { ttlMs: LIST_TTL_MS, tags: [LIST_TAG] },
      () => this.buildList(q, page),
    );
  }

  private async buildList(q: string, page: number): Promise<SalesPartnerListDto> {
    const rows = await this.prisma.salesPartnerProfile.findMany({
      where: { isActive: true },
      include: {
        user: {
          select: {
            id: true,
            userName: true,
            firstName: true,
            lastName: true,
            isVerified: true,
            isActive: true,
            profile: true,
          },
        },
      },
      take: 2_000,
    });
    const alive = rows.filter((r) => r.user.isActive);

    const stats = await this.networkStats(alive.map((r) => r.user.id));

    const items: SalesPartnerListItemDto[] = [];
    for (const r of alive) {
      const st = stats.get(r.user.id);
      if (!st || st.followers < MIN_FOLLOWERS_TO_LIST) continue; // هنوز در حال ساخت شبکه
      const biz = businessOf(r.user.profile);
      items.push({
        userName: r.user.userName,
        name: `${r.user.firstName} ${r.user.lastName}`.trim() || r.user.userName,
        avatarUrl: st.avatarUrl,
        companyName: biz.companyName?.trim() || null,
        isVerified: r.user.isVerified,
        cities: r.cities,
        specialties: r.specialties,
        description: r.description?.trim() || null,
        followers: st.followers,
        activeMembers: st.activeMembers,
      });
    }

    // جستجوی توکنی — هر توکن باید دست‌کم در یکی از فیلدها باشد؛ fallback OR
    const tokens = tokenizeSearch(q);
    let matched = items;
    if (tokens.length > 0) {
      const and = items.filter((it) => tokens.every((t) => this.itemMatches(it, t)));
      matched = and.length > 0 ? and : items.filter((it) => tokens.some((t) => this.itemMatches(it, t)));
    }

    // بزرگ‌ترین شبکه اول — ارزش شبکه همان چیزی است که فروشنده دنبالش است
    matched.sort((a, b) => b.followers - a.followers || a.userName.localeCompare(b.userName));

    const total = matched.length;
    const start = (page - 1) * PER_PAGE;
    return { items: matched.slice(start, start + PER_PAGE), total, page, perPage: PER_PAGE };
  }

  /** آیا توکن در یکی از فیلدهای قابل‌جستجوی کارت هست؟ (نرمال‌شده) */
  private itemMatches(it: SalesPartnerListItemDto, token: string): boolean {
    const hay = [
      it.name,
      it.companyName ?? '',
      it.description ?? '',
      ...it.specialties,
      ...it.cities,
    ].filter(Boolean);
    return hay.some((f) => normalizeFa(f).includes(token));
  }

  // ─── پروفایل عمومی — /partners/{userName} ─────────────────────────────

  /** POST /sales-partners/getProfile — عمومی؛ null = ثبت‌نام‌نشده (فرانت ۴۰۴).
   *  اعضای شبکه فقط با نام کسب‌وکار/صنف/شهر نمایش داده می‌شوند — شماره تماس
   *  و مسیر چت عمداً برنمی‌گردند (خواستهٔ مالک: اعتماد بدون حریم‌شکنی). */
  async getProfile(userName: string): Promise<SalesPartnerProfileDto | null> {
    const key = (userName ?? '').trim().toLowerCase();
    const row = key
      ? await this.prisma.salesPartnerProfile.findFirst({
          where: { user: { userName: key, isActive: true }, isActive: true },
          include: {
            user: {
              select: {
                id: true,
                userName: true,
                firstName: true,
                lastName: true,
                isVerified: true,
                createdAt: true,
                profile: true,
              },
            },
          },
        })
      : null;
    if (!row) return null;
    const u = row.user;

    const [stats, members, review, acceptedProposals] = await Promise.all([
      this.networkStats([u.id]).then((m) => m.get(u.id)!),
      this.networkMembers(u.id, MEMBERS_TAKE),
      this.reviewSummary(u.id),
      this.prisma.salesPartnerProposal.count({ where: { partnerId: u.id, status: 'accepted' } }),
    ]);

    const biz = businessOf(u.profile);
    return {
      userName: u.userName,
      name: `${u.firstName} ${u.lastName}`.trim() || u.userName,
      avatarUrl: stats.avatarUrl,
      companyName: biz.companyName?.trim() || null,
      isVerified: u.isVerified,
      memberSinceDays: Math.max(
        1,
        Math.round((Date.now() - new Date(u.createdAt).getTime()) / 86_400_000),
      ),
      createdAt: fmtDate(u.createdAt),
      cities: row.cities,
      specialties: row.specialties,
      description: row.description?.trim() || null,
      network: {
        followers: stats.followers,
        activeMembers: stats.activeMembers,
        minToList: MIN_FOLLOWERS_TO_LIST,
        listed: stats.followers >= MIN_FOLLOWERS_TO_LIST,
        members: members.items,
      },
      review,
      acceptedProposals,
    };
  }

  // ─── پنل — وضعیت من ─────────────────────────────────────────────────────

  /** POST /sales-partners/getMyProfile — هر سه حالت را با یک shape برمی‌گرداند */
  async getMyProfile(user: AuthUser): Promise<MySalesPartnerDto> {
    const [me, row] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: user.id },
        select: { id: true, userName: true, isActive: true },
      }),
      this.prisma.salesPartnerProfile.findUnique({ where: { userId: user.id } }),
    ]);
    if (!me) throw AppError.notFound('کاربر یافت نشد.');

    const st = await this.networkStats([me.id]).then((m) => m.get(me.id)!);
    const pendingProposals = row
      ? await this.prisma.salesPartnerProposal.count({
          where: { partnerId: me.id, status: 'sent' },
        })
      : 0;

    return {
      registered: row != null && row.isActive,
      userName: me.userName,
      minToList: MIN_FOLLOWERS_TO_LIST,
      followers: st.followers,
      activeMembers: st.activeMembers,
      listed: row?.isActive === true && st.followers >= MIN_FOLLOWERS_TO_LIST,
      pendingProposals,
      profile: row
        ? { specialties: row.specialties, cities: row.cities, description: row.description }
        : null,
    };
  }

  /** POST /sales-partners/saveMyProfile — ثبت/ویرایش (upsert). هر کاربری —
   *  خریدار یا فروشنده — می‌تواند همکار فروش شود (خواستهٔ مالک: یک پنل
   *  مشترک تا فروشندگان و خریداران هم جذب نقش شوند). */
  async saveMyProfile(user: AuthUser, dto: SaveMyProfileDto): Promise<MySalesPartnerDto> {
    const specialties = this.cleanList(dto.specialties, SPECIALTIES_MAX, 'حوزه‌های تخصصی');
    if (specialties.length === 0) {
      throw AppError.badRequest('حداقل یک حوزهٔ تخصصی (صنف) وارد کنید.', 'SPECIALTY_REQUIRED');
    }
    const cities = this.cleanList(dto.cities ?? [], CITIES_MAX, 'شهرهای فعالیت');

    const description = (dto.description ?? '')?.toString().trim() || null;
    if (description && description.length > DESCRIPTION_MAX) {
      throw AppError.badRequest('متن معرفی حداکثر ۱۰۰۰ نویسه است.', 'DESCRIPTION_TOO_LONG');
    }

    const data = { specialties, cities, description };
    await this.prisma.salesPartnerProfile.upsert({
      where: { userId: user.id },
      update: { ...data, isActive: true, updatedAt: new Date() },
      create: { userId: user.id, ...data },
    });
    this.cache.invalidateTag(LIST_TAG);
    return this.getMyProfile(user);
  }

  // ─── پیشنهادهای همکاری ──────────────────────────────────────────────────

  /** POST /sales-partners/sendProposal — فروشنده → همکار فروش.
   *  فقط یک پیشنهاد در انتظار به‌ازای هر فروشنده→همکار (ضداسپم). */
  async sendProposal(user: AuthUser, dto: SendProposalDto): Promise<{ ok: true }> {
    const message = (dto.message ?? '').trim();
    if (message.length < 10) {
      throw AppError.badRequest('متن پیشنهاد کوتاه است؛ شرایط همکاری را بنویسید.', 'MESSAGE_TOO_SHORT');
    }
    const subject = (dto.subject ?? '')?.toString().trim() || null;
    const commission =
      dto.commission == null ? null : Math.min(100, Math.max(1, Math.round(dto.commission)));

    const key = (dto.partnerUserName ?? '').trim().toLowerCase();
    const partner = key
      ? await this.prisma.user.findUnique({
          where: { userName: key },
          select: { id: true, isActive: true },
        })
      : null;
    if (!partner) throw AppError.notFound('همکار فروش یافت نشد.');
    if (partner.id === user.id) {
      throw AppError.badRequest('به خودتان پیشنهاد همکاری نمی‌توانید بدهید.', 'SELF_PROPOSAL');
    }
    const profile = await this.prisma.salesPartnerProfile.findUnique({
      where: { userId: partner.id },
      select: { isActive: true },
    });
    if (!profile?.isActive) {
      throw AppError.notFound('این کاربر هنوز همکار فروش نشده است.');
    }

    const pending = await this.prisma.salesPartnerProposal.findFirst({
      where: { sellerId: user.id, partnerId: partner.id, status: 'sent' },
      select: { id: true },
    });
    if (pending) {
      throw AppError.conflict(
        'شما همین حالا یک پیشنهاد در انتظار پاسخ برای این همکار دارید.',
        'PROPOSAL_ALREADY_SENT',
      );
    }

    await this.prisma.salesPartnerProposal.create({
      data: {
        sellerId: user.id,
        partnerId: partner.id,
        message,
        subject,
        commission,
      },
    });
    this.cache.invalidateTag(LIST_TAG);
    return { ok: true };
  }

  /** POST /sales-partners/getMyProposals — دریافت‌شده‌ها (به‌عنوان همکار) و
   *  ارسال‌شده‌ها (به‌عنوان فروشنده) در یک پاسخ */
  async getMyProposals(
    user: AuthUser,
  ): Promise<{ received: PartnerProposalRowDto[]; sent: PartnerProposalRowDto[] }> {
    const [received, sent] = await Promise.all([
      this.prisma.salesPartnerProposal.findMany({
        where: { partnerId: user.id },
        orderBy: { createdAt: 'desc' },
        take: PROPOSALS_TAKE,
        include: {
          seller: {
            select: { id: true, userName: true, firstName: true, lastName: true, cityId: true, profile: true },
          },
        },
      }),
      this.prisma.salesPartnerProposal.findMany({
        where: { sellerId: user.id },
        orderBy: { createdAt: 'desc' },
        take: PROPOSALS_TAKE,
        include: {
          partner: {
            select: { id: true, userName: true, firstName: true, lastName: true, cityId: true, profile: true },
          },
        },
      }),
    ]);

    const everyone = [...received.map((r) => r.seller), ...sent.map((r) => r.partner)];
    const [avatars, cityNames] = await Promise.all([
      this.avatarMap(everyone.map((e) => e.id)),
      this.cityNames(everyone.map((e) => e.cityId)),
    ]);

    const mapRow = (
      row: (typeof received)[number] | (typeof sent)[number],
      other: (typeof everyone)[number],
    ): PartnerProposalRowDto => {
      const biz = businessOf(other.profile);
      return {
        id: row.id,
        message: row.message,
        subject: row.subject,
        commission: row.commission,
        status: row.status,
        createdAt: fmtDate(row.createdAt),
        respondedAt: row.respondedAt ? fmtDate(row.respondedAt) : null,
        other: {
          userName: other.userName,
          name: `${other.firstName} ${other.lastName}`.trim() || other.userName,
          companyName: biz.companyName?.trim() || null,
          cityName: other.cityId != null ? (cityNames.get(other.cityId) ?? null) : null,
          avatarUrl: avatars.get(other.id) ?? null,
        },
      };
    };

    return {
      received: received.map((r) => mapRow(r, r.seller)),
      sent: sent.map((r) => mapRow(r, r.partner)),
    };
  }

  /** POST /sales-partners/respondProposal — قبول/رد توسط خودِ همکار؛ فقط
   *  پیشنهادهای در انتظار (sent) قابل پاسخ‌اند */
  async respondProposal(user: AuthUser, dto: RespondProposalDto): Promise<{ status: string }> {
    const action = (dto.action ?? '').trim().toLowerCase();
    if (action !== 'accept' && action !== 'reject') {
      throw AppError.badRequest('پاسخ نامعتبر است.', 'INVALID_ACTION');
    }
    const row = await this.prisma.salesPartnerProposal.findUnique({ where: { id: dto.id } });
    if (!row || row.partnerId !== user.id) throw AppError.notFound('پیشنهاد یافت نشد.');
    if (row.status !== 'sent') {
      throw AppError.conflict('این پیشنهاد قبلاً پاسخ داده شده است.', 'ALREADY_ANSWERED');
    }
    const status = action === 'accept' ? 'accepted' : 'rejected';
    const updated = await this.prisma.salesPartnerProposal.update({
      where: { id: row.id },
      data: { status, respondedAt: new Date() },
      select: { status: true },
    });
    this.cache.invalidateTag(LIST_TAG);
    return { status: updated.status };
  }

  // ─── خصوصی‌ها ──────────────────────────────────────────────────────────

  /** پاک‌سازی ورودی تایپی + — trim، حذف خالی‌ها و تکراری‌ها، سقف‌ها */
  private cleanList(raw: string[], max: number, label: string): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw ?? []) {
      const v = String(item ?? '').trim().replace(/\s+/g, ' ');
      if (!v) continue;
      if (v.length > FIELD_MAX) {
        throw AppError.badRequest(`هر مورد از «${label}» حداکثر ${FIELD_MAX} نویسه است.`, 'FIELD_TOO_LONG');
      }
      const k = normalizeFa(v);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(v);
      if (out.length >= max) break;
    }
    return out;
  }

  /**
   * آمار شبکهٔ چند همکار با یک بسته‌کوئری — اعضا = ذخیره‌کنندگان کاتالوگ
   * (SavedCatalog)؛ عضو فعال = عضویی که حداقل یک استعلام (CatalogInquiry)
   * به این همکار زده باشد. جفت‌داده‌ها سقف محافظ دارند؛ جمعیت فعلی کوچک است.
   */
  private async networkStats(
    userIds: string[],
  ): Promise<Map<string, { followers: number; activeMembers: number; avatarUrl: string | null }>> {
    const out = new Map<string, { followers: number; activeMembers: number; avatarUrl: string | null }>();
    if (userIds.length === 0) return out;

    const [users, catalogs, avatars] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, userName: true },
      }),
      this.prisma.userCatalog.findMany({
        where: { userId: { in: userIds } },
        select: { id: true, userId: true },
      }),
      this.avatarMap(userIds),
    ]);
    const catalogByUser = new Map(catalogs.map((c) => [c.userId, c]));
    // نگاشت معکوس: catalogId → userId (برای یافتن صاحبِ هر جفت ذخیره)
    const userByCatalog = new Map(catalogs.map((c) => [c.id, c.userId]));
    const catalogIds = catalogs.map((c) => c.id);

    // شمارش دقیق اعضا per کاتالوگ (groupBy ارزان) + جفت‌ها برای تقاطع فعال‌ها
    const [counts, pairs, inquiries] = await Promise.all([
      catalogIds.length
        ? this.prisma.savedCatalog.groupBy({
            by: ['catalogId'],
            where: { catalogId: { in: catalogIds } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      catalogIds.length
        ? this.prisma.savedCatalog.findMany({
            where: { catalogId: { in: catalogIds } },
            select: { catalogId: true, userId: true },
            take: PAIRS_TAKE,
          })
        : Promise.resolve([] as { catalogId: string; userId: string }[]),
      this.prisma.catalogInquiry.findMany({
        where: { sellerId: { in: userIds } },
        select: { sellerId: true, buyerId: true },
        take: PAIRS_TAKE,
      }),
    ]);
    const countByCatalog = new Map(counts.map((c) => [c.catalogId, c._count._all]));

    // اعضای هر همکار (برای تقاطع با استعلام‌دهنده‌ها)
    const membersByUser = new Map<string, Set<string>>();
    for (const p of pairs) {
      const owner = userByCatalog.get(p.catalogId);
      if (!owner) continue;
      const set = membersByUser.get(owner) ?? new Set<string>();
      set.add(p.userId);
      membersByUser.set(owner, set);
    }
    // استعلام‌دهنده‌های متمایز هر همکار
    const inquirersByUser = new Map<string, Set<string>>();
    for (const q of inquiries) {
      const set = inquirersByUser.get(q.sellerId) ?? new Set<string>();
      set.add(q.buyerId);
      inquirersByUser.set(q.sellerId, set);
    }

    for (const u of users) {
      const catalog = catalogByUser.get(u.id);
      const followers = catalog ? (countByCatalog.get(catalog.id) ?? 0) : 0;
      const members = membersByUser.get(u.id) ?? new Set<string>();
      const inquirers = inquirersByUser.get(u.id) ?? new Set<string>();
      let activeMembers = 0;
      for (const buyer of inquirers) if (members.has(buyer)) activeMembers++;
      out.set(u.id, { followers, activeMembers, avatarUrl: avatars.get(u.id) ?? null });
    }
    return out;
  }

  /** اعضای شبکه برای نمایش روی پروفایل — فقط هویت تجاری (بدون تماس) */
  private async networkMembers(userId: string, take: number) {
    const catalog = await this.prisma.userCatalog.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!catalog) return { items: [] as NetworkMemberRowDto[] };

    const [count, rows] = await Promise.all([
      this.prisma.savedCatalog.count({ where: { catalogId: catalog.id } }),
      this.prisma.savedCatalog.findMany({
        where: { catalogId: catalog.id },
        orderBy: { createdAt: 'desc' },
        take,
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, cityId: true, isActive: true, profile: true },
          },
        },
      }),
    ]);
    const alive = rows.filter((r) => r.user.isActive);
    const cityNames = await this.cityNames(alive.map((r) => r.user.cityId));

    const items: NetworkMemberRowDto[] = alive.map((r) => {
      const biz = businessOf(r.user.profile);
      const personName = `${r.user.firstName} ${r.user.lastName}`.trim() || 'عضو شبکه';
      return {
        id: r.user.id,
        displayName: biz.companyName?.trim() || personName,
        personName,
        businessCategory: biz.businessCategory?.trim() || null,
        cityName: r.user.cityId != null ? (cityNames.get(r.user.cityId) ?? null) : null,
        memberSince: fmtDate(r.createdAt),
      };
    });
    return { count, items };
  }

  /** امتیاز نظرات تأییدشده — همان چیزی که کاتالوگ به‌عنوان فروشنده نشان می‌دهد */
  private async reviewSummary(userId: string): Promise<{ avg: number; count: number } | null> {
    const agg = await this.prisma.sellerReview.aggregate({
      where: { sellerId: userId, status: 'approved' },
      _avg: { rating: true },
      _count: { _all: true },
    });
    if (agg._count._all === 0) return null;
    return { avg: Math.round((agg._avg.rating ?? 0) * 10) / 10, count: agg._count._all };
  }

  /** تازه‌ترین آواتار هر کاربر — الگوی catalog/favorites */
  private async avatarMap(userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const files = await this.prisma.file.findMany({
      where: { relatedModel: 'User', relatedId: { in: userIds }, fieldKey: 'avatar' },
      orderBy: { createdAt: 'desc' },
      select: { relatedId: true, url: true, thumbUrl: true },
    });
    const map = new Map<string, string>();
    for (const f of files) {
      if (f.relatedId && !map.has(f.relatedId)) map.set(f.relatedId, f.thumbUrl ?? f.url);
    }
    return map;
  }

  /** نام شهرها — join سبک با سرویس مکان‌ها */
  private async cityNames(cityIds: Array<number | null>): Promise<Map<number, string>> {
    const ids = [...new Set(cityIds.filter((c): c is number => c != null))];
    if (ids.length === 0) return new Map();
    const names = await this.locations.getNames([], ids);
    return names.cities;
  }
}
