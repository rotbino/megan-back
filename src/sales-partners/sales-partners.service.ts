import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import { CacheService } from '../common/cache/cache.module';
import { AppError } from '../common/errors/app-error';
import { LocationsService } from '../locations/locations.service';
import { normalizeFa, tokenizeSearch } from '../common/search-fa';
import { TAXONOMY_V2_ROOTS } from '../admin/ads-report/taxonomy-v2';
import { SiteSettingsService } from '../site-settings/site-settings.service';
import { normSalesPartner } from '../site-settings/billing';
import type { AuthUser } from '../common/guards';
import type {
  AdminGrantV2Dto,
  AdminSetStatusV2Dto,
  AdminPartnerSettingsDto,
  CreatePartnerV2Dto,
  GetListDto,
  GetListV2Dto,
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

/** حداقل اعضای شبکه برای درج در لیست عمومی — v1 (موقت) هنوز همین ثابت را
 *  می‌خواند. v2 از تنظیمات ادمین می‌خواند: SiteSetting.data.salesPartner.
 *  minToList (پیش‌فرض ۰ از ۰۲-۰۱؛ قبلاً ۱۰ hardcode بود — خواستهٔ مالک:
 *  «محدودیت نمایش برو توی صفحه ادمین، پیش‌فرض صفر»). */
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

// ─── شکل‌های v2 (۳۱-۱۲ شب) — قرارداد فرانت بازطراحی‌شده ──────────────────

/** وضعیت همکار v2 — building: زیر آستانه؛ active: در لیست؛ paused: توقف خودخواسته؛ suspended: تعلیق ادمین */
export type PartnerStatusV2 = 'building' | 'active' | 'paused' | 'suspended';

/** تنظیمات همکاری از ادمین — همراه پاسخ‌های v2 برای نمایش پویا در فرانت */
export interface PartnerSettingsV2Dto {
  /** حداقل مشتری برای درج در لیست عمومی — ۰ = همه */
  minToList: number;
}

/** پروفایل کامل همکار — پنل خودش (getMineV2/createV2/updateV2/setMyStatusV2) */
export interface PartnerProfileV2Dto {
  /** حداقل مشتری برای فعال‌سازی/درج در لیست — از تنظیمات ادمین (۰۲-۰۱) */
  minToList: number;
  code: string;
  userName: string;
  name: string;
  avatarUrl: string | null;
  phone: string;
  provinceId: number;
  provinceName: string;
  cityId: number;
  cityName: string;
  categoryKey: string;
  categoryName: string;
  categoryIcon?: string;
  businessName: string;
  about: string;
  experienceYears: number;
  capabilities: string[];
  status: PartnerStatusV2;
  createdAt: string;
  activatedAt: string | null;
  extraCityIds: number[];
  extraCategoryKeys: string[];
  isCurrentUser: boolean;
}

/** مشتری شبکه — پنل همکار و ادمین؛ تلفن عمداً null (حریم خصوصی — چت آیمچ) */
export interface PartnerCustomerV2Dto {
  id: string;
  name: string;
  businessName: string | null;
  phone: string | null;
  cityName: string | null;
  joinedAt: string;
  source: 'referral' | 'save';
  active: boolean;
}

/** پیشنهاد همکاری دریافتی — صندوق همکار (getMyOffersV2) */
export interface PartnerOfferV2Dto {
  id: string;
  sellerUserName: string;
  sellerName: string;
  sellerAvatarUrl: string | null;
  sellerCityName: string | null;
  categoryName: string;
  message: string;
  commissionNote: string | null;
  status: 'new' | 'accepted' | 'declined';
  createdAt: string;
}

/** کارت همکار — لیست عمومی v2 */
export interface PartnerCardV2Dto {
  code: string;
  name: string;
  avatarUrl: string | null;
  provinceName: string;
  cityName: string;
  categoryName: string;
  businessName: string;
  networkCount: number;
  activeMembers: number;
  successCount: number;
  ratingAvg: number | null;
  ratingCount: number;
  experienceYears: number;
  isVerifiedIdentity: boolean;
  isCurrentUser?: boolean;
}

/** پروفایل عمومی کامل — صفحهٔ /sales-partners/{code}؛ بدون userName (حریم خصوصی) */
export interface PartnerPublicV2Dto extends PartnerCardV2Dto {
  categoryKey: string;
  categoryIcon?: string;
  about: string;
  capabilities: string[];
  createdAt: string;
  status: PartnerStatusV2;
  /** حداقل مشتری برای درج در لیست — از تنظیمات ادمین (۰۲-۰۱) */
  minToList: number;
  networkBreakdown: { label: string; count: number }[];
}

/** ردیف ادمین — با موبایل و مشتریان */
export interface AdminPartnerV2RowDto extends PartnerCardV2Dto {
  userName: string;
  phone: string;
  status: PartnerStatusV2;
  extraCityIds: number[];
  extraCategoryKeys: string[];
  customers: PartnerCustomerV2Dto[];
}

/** شکل حداقلی ردیف SalesPartnerProfile برای کمک‌متدهای v2 (سازگار ساختاری با Prisma) */
interface PartnerRowLike {
  userId: string;
  code: string | null;
  provinceId: number | null;
  cityId: number | null;
  categoryKey: string | null;
  categoryName: string | null;
  businessName: string | null;
  experienceYears: number | null;
  capabilities: string[] | null;
  paused: boolean | null;
  extraCityIds: number[] | null;
  extraCategoryKeys: string[] | null;
  activatedAt: Date | null;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
}

/** شکل حداقلی کاربرِ همکار برای کمک‌متدهای v2 */
interface PartnerUserLike {
  id: string;
  userName: string;
  firstName: string;
  lastName: string;
  isVerified: boolean;
  isActive: boolean;
  phone: string;
  avatarUrl: string | null;
}

@Injectable()
export class SalesPartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly locations: LocationsService,
    private readonly settings: SiteSettingsService,
  ) {}

  /** آستانهٔ فعال‌سازی/درج در لیست — از سند SiteSetting (کش ۱۵ثانیه‌ای سرویس
   *  تنظیمات)؛ ۰ تا ۱۰۰٬۰۰۰. پیش‌فرض ۰ (خواستهٔ مالک ۰۲-۰۱). */
  private async minToList(): Promise<number> {
    const cfg = await this.settings.getBilling().catch(() => null);
    return normSalesPartner(cfg?.salesPartner).minToList;
  }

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

  // ═══════════════════════════════════════════════════════════════════════
  // ─── v2 (۳۱-۱۲ شب) — بازطراحی سادهٔ مالک ────────────────────────────────
  //
  // واژگان و قواعد جدید (پیام مالک، ۳۱-۱۲ عصر):
  //  • «مشتری» به‌جای «عضو شبکه» — هر کاربری که پروفایل همکار را ذخیره
  //    کند یا با لینک دعوتش (?ref=کد) ثبت‌نام کند؛ قطع رابطه دوطرفه.
  //  • کد عمومی ۵ رقمی — انتهای لینک دعوت و آدرس پروفایل /sales-partners/{code}.
  //  • قاعدهٔ شروع متمرکز: فقط یک شهر + یک صنف (کلید ریشهٔ تاکسونومی v2)؛
  //    گسترش فقط با اعطای ادمین (extraCityIds / extraCategoryKeys).
  //  • آستانهٔ فعال‌سازی: ۱۰ مشتری → وضعیت active → درج در لیست عمومی.
  //  • وضعیت‌ها: building | active | paused (خودِ همکار) | suspended (ادمین).
  //  • پیشنهاد همکاری: فروشنده ← همکار با کد؛ پورسانتِ متن آزاد
  //    (commissionNote) — توافق نهایی مستقیم و بیرون از آیمچ.
  //
  // همگامی با v1: createV2 علاوه بر فیلدهای v2، specialties/cities/
  // description (متن آزاد v1) را هم قرینه می‌کند تا تا زمان تعویض کامل
  // فرانت، اندپوینت‌های v1 (getList/getProfile) هم درست کار کنند.
  // ═══════════════════════════════════════════════════════════════════════

  /** سقف ذخیرهٔ کاتالوگ/عضویت — هم‌قاعدهٔ catalog.service (SAVED_LIMIT) */
  private static readonly SAVE_LIMIT = 200;
  /** پنجرهٔ «فعال در ۳۰ روز اخیر» برای مشتریان شبکه */
  private static readonly ACTIVE_WINDOW_MS = 30 * 86_400_000;

  /** حداقل فاصلهٔ کد عمومی — بازهٔ ۷۰۰۰۱..۹۹۹۹۹ مثل دموی مالک */
  private static readonly CODE_MIN = 70_001;
  private static readonly CODE_MAX = 99_999;

  /** ریشهٔ تاکسونومی v2 — { key, name, icon }؛ null = کلید نامعتبر */
  private taxonRootOf(key: string | null | undefined): { key: string; name: string; icon?: string } | null {
    if (!key) return null;
    return TAXONOMY_V2_ROOTS.find((r) => r.key === key) ?? null;
  }

  /** وضعیت محاسبه‌شدهٔ همکار از روی رکورد و شمار مشتریان — آستانه از ادمین */
  private statusOf(row: PartnerRowLike, followers: number, minToList: number): PartnerStatusV2 {
    if (!row.isActive) return 'suspended';
    if (row.paused === true) return 'paused';
    return followers >= minToList ? 'active' : 'building';
  }

  /** کد عمومی — ساخت تنبل برای رکوردهای v1 (بدون کد) با چک یکتایی در سرویس */
  private async ensureCode(row: PartnerRowLike): Promise<string> {
    if (row.code) return row.code;
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = String(
        SalesPartnersService.CODE_MIN +
          Math.floor(Math.random() * (SalesPartnersService.CODE_MAX - SalesPartnersService.CODE_MIN)),
      );
      const taken = await this.prisma.salesPartnerProfile.findFirst({
        where: { code: candidate },
        select: { id: true },
      });
      if (taken) continue;
      await this.prisma.salesPartnerProfile
        .update({ where: { userId: row.userId }, data: { code: candidate } })
        .catch(() => undefined);
      return candidate;
    }
    throw AppError.conflict('ساخت کد همکاری ناموفق بود — دوباره تلاش کنید.', 'CODE_GEN_FAILED');
  }

  /** مهر فعال‌سازی — عبور از آستانه / بازگشت زیر آستانه (فقط گزارشی) */
  private async syncActivation(row: PartnerRowLike, followers: number, minToList: number): Promise<void> {
    const crossing = followers >= minToList;
    const patch =
      crossing && !row.activatedAt && row.isActive && row.paused !== true
        ? { activatedAt: new Date() }
        : !crossing && row.activatedAt
          ? { activatedAt: null }
          : null;
    if (!patch) return;
    await this.prisma.salesPartnerProfile
      .update({ where: { userId: row.userId }, data: patch })
      .catch(() => undefined);
  }

  /** DTO کامل پروفایل همکار (پنل خودش) — نام‌ها join، آواتار از File */
  private async toProfileDto(
    row: PartnerRowLike,
    user: PartnerUserLike,
    followers: number,
    minToList: number,
  ): Promise<PartnerProfileV2Dto> {
    const [code, locs, avatar] = await Promise.all([
      this.ensureCode(row),
      this.locations
        .getNames(row.provinceId ? [row.provinceId] : [], row.cityId ? [row.cityId] : [])
        .catch(() => ({ provinces: new Map<number, string>(), cities: new Map<number, string>() })),
      this.avatarMap([user.id]).then((m) => m.get(user.id) ?? user.avatarUrl ?? null),
    ]);
    const taxon = this.taxonRootOf(row.categoryKey);
    return {
      minToList,
      code,
      userName: user.userName,
      name: `${user.firstName} ${user.lastName}`.trim() || user.userName,
      avatarUrl: avatar,
      phone: user.phone,
      provinceId: row.provinceId ?? 0,
      provinceName: row.provinceId ? (locs.provinces.get(row.provinceId) ?? '') : '',
      cityId: row.cityId ?? 0,
      cityName: row.cityId ? (locs.cities.get(row.cityId) ?? '') : '',
      categoryKey: row.categoryKey ?? '',
      categoryName: row.categoryName ?? taxon?.name ?? '',
      categoryIcon: taxon?.icon,
      businessName: row.businessName?.trim() || '',
      about: row.description?.trim() || '',
      experienceYears: row.experienceYears ?? 0,
      capabilities: row.capabilities ?? [],
      status: this.statusOf(row, followers, minToList),
      createdAt: fmtDate(row.createdAt),
      activatedAt: row.activatedAt ? fmtDate(row.activatedAt) : null,
      extraCityIds: row.extraCityIds ?? [],
      extraCategoryKeys: row.extraCategoryKeys ?? [],
      isCurrentUser: true,
    };
  }

  /** رکورد + کاربر من — null یعنی «ثبت‌نام همکاری نکرده» (آنبوردینگ فرانت) */
  private async myRow(userId: string): Promise<{ row: PartnerRowLike; user: PartnerUserLike } | null> {
    const row = await this.prisma.salesPartnerProfile.findUnique({ where: { userId } });
    if (!row) return null;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        userName: true,
        firstName: true,
        lastName: true,
        isVerified: true,
        isActive: true,
        phone: true,
        avatarUrl: true,
      },
    });
    if (!user) return null;
    return { row, user };
  }

  /** POST /sales-partners/getMineV2 — پروفایل همکاری من؛ null = آنبوردینگ.
   *  رکوردهای v1ِ بدون categoryKey («ناقص v2») هم null برمی‌گردند تا ویزارد
   *  ثبت‌نام دوباره نشان داده شود و createV2 ساختار را کامل کند. */
  async getMineV2(user: AuthUser): Promise<{ profile: PartnerProfileV2Dto | null }> {
    const mine = await this.myRow(user.id);
    if (!mine || !mine.row.categoryKey) return { profile: null };
    const [st, minToList] = await Promise.all([
      this.networkStats([user.id]).then((m) => m.get(user.id)!),
      this.minToList(),
    ]);
    await this.syncActivation(mine.row, st.followers, minToList);
    const profile = await this.toProfileDto(mine.row, mine.user, st.followers, minToList);
    return { profile };
  }

  /** POST /sales-partners/createV2 — ثبت‌نام/تکمیل همکاری؛ upsert (فاز ماک هم
   *  همین را می‌کرد). شهر/صنف ساخت‌یافته + قرینهٔ فیلدهای آزاد v1. */
  async createV2(user: AuthUser, dto: CreatePartnerV2Dto): Promise<{ profile: PartnerProfileV2Dto }> {
    const taxon = this.taxonRootOf(dto.categoryKey);
    if (!taxon) {
      throw AppError.badRequest('صنف تخصصی انتخاب‌شده معتبر نیست.', 'INVALID_CATEGORY');
    }
    const locs = await this.locations.getNames(
      dto.provinceId ? [dto.provinceId] : [],
      dto.cityId ? [dto.cityId] : [],
    );
    const provinceName = dto.provinceId ? (locs.provinces.get(dto.provinceId) ?? '') : '';
    const cityName = dto.cityId ? (locs.cities.get(dto.cityId) ?? '') : '';
    if (!provinceName || !cityName) {
      throw AppError.badRequest('استان یا شهر انتخاب‌شده معتبر نیست.', 'INVALID_LOCATION');
    }

    const capabilities = (dto.capabilities ?? []).map((c) => String(c).trim()).filter(Boolean).slice(0, 12);
    const about = dto.about.trim();
    const businessName = dto.businessName.trim();

    const data = {
      provinceId: dto.provinceId,
      cityId: dto.cityId,
      categoryKey: taxon.key,
      categoryName: taxon.name,
      businessName,
      description: about,
      experienceYears: dto.experienceYears ?? 0,
      capabilities,
      paused: false,
      // قرینهٔ v1 — تا زمان تعویض کامل فرانت، v1 هم درست نشان بدهد
      specialties: [taxon.name],
      cities: [cityName],
    };

    await this.prisma.salesPartnerProfile.upsert({
      where: { userId: user.id },
      update: { ...data, isActive: true, updatedAt: new Date() },
      create: { userId: user.id, ...data },
    });
    this.cache.invalidateTag(LIST_TAG);

    const profile = await this.getMineV2(user).then((r) => r.profile);
    if (!profile) throw AppError.conflict('ثبت‌نام همکاری ناموفق بود — دوباره تلاش کنید.', 'CREATE_FAILED');
    return { profile };
  }

  /** POST /sales-partners/updateV2 — ویرایش بخش‌های آزاد (شهر/صنف با ادمین) */
  async updateV2(user: AuthUser, dto: UpdatePartnerV2Dto): Promise<{ profile: PartnerProfileV2Dto }> {
    const mine = await this.myRow(user.id);
    if (!mine || !mine.row.categoryKey) {
      throw AppError.notFound('ابتدا ثبت‌نام همکاری را کامل کنید.');
    }
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.businessName !== undefined) patch.businessName = dto.businessName.trim();
    if (dto.about !== undefined) patch.description = dto.about.trim();
    if (dto.experienceYears !== undefined) patch.experienceYears = dto.experienceYears;
    if (dto.capabilities !== undefined) {
      patch.capabilities = dto.capabilities.map((c) => String(c).trim()).filter(Boolean).slice(0, 12);
    }
    await this.prisma.salesPartnerProfile.update({ where: { userId: user.id }, data: patch });
    this.cache.invalidateTag(LIST_TAG);

    const profile = await this.getMineV2(user).then((r) => r.profile);
    if (!profile) throw AppError.notFound('پروفایل همکاری یافت نشد.');
    return { profile };
  }

  /** POST /sales-partners/setMyStatusV2 — توقف/ادامهٔ موقت نمایش در لیست */
  async setMyStatusV2(user: AuthUser, dto: SetMyStatusV2Dto): Promise<{ profile: PartnerProfileV2Dto }> {
    const status = (dto.status ?? '').trim().toLowerCase();
    if (status !== 'active' && status !== 'paused') {
      throw AppError.badRequest('وضعیت نامعتبر است.', 'INVALID_STATUS');
    }
    const mine = await this.myRow(user.id);
    if (!mine || !mine.row.categoryKey) {
      throw AppError.notFound('ابتدا ثبت‌نام همکاری را کامل کنید.');
    }
    await this.prisma.salesPartnerProfile.update({
      where: { userId: user.id },
      data: { paused: status === 'paused', updatedAt: new Date() },
    });
    this.cache.invalidateTag(LIST_TAG);
    const profile = await this.getMineV2(user).then((r) => r.profile);
    if (!profile) throw AppError.notFound('پروفایل همکاری یافت نشد.');
    return { profile };
  }

  /** ردیف‌های کامل مشتریانِ یک همکار — ذخیره‌کنندگان کاتالوگ او + متادیتا.
   *  حریم خصوصی (هم‌قاعدهٔ پروفایل عمومی v1): شماره تماس هرگز برنمی‌گردد —
   *  ارتباط از مسیر چت آیمچ؛ نام/کسب‌وکار/شهر/زمان عضویت کافی است. */
  private async customerRows(
    partnerId: string,
  ): Promise<{
    items: PartnerCustomerV2Dto[];
    activeSet: Set<string>;
  }> {
    const catalog = await this.prisma.userCatalog.findUnique({
      where: { userId: partnerId },
      select: { id: true },
    });
    if (!catalog) return { items: [], activeSet: new Set() };

    const rows = await this.prisma.savedCatalog.findMany({
      where: { catalogId: catalog.id },
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            cityId: true,
            isActive: true,
            profile: true,
          },
        },
      },
    });
    const alive = rows.filter((r) => r.user.isActive);

    const cutoff = new Date(Date.now() - SalesPartnersService.ACTIVE_WINDOW_MS);
    const memberIds = alive.map((r) => r.user.id);
    const inquiries = memberIds.length
      ? await this.prisma.catalogInquiry.findMany({
          where: { sellerId: partnerId, buyerId: { in: memberIds }, createdAt: { gte: cutoff } },
          select: { buyerId: true },
          take: PAIRS_TAKE,
        })
      : [];
    const activeSet = new Set(inquiries.map((q) => q.buyerId));

    const cityNames = await this.cityNames(alive.map((r) => r.user.cityId));
    const items: PartnerCustomerV2Dto[] = alive.map((r) => {
      const biz = businessOf(r.user.profile);
      return {
        id: r.user.id,
        name: `${r.user.firstName} ${r.user.lastName}`.trim() || 'مشتری آیمچ',
        businessName: biz.companyName?.trim() || null,
        phone: null, // حریم خصوصی — تماس از مسیر چت آیمچ
        cityName: r.user.cityId != null ? (cityNames.get(r.user.cityId) ?? null) : null,
        joinedAt: fmtDate(r.createdAt),
        source: r.viaRef === true ? 'referral' : 'save',
        active: activeSet.has(r.user.id),
      };
    });
    return { items, activeSet };
  }

  /** POST /sales-partners/getMyCustomersV2 — شبکهٔ مشتریان من */
  async getMyCustomersV2(user: AuthUser): Promise<{ items: PartnerCustomerV2Dto[] }> {
    const { items } = await this.customerRows(user.id);
    return { items };
  }

  /** POST /sales-partners/removeMyCustomerV2 — قطع رابطه توسط همکار؛ مشتری
   *  هر وقت بخواهد با «حذف ذخیره» (toggleSave) برمی‌گردد — دوطرفه مثل خواستهٔ مالک */
  async removeMyCustomerV2(user: AuthUser, dto: RemoveCustomerV2Dto): Promise<{ items: PartnerCustomerV2Dto[] }> {
    const catalog = await this.prisma.userCatalog.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (catalog) {
      const existing = await this.prisma.savedCatalog.findUnique({
        where: { userId_catalogId: { userId: dto.customerId, catalogId: catalog.id } },
        select: { id: true },
      });
      if (existing) {
        await this.prisma.savedCatalog.delete({ where: { id: existing.id } });
        this.cache.invalidateTag(LIST_TAG);
      }
    }
    const { items } = await this.customerRows(user.id);
    return { items };
  }

  /** POST /sales-partners/getMyOffersV2 — صندوق پیشنهادهای همکاری (دریافتی).
   *  نگاشت: sent→new / accepted→accepted / rejected→declined؛ پورسانت عددی v1
   *  به متن ترجمه می‌شود تا یک شکل نمایشی داشته باشد. */
  async getMyOffersV2(user: AuthUser): Promise<{ items: PartnerOfferV2Dto[] }> {
    const rows = await this.prisma.salesPartnerProposal.findMany({
      where: { partnerId: user.id },
      orderBy: { createdAt: 'desc' },
      take: PROPOSALS_TAKE,
      include: {
        seller: {
          select: { id: true, userName: true, firstName: true, lastName: true, cityId: true, profile: true },
        },
      },
    });
    const [avatars, cityNames] = await Promise.all([
      this.avatarMap(rows.map((r) => r.seller.id)),
      this.cityNames(rows.map((r) => r.seller.cityId)),
    ]);
    const items: PartnerOfferV2Dto[] = rows.map((r) => {
      const biz = businessOf(r.seller.profile);
      const commissionNote =
        r.commissionNote?.trim() ||
        (r.commission != null ? `پورسانت پیشنهادی: ${r.commission}٪ — نهایی با توافق` : null);
      return {
        id: r.id,
        sellerUserName: r.seller.userName,
        sellerName: `${r.seller.firstName} ${r.seller.lastName}`.trim() || r.seller.userName,
        sellerAvatarUrl: avatars.get(r.seller.id) ?? null,
        sellerCityName: r.seller.cityId != null ? (cityNames.get(r.seller.cityId) ?? null) : null,
        categoryName: r.subject?.trim() || '',
        message: r.message,
        commissionNote,
        status: r.status === 'accepted' ? 'accepted' : r.status === 'rejected' ? 'declined' : 'new',
        createdAt: fmtDate(r.createdAt),
      };
    });
    return { items };
  }

  /** POST /sales-partners/sendOfferV2 — فروشنده ← همکار با «کد» + پورسانت متنی.
   *  همان قواعد v1: خود-پیشنهاد ممنوع، فقط همکار فعال، ضدتکرار در انتظار. */
  async sendOfferV2(user: AuthUser, dto: SendOfferV2Dto): Promise<{ ok: true }> {
    const message = (dto.message ?? '').trim();
    if (message.length < 10) {
      throw AppError.badRequest('متن پیشنهاد کوتاه است؛ شرایط همکاری را بنویسید.', 'MESSAGE_TOO_SHORT');
    }
    const code = (dto.partnerCode ?? '').trim();
    // کد روی پروفایل است — اول پروفایل، بعد کاربر (نه برعکس)
    const partnerProfile = code
      ? await this.prisma.salesPartnerProfile.findFirst({
          where: { code },
          select: { userId: true, isActive: true },
        })
      : null;
    if (!partnerProfile) throw AppError.notFound('همکار فروش یافت نشد.');
    const matched = await this.prisma.user.findUnique({
      where: { id: partnerProfile.userId },
      select: { id: true, isActive: true },
    });
    if (!matched) throw AppError.notFound('همکار فروش یافت نشد.');
    if (matched.id === user.id) {
      throw AppError.badRequest('به خودتان پیشنهاد همکاری نمی‌توانید بدهید.', 'SELF_PROPOSAL');
    }
    if (!partnerProfile.isActive || !matched.isActive) {
      throw AppError.notFound('این کاربر هنوز همکار فروش نشده است.');
    }

    const pending = await this.prisma.salesPartnerProposal.findFirst({
      where: { sellerId: user.id, partnerId: matched.id, status: 'sent' },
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
        partnerId: matched.id,
        message,
        subject: (dto.categoryName ?? '')?.toString().trim() || null,
        commissionNote: (dto.commissionNote ?? '')?.toString().trim() || null,
      },
    });
    this.cache.invalidateTag(LIST_TAG);
    return { ok: true };
  }

  /** POST /sales-partners/savePartner — ذخیرهٔ پروفایل همکار = عضویت در
   *  شبکهٔ مشتریان او (toggle). هم‌مفهوم با catalog/toggleSave ولی با کد؛
   *  کاتالوگِ همکارِ بی‌ردیف همین‌جا ساخته می‌شود (لنگر ذخیره‌شده‌ها). */
  async savePartner(user: AuthUser, dto: PartnerCodeDto): Promise<{ saved: boolean }> {
    const code = (dto.code ?? '').trim();
    const partner = await this.prisma.salesPartnerProfile.findFirst({
      where: { code },
      select: { userId: true },
    });
    if (!partner) throw AppError.notFound('همکار فروش یافت نشد.');
    if (partner.userId === user.id) {
      throw AppError.badRequest('این پروفایل خودِ شماست — ذخیره‌اش لازم نیست.', 'OWN_PROFILE');
    }
    const catalog =
      (await this.prisma.userCatalog.findUnique({
        where: { userId: partner.userId },
        select: { id: true },
      })) ??
      (await this.prisma.userCatalog.create({ data: { userId: partner.userId }, select: { id: true } }));

    const existing = await this.prisma.savedCatalog.findUnique({
      where: { userId_catalogId: { userId: user.id, catalogId: catalog.id } },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.savedCatalog.delete({ where: { id: existing.id } });
      this.cache.invalidateTag(LIST_TAG);
      return { saved: false };
    }
    const count = await this.prisma.savedCatalog.count({ where: { userId: user.id } });
    if (count >= SalesPartnersService.SAVE_LIMIT) {
      throw AppError.badRequest(
        `حداکثر ${SalesPartnersService.SAVE_LIMIT} کاتالوگ قابل ذخیره است — ابتدا برخی را حذف کنید.`,
        'SAVED_CATALOGS_FULL',
      );
    }
    await this.prisma.savedCatalog.create({ data: { userId: user.id, catalogId: catalog.id, viaRef: false } });
    this.cache.invalidateTag(LIST_TAG);
    return { saved: true };
  }

  /** POST /sales-partners/isSavedPartner — آیا من مشتری این همکار هستم؟ */
  async isSavedPartner(user: AuthUser, dto: PartnerCodeDto): Promise<{ saved: boolean }> {
    const code = (dto.code ?? '').trim();
    const partner = await this.prisma.salesPartnerProfile.findFirst({
      where: { code },
      select: { userId: true },
    });
    if (!partner) return { saved: false };
    const catalog = await this.prisma.userCatalog.findUnique({
      where: { userId: partner.userId },
      select: { id: true },
    });
    if (!catalog) return { saved: false };
    const row = await this.prisma.savedCatalog.findUnique({
      where: { userId_catalogId: { userId: user.id, catalogId: catalog.id } },
      select: { id: true },
    });
    return { saved: row != null };
  }

  /** POST /sales-partners/claimReferral — ثبت‌نام با لینک دعوت (?ref=کد) =
   *  ذخیرهٔ خودکار پروفایل همکار = مشتری او (خواستهٔ مالک ۲۷-۱۲).
   *  idempotent — فرانت بلافاصله پس از ثبت‌نام صدا می‌زند. */
  async claimReferral(user: AuthUser, dto: PartnerCodeDto): Promise<{ ok: true }> {
    const code = (dto.code ?? '').trim();
    const partner = await this.prisma.salesPartnerProfile.findFirst({
      where: { code },
      select: { userId: true },
    });
    if (!partner || partner.userId === user.id) return { ok: true };

    const catalog =
      (await this.prisma.userCatalog.findUnique({
        where: { userId: partner.userId },
        select: { id: true },
      })) ??
      (await this.prisma.userCatalog.create({ data: { userId: partner.userId }, select: { id: true } }));

    const existing = await this.prisma.savedCatalog.findUnique({
      where: { userId_catalogId: { userId: user.id, catalogId: catalog.id } },
      select: { id: true },
    });
    if (!existing) {
      await this.prisma.savedCatalog.create({
        data: { userId: user.id, catalogId: catalog.id, viaRef: true },
      });
      this.cache.invalidateTag(LIST_TAG);
    }
    return { ok: true };
  }

  /** کارت عمومی v2 از روی رکورد + آمار — مشترکِ لیست/پروفایل/ادمین */
  private async cardOf(
    row: PartnerRowLike,
    user: PartnerUserLike,
    extras: {
      followers: number;
      activeMembers: number;
      successCount: number;
      review: { avg: number; count: number } | null;
      avatarUrl: string | null;
    },
  ): Promise<PartnerCardV2Dto> {
    const [code, locs] = await Promise.all([
      this.ensureCode(row),
      this.locations
        .getNames(row.provinceId ? [row.provinceId] : [], row.cityId ? [row.cityId] : [])
        .catch(() => ({ provinces: new Map<number, string>(), cities: new Map<number, string>() })),
    ]);
    const taxon = this.taxonRootOf(row.categoryKey);
    return {
      code,
      name: `${user.firstName} ${user.lastName}`.trim() || user.userName,
      avatarUrl: extras.avatarUrl,
      provinceName: row.provinceId ? (locs.provinces.get(row.provinceId) ?? '') : '',
      cityName: row.cityId ? (locs.cities.get(row.cityId) ?? '') : '',
      categoryName: row.categoryName ?? taxon?.name ?? '',
      businessName: row.businessName?.trim() || '',
      networkCount: extras.followers,
      activeMembers: extras.activeMembers,
      successCount: extras.successCount,
      ratingAvg: extras.review?.avg ?? null,
      ratingCount: extras.review?.count ?? 0,
      experienceYears: row.experienceYears ?? 0,
      isVerifiedIdentity: user.isVerified,
    };
  }

  /** POST /sales-partners/getListV2 — لیست عمومی؛ فقط «فعال»‌ها (آستانه از
   *  تنظیمات ادمین — پیش‌فرض ۰ یعنی همهٔ ثبت‌نام‌شده‌ها + بدون توقف + بدون
   *  تعلیق). فیلتر با نام استان/صنف (فرانت v2 نام می‌فرستد) + جستجوی توکنی
   *  همان موتور + سورت شبکه/امتیاز/تازه. */
  async getListV2(dto: GetListV2Dto, viewer: AuthUser | null): Promise<{ items: PartnerCardV2Dto[] }> {
    const q = (dto.q ?? '').trim();
    const sort = (dto.sort ?? 'network').trim().toLowerCase();
    const provinceName = (dto.provinceName ?? '').trim();
    const categoryName = (dto.categoryName ?? '').trim();

    const key = `sp:v2list:${normalizeFa(q)}|${normalizeFa(provinceName)}|${normalizeFa(categoryName)}|${sort}`;
    const items = await this.cache.wrap(key, { ttlMs: LIST_TTL_MS, tags: [LIST_TAG] }, () =>
      this.buildListV2(q, provinceName, categoryName, sort),
    );

    // نشان «خودم» — بیرون از کش؛ فقط برای بازدیدکنندهٔ واردشده
    if (viewer) {
      const mine = await this.prisma.salesPartnerProfile.findUnique({
        where: { userId: viewer.id },
        select: { code: true },
      });
      if (mine?.code) {
        for (const it of items) {
          if (it.code === mine.code) it.isCurrentUser = true;
        }
      }
    }
    return { items };
  }

  private async buildListV2(
    q: string,
    provinceName: string,
    categoryName: string,
    sort: string,
  ): Promise<PartnerCardV2Dto[]> {
    const minToList = await this.minToList();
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
            phone: true,
            avatarUrl: true,
          },
        },
      },
      take: 2_000,
    });
    // فقط فعال‌ها: بدون توقف خودخواسته، شبکه ≥ آستانه، v2-کامل
    const candidates = rows.filter(
      (r) =>
        r.user.isActive &&
        r.categoryKey != null &&
        r.paused !== true &&
        r.code != null, // رکوردهای v1ِ بدون کد در لیست v2 نیستند (با userName از v1 می‌آمدند)
    );

    const stats = await this.networkStats(candidates.map((r) => r.user.id));
    const [avatars, acceptedCounts] = await Promise.all([
      this.avatarMap(candidates.map((r) => r.user.id)),
      this.prisma.salesPartnerProposal.groupBy({
        by: ['partnerId'],
        where: { partnerId: { in: candidates.map((r) => r.user.id) }, status: 'accepted' },
        _count: { _all: true },
      }),
    ]);
    const acceptedMap = new Map(acceptedCounts.map((c) => [c.partnerId, c._count._all]));

    const cards: PartnerCardV2Dto[] = [];
    for (const r of candidates) {
      const st = stats.get(r.user.id);
      if (!st || st.followers < minToList) continue; // هنوز «در حال ساخت شبکه»
      const review = await this.reviewSummary(r.user.id);
      cards.push(
        await this.cardOf(r, r.user, {
          followers: st.followers,
          activeMembers: st.activeMembers,
          successCount: acceptedMap.get(r.user.id) ?? 0,
          review,
          avatarUrl: st.avatarUrl,
        }),
      );
    }

    let matched = cards;
    if (provinceName) {
      matched = matched.filter((c) => normalizeFa(c.provinceName) === normalizeFa(provinceName));
    }
    if (categoryName) {
      matched = matched.filter(
        (c) => normalizeFa(c.categoryName) === normalizeFa(categoryName) || normalizeFa(c.businessName) === normalizeFa(categoryName),
      );
    }
    const tokens = tokenizeSearch(q);
    if (tokens.length > 0) {
      const hay = (c: PartnerCardV2Dto) =>
        [c.name, c.businessName, c.cityName, c.provinceName, c.categoryName].filter(Boolean);
      const and = matched.filter((c) => tokens.every((t) => hay(c).some((f) => normalizeFa(f).includes(t))));
      matched = and.length > 0 ? and : matched.filter((c) => tokens.some((t) => hay(c).some((f) => normalizeFa(f).includes(t))));
    }

    if (sort === 'rating') {
      matched.sort((a, b) => (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0) || b.networkCount - a.networkCount);
    } else if (sort === 'newest') {
      matched.sort((a, b) => a.code.localeCompare(b.code)); // پایدار؛ createdAt در card نیست — ترتیب کش کافی است
    } else {
      matched.sort((a, b) => b.networkCount - a.networkCount || a.name.localeCompare(b.name));
    }
    return matched;
  }

  /** POST /sales-partners/getPublicV2 — پروفایل عمومی با کد؛ لینک مستقیم
   *  حالت building/paused را هم نشان می‌دهد (مثل v1). userName عمداً
   *  برنمی‌گردد (حریم خصوصی) — فقط خودِ همکار از پنلش آن را می‌بیند. */
  async getPublicV2(dto: PartnerCodeDto, viewer: AuthUser | null): Promise<PartnerPublicV2Dto | null> {
    const code = (dto.code ?? '').trim();
    if (!code) return null;
    const row = await this.prisma.salesPartnerProfile.findFirst({
      where: { code },
      include: {
        user: {
          select: {
            id: true,
            userName: true,
            firstName: true,
            lastName: true,
            isVerified: true,
            isActive: true,
            phone: true,
            avatarUrl: true,
          },
        },
      },
    });
    if (!row || !row.user.isActive) return null;

    const [st, members, review, acceptedProposals, taxon, locs, avatar, minToList] = await Promise.all([
      this.networkStats([row.user.id]).then((m) => m.get(row.user.id)!),
      this.customerRows(row.user.id),
      this.reviewSummary(row.user.id),
      this.prisma.salesPartnerProposal.count({ where: { partnerId: row.user.id, status: 'accepted' } }),
      Promise.resolve(this.taxonRootOf(row.categoryKey)),
      this.locations
        .getNames(row.provinceId ? [row.provinceId] : [], row.cityId ? [row.cityId] : [])
        .catch(() => ({ provinces: new Map<number, string>(), cities: new Map<number, string>() })),
      this.avatarMap([row.user.id]).then((m) => m.get(row.user.id) ?? row.user.avatarUrl ?? null),
      this.minToList(),
    ]);

    // تفکیک شبکه بر اساس صنف کسب‌وکار مشتریان (الگوی دموی مالک)
    const breakdownMap = new Map<string, number>();
    for (const c of members.items) {
      const label = c.businessName?.trim() || 'سایر کسب‌وکارها';
      breakdownMap.set(label, (breakdownMap.get(label) ?? 0) + 1);
    }
    const networkBreakdown = Array.from(breakdownMap, ([label, count]) => ({ label, count })).sort(
      (a, b) => b.count - a.count,
    );

    const card = await this.cardOf(row, row.user, {
      followers: st.followers,
      activeMembers: st.activeMembers,
      successCount: acceptedProposals,
      review,
      avatarUrl: avatar,
    });

    const isCurrentUser = viewer ? viewer.id === row.user.id : false;
    const profile: PartnerPublicV2Dto = {
      ...card,
      isCurrentUser,
      categoryKey: row.categoryKey ?? '',
      categoryIcon: taxon?.icon,
      about: row.description?.trim() || '',
      capabilities: row.capabilities ?? [],
      createdAt: fmtDate(row.createdAt),
      status: this.statusOf(row, st.followers, minToList),
      minToList,
      networkBreakdown,
    };
    return profile;
  }

  // ─── ادمین v2 — /admin/sales-partners (توکن ادمین، نه کاربر) ─────────────

  /** POST /sales-partners/adminGetPartners — همهٔ همکاران با هر وضعیت +
   *  موبایل (ادمین می‌بیند) + مشتریان + اعطاها + تنظیمات نمایش (minToList). */
  async adminGetPartnersV2(): Promise<{
    items: AdminPartnerV2RowDto[];
    settings: PartnerSettingsV2Dto;
  }> {
    const minToList = await this.minToList();
    const rows = await this.prisma.salesPartnerProfile.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        user: {
          select: {
            id: true,
            userName: true,
            firstName: true,
            lastName: true,
            isVerified: true,
            isActive: true,
            phone: true,
            avatarUrl: true,
          },
        },
      },
    });

    const items: AdminPartnerV2RowDto[] = [];
    for (const r of rows) {
      const [st, customers, review, accepted, locs, avatar, code] = await Promise.all([
        this.networkStats([r.user.id]).then((m) => m.get(r.user.id)!),
        this.customerRows(r.user.id),
        this.reviewSummary(r.user.id),
        this.prisma.salesPartnerProposal.count({ where: { partnerId: r.user.id, status: 'accepted' } }),
        this.locations
          .getNames(r.provinceId ? [r.provinceId] : [], r.cityId ? [r.cityId] : [])
          .catch(() => ({ provinces: new Map<number, string>(), cities: new Map<number, string>() })),
        this.avatarMap([r.user.id]).then((m) => m.get(r.user.id) ?? r.user.avatarUrl ?? null),
        this.ensureCode(r),
      ]);
      const taxon = this.taxonRootOf(r.categoryKey);
      items.push({
        code,
        userName: r.user.userName,
        name: `${r.user.firstName} ${r.user.lastName}`.trim() || r.user.userName,
        avatarUrl: avatar,
        provinceName: r.provinceId ? (locs.provinces.get(r.provinceId) ?? '') : '',
        cityName: r.cityId ? (locs.cities.get(r.cityId) ?? '') : '',
        categoryName: r.categoryName ?? taxon?.name ?? '',
        businessName: r.businessName?.trim() || '',
        networkCount: st.followers,
        activeMembers: st.activeMembers,
        successCount: accepted,
        ratingAvg: review?.avg ?? null,
        ratingCount: review?.count ?? 0,
        experienceYears: r.experienceYears ?? 0,
        isVerifiedIdentity: r.user.isVerified,
        phone: r.user.phone,
        status: this.statusOf(r, st.followers, minToList),
        extraCityIds: r.extraCityIds ?? [],
        extraCategoryKeys: r.extraCategoryKeys ?? [],
        customers: customers.items,
      });
    }
    return { items, settings: { minToList } };
  }

  /** POST /sales-partners/adminSetPartnerSettings — حداقل مشتری برای درج در
   *  لیست عمومی (خواستهٔ مالک ۰۲-۰۱: از کد به پنل ادمین؛ پیش‌فرض ۰). فقط
   *  کلید salesPartner سند SiteSetting لمس می‌شود — بقیهٔ پیکربندی صورتحساب
   *  دست‌نخورده می‌ماند؛ کش لیست ۶۰ثانیه‌ای هم‌زمان بیات می‌شود. */
  async adminSetPartnerSettingsV2(
    adminId: string,
    dto: AdminPartnerSettingsDto,
  ): Promise<{ ok: true; settings: PartnerSettingsV2Dto }> {
    const cur = await this.settings.getBilling();
    const salesPartner = normSalesPartner({ minToList: dto.minToList });
    await this.settings.updateBilling({ ...cur, salesPartner }, adminId);
    this.cache.invalidateTag(LIST_TAG);
    return { ok: true, settings: salesPartner };
  }

  /** POST /sales-partners/adminSetPartnerStatus — تعلیق/رفع تعلیق (حذف نرم) */
  async adminSetPartnerStatusV2(dto: AdminSetStatusV2Dto): Promise<{ ok: true }> {
    const status = (dto.status ?? '').trim().toLowerCase();
    if (status !== 'active' && status !== 'suspended') {
      throw AppError.badRequest('وضعیت نامعتبر است.', 'INVALID_STATUS');
    }
    const row = await this.prisma.salesPartnerProfile.findFirst({
      where: { code: (dto.code ?? '').trim() },
      select: { userId: true },
    });
    if (!row) throw AppError.notFound('همکار فروش یافت نشد.');
    await this.prisma.salesPartnerProfile.update({
      where: { userId: row.userId },
      data: { isActive: status === 'active', updatedAt: new Date() },
    });
    this.cache.invalidateTag(LIST_TAG);
    return { ok: true };
  }

  /** POST /sales-partners/adminGrant — اعطای صنف/شهر بیشتر (پاداش رشد).
   *  نام‌های تازه به آرایه‌های آزاد v1 هم قرینه می‌شوند (جستجوی v1). */
  async adminGrantV2(dto: AdminGrantV2Dto): Promise<{ ok: true }> {
    const row = await this.prisma.salesPartnerProfile.findFirst({
      where: { code: (dto.code ?? '').trim() },
    });
    if (!row) throw AppError.notFound('همکار فروش یافت نشد.');

    const extraCategoryKeys = Array.from(
      new Set([...(row.extraCategoryKeys ?? []), ...(dto.extraCategoryKeys ?? [])].filter(Boolean)),
    )
      .map((k) => k.trim())
      .filter((k) => this.taxonRootOf(k) != null)
      .slice(0, 15);
    const extraCityIds = Array.from(
      new Set([...(row.extraCityIds ?? []), ...(dto.extraCityIds ?? [])].filter((n) => Number.isFinite(n))),
    ).slice(0, 30);

    // قرینهٔ v1 — نام‌های تازه به متن آزاد
    const newCatNames = extraCategoryKeys
      .map((k) => this.taxonRootOf(k)?.name ?? '')
      .filter(Boolean)
      .filter((n) => !(row.specialties ?? []).some((s) => normalizeFa(s) === normalizeFa(n)));
    const cityNames = await this.cityNames(extraCityIds);
    const newCityNames = [...cityNames.values()].filter(
      (n) => !(row.cities ?? []).some((c) => normalizeFa(c) === normalizeFa(n)),
    );

    await this.prisma.salesPartnerProfile.update({
      where: { userId: row.userId },
      data: {
        extraCategoryKeys,
        extraCityIds,
        specialties: [...(row.specialties ?? []), ...newCatNames],
        cities: [...(row.cities ?? []), ...newCityNames],
        updatedAt: new Date(),
      },
    });
    this.cache.invalidateTag(LIST_TAG);
    return { ok: true };
  }
}
