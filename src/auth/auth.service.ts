import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { CacheService } from '../common/cache/cache.module';
import { AppError } from '../common/errors/app-error';
import { hashPassword, verifyPassword } from '../common/password';
import { env, isDev, jwtExpiresInSeconds, OTP_FIXED_CODE } from '../common/config/env';
import { verifyInviteToken } from '../common/invite-token';
import { uniqueUserName } from '../common/user-name';
import { forceUserDeparture } from '../chat/io-holder';

const OTP_TTL_MS = 2 * 60 * 1000; // عمر کد: ۲ دقیقه
const OTP_MAX_ATTEMPTS = 5;
const OTP_RATE_LIMIT = 3; // حداکثر ۳ کد در ۱۰ دقیقه برای هر شماره
const OTP_RATE_WINDOW_MS = 10 * 60 * 1000;

// قفل موقت ورود رمزدار — ۵ رمز اشتباه در ۱۵ دقیقه → ۱۵ دقیقه قفل شماره
const LOGIN_FAIL_LIMIT = 5;
const LOGIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

// (۳۰-۱۲ «لاگین تلگرامی») پنجرهٔ مهلت استفادهٔ مجدد از رفرش‌توکنِ تازه‌چرخیده —
// تمدیدِ هم‌زمانِ چند تبِ همان مرورگر همه موفق می‌شوند؛ بیرون از پنجره همان
// رفتار سخت‌گیرانهٔ قبل (رفرش‌توکن دزدیده‌شده رد می‌شود)
const REFRESH_REUSE_GRACE_MS = 90 * 1000;

const sha256 = (input: string): string => createHash('sha256').update(input).digest('hex');

// تولید یوزرنیم عمومی به utils مشترک رفت (src/common/user-name.ts) — ثبت‌نام و
// ایمپورتر پاسکال از یک سازنده استفاده می‌کنند (قاعدهٔ هویت ۲۰-۱۱).

@Injectable()
export class AuthService implements OnModuleInit, OnModuleDestroy {
  private reaperTimer: NodeJS.Timeout | null = null;
  /** شمارنده رمز اشتباه هر شماره (درون‌حافظه — با Redis در مقیاس بعدی) */
  private loginFails = new Map<string, { count: number; firstAt: number; lockedUntil?: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly cache: CacheService,
  ) {}

  /** پاک‌سازی دوره‌ای کدهای منقضی و رفرش‌توکن‌های باطل (TTL ایندکس در Prisma نیست) */
  onModuleInit(): void {
    const boot = setTimeout(() => void this.reapExpired(), 30_000);
    boot.unref?.();
    this.reaperTimer = setInterval(() => void this.reapExpired(), 10 * 60 * 1000);
    this.reaperTimer.unref?.();
  }
  onModuleDestroy(): void {
    if (this.reaperTimer) clearInterval(this.reaperTimer);
  }

  private async reapExpired(): Promise<void> {
    try {
      const now = new Date();
      await this.prisma.otpCode.deleteMany({ where: { expiresAt: { lt: now } } });
      // (۳۰-۱۲ «لاگین تلگرامی») رفرش‌توکنِ revoked فقط بعد از پنجرهٔ مهلتِ
      // استفادهٔ مجدد (+۱ دقیقه حاشیه) پاک می‌شود — داخل پنجره ممکن است تبِ
      // دوم همان توکن را تمدید بخواهد؛ حذفِ زودهنگام همان لاگ‌اوتِ ناخواسته
      // بود. منقضی‌ها مثل قبل آزادانه پاک می‌شوند.
      await this.prisma.refreshToken.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: now } },
            { revokedAt: { lt: new Date(now.getTime() - REFRESH_REUSE_GRACE_MS - 60_000) } },
          ],
        },
      });
    } catch {
      /* reaper هرگز نباید کاربر را بیدار کند */
    }
  }

  // ─── ورود سشن (بدون پیامک) ──────────────────────────────────────────────

  /** POST /auth/login — ورود/ثبت‌نام فقط با شماره موبایل (روش سشن).
   *
   * تا وقتی کاربر برای پنلش رمز عبور تعیین نکرده باشد، ورود بدون رمز مثل
   * دفعه اول ممکن است؛ پس از تعیین رمز (بنر قرمز پنل) رمز الزامی می‌شود.
   * ورود با کوکی دعوت (imach_ref) = تایید موبایل پشت صحنه (خواستهٔ مالک
   * ۱-۱۲): شماره‌ای که با لینکِ کارشناس فروش وارد شده مالِ واقعی خودش
   * شمرده می‌شود → mobileVerified=true (ورود خودشود مثل گوگل false می‌ماند).
   * ساختار OTP (sendOtp/verifyOtp) دست‌نخورده مانده تا با رسیدن پنل پیامک،
   * فقط همین متد از فرانت کنار برود — چیز دیگری عوض نمی‌شود. */
  async loginWithSession(
    dto: { phone: string; password?: string; refCode?: string },
  ): Promise<{
    isNewUser: boolean;
    hasPassword: boolean;
    accessToken: string;
    refreshToken: string;
  }> {
    if (this.loginLocked(dto.phone)) {
      throw AppError.badRequest(
        'تلاش‌های ورود بیش از حد مجاز بود؛ ۱۵ دقیقه دیگر دوباره تلاش کنید.',
        'LOGIN_LOCKED',
      );
    }

    let user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    let isNewUser = false;
    /** معرفِ معتبرِ کوکی دعوت — یک‌بار برای همهٔ مسیرها (ثبت‌نام تازه + موجود) */
    let referrer: { id: string } | null = null;
    if (dto.refCode?.trim()) {
      referrer = await this.prisma.user.findUnique({
        where: { referralCode: dto.refCode.trim() },
        select: { id: true },
      });
    }

    if (!user) {
      // ثبت‌نام خودکار — مثل جریان OTP قبلی؛ کد معرفِ لینک دعوت (کوکی imach_ref)
      // روی کاربر تازه ثبت می‌شود → زیرمجموعهٔ صاحب کد (کارشناس فروش) می‌شود؛
      // ورود از لینک دعوت = تایید موبایل همان لحظه
      isNewUser = true;
      user = await this.prisma.user.create({
        data: {
          phone: dto.phone,
          userName: await uniqueUserName(this.prisma),
          lastLoginAt: new Date(),
          // کد رفرال از همان ثبت‌نام — unique ایندکس را با null جدید نمی‌شکنیم
          // (کاربر خودش هم می‌تواند دیگران را دعوت کند)؛ با چک یکتایی
          referralCode: await this.uniqueReferralCode(),
          ...(referrer ? { referredById: referrer.id, mobileVerified: true } : {}),
        },
      });
    } else {
      // کاربر غیرفعال (A3) — ورود مسدود؛ داده‌ها حذف نشده‌اند
      if (!user.isActive) {
        throw AppError.forbidden('این حساب توسط پشتیبانی غیرفعال شده است؛ با پشتیبانی آیمچ تماس بگیرید.');
      }
      if (user.passwordHash) {
        if (!dto.password) {
          throw AppError.badRequest(
            'برای این شماره رمز عبور تعیین شده است؛ رمز عبور خود را وارد کنید.',
            'PASSWORD_REQUIRED',
          );
        }
        if (!(await verifyPassword(user.passwordHash, dto.password))) {
          this.registerLoginFail(dto.phone);
          throw AppError.badRequest('رمز عبور اشتباه است.', 'PASSWORD_WRONG');
        }
      }
      await this.prisma.user
        .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
        .catch(() => undefined);

      // کاربر موجود + کوکی دعوت (خواستهٔ مالک ۱-۱۲ شب): هر که با لینک دعوت
      // بازاریاب وارد پنلش شود، کد دعوت از کوکی خوانده و به‌عنوان کد رفرالش
      // ذخیره می‌شود — حتی کاربرِ از قبل ثبت‌شده، زیرمجموعهٔ بازاریاب می‌شود.
      // دعوت مجدد با کد جدید → کد جدید جایگزین کد قبلی می‌شود.
      // همان ورود = تایید موبایل پشت صحنه (خواستهٔ مالک ۱-۱۲ عصر):
      // شماره‌ای که از لینکِ کارشناس فروش آمده مالِ خودش حساب می‌شود.
      if (referrer && referrer.id !== user.id) {
        const patch: { referredById?: string; mobileVerified?: boolean } = {};
        if (referrer.id !== user.referredById) patch.referredById = referrer.id;
        if (!user.mobileVerified) patch.mobileVerified = true;
        if (Object.keys(patch).length > 0) {
          await this.prisma.user.update({ where: { id: user.id }, data: patch }).catch(() => undefined);
        }
      }
    }

    this.clearLoginFails(dto.phone);

    return {
      isNewUser,
      hasPassword: Boolean(user.passwordHash),
      accessToken: await this.signAccessToken(user.id, user.phone, user.role),
      refreshToken: await this.issueRefreshToken(user.id),
    };
  }

  /** POST /auth/inviteLogin — ورود مستقیم با توکنِ لینک دعوت (خواستهٔ مالک
   *  ۱-۲ — بازطراحی نهایی): فروشندهٔ دعوت‌شده فقط روی لینک کلیک می‌کند؛
   *  توکنِ پیوسته به لینک اینجا معتبر می‌شود → نشست واقعی صادر می‌شود و
   *  فرانت او را مستقیم به فهرست محصولاتش می‌برد (بدون شماره و بدون رمز).
   *  ورود از لینک دعوت = تایید موبایل (mobileVerified=true) + ثبت معرف
   *  (کد دعوتِ کارشناس فروشی که لینک را فرستاده، داخل توکن است).
   *  رمز موقتِ سیستم (خواستهٔ مالک ۱-۲): بی‌رمز که وارد شد یک رمز ۴ رقمی
   *  می‌گیرد (مثل ۲۶۷۵) که نوار قرمز پنل به خودش نشان می‌دهد — هیچ اجباری
   *  برای تغییرش نیست؛ تا عوضش نکند دفعات بعد هم با همان وارد می‌شود.
   *  رمزدار بودن مانع ورود نیست: خود توکن مدرکِ دسترسیِ همین کلیک است. */
  async inviteLogin(token: string): Promise<{
    isNewUser: false;
    hasPassword: boolean;
    /** رمز موقت سیستم — فقط وقتی همین ورود رمز ساخت یا از قبل موقت است */
    tempPassword: string | null;
    accessToken: string;
    refreshToken: string;
  }> {
    const payload = verifyInviteToken(token);
    if (!payload) {
      throw AppError.badRequest(
        'این لینک دعوت معتبر نیست یا اعتبارش تمام شده؛ لطفاً از کارشناس فروش خود لینک تازه بگیرید.',
        'INVITE_TOKEN_INVALID',
      );
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) {
      throw AppError.forbidden('حساب این دعوت در دسترس نیست؛ با پشتیبانی آیمچ تماس بگیرید.');
    }

    // معرف = صاحب کد دعوتی که در توکن آمده (کارشناس فروشی که لینک را فرستاد)؛
    // مثل ورود با کوکی دعوت: دعوت مجدد با کد جدید → کد جدید جایگزین کد قبلی
    const referrer = payload.ref
      ? await this.prisma.user.findUnique({
          where: { referralCode: payload.ref },
          select: { id: true },
        })
      : null;

    const patch: {
      referredById?: string;
      mobileVerified?: boolean;
      lastLoginAt?: Date;
      passwordHash?: string;
      passwordIsTemp?: boolean;
      tempPassword?: string | null;
    } = {
      lastLoginAt: new Date(),
    };
    if (referrer && referrer.id !== user.id && referrer.id !== user.referredById) {
      patch.referredById = referrer.id;
    }
    // ورود از لینک دعوت = شماره مالِ خودش (خواستهٔ مالک ۱-۱۲)
    if (!user.mobileVerified) patch.mobileVerified = true;

    // رمز موقتِ سیستم (خواستهٔ مالک ۱-۲ نهایی): دعوت‌شدهٔ بی‌رمز همین‌جا رمز
    // ۴ رقمی می‌گیرد تا نوار قرمز پنل به خودش نشان بدهد؛ تا عوضش نکند
    // دفعات بعد هم با همان وارد می‌شود. از قبل موقت است → همان برمی‌گردد.
    let tempPassword: string | null = null;
    if (!user.passwordHash) {
      tempPassword = String(randomInt(1000, 10_000));
      patch.passwordHash = await hashPassword(tempPassword);
      patch.passwordIsTemp = true;
      patch.tempPassword = tempPassword;
    } else if (user.passwordIsTemp) {
      tempPassword = user.tempPassword ?? null;
    }

    await this.prisma.user.update({ where: { id: user.id }, data: patch }).catch(() => undefined);

    return {
      isNewUser: false,
      hasPassword: Boolean(user.passwordHash) || tempPassword !== null,
      tempPassword,
      accessToken: await this.signAccessToken(user.id, user.phone, user.role),
      refreshToken: await this.issueRefreshToken(user.id),
    };
  }

  /** POST /auth/setPassword — تعیین/تغییر رمز پنل (کاربر احرازشده).
   *  اولین تعیین بدون رمز فعلی؛ تغییرهای بعدی نیازمند رمز فعلی — به‌جز رمز
   *  موقت سیستم (خواستهٔ مالک ۱-۲ نهایی): دعوت‌شده‌ای که فقط رمز موقت
   *  دارد، از مودال نوار قرمز بدون رمز فعلی عوضش می‌کند (رمز موقت را خودِ
   *  نوار به او نشان می‌دهد — پرسیدنش فقط اصطکاک است).
   *
   *  خواسته مالک (۱-۱۱ دور هشتم) — شماره موبایل هم‌زمان قابل ویرایش است:
   *   • شمارهٔ جدید از قبل «رمزدار» است → خطای دقیق + شمارهٔ پشتیبانی
   *     (مالکیت شماره با اولین رمز ثبت می‌شود؛ ادعای شمارهٔ دیگری پذیرفته نیست)؛
   *   • شمارهٔ جدید متعلق به حساب «بی‌رمز» (آرتیفکت ورود سشن) → آن حساب جذب
   *     می‌شود: همهٔ داده‌هایش به این حساب منتقل و خودش حذف می‌شود؛
   *  خواستهٔ مالک (۱-۱۲ عصر): «فقط رمزش را تعیین کند و وارد بمانَد و تمام» —
   *  پس از تعیین/تغییر، کاربر دیگر بیرون انداخته نمی‌شود: بک‌اند نشست‌های
   *  قبلی (دستگاه‌های دیگر) را باطل می‌کند و جفت توکن تازه برمی‌گرداند؛
   *  فرانت همان‌جا توکن‌ها را عوض می‌کند و کاربر در همان صفحه می‌ماند. */
  async setPassword(
    userId: string,
    password: string,
    currentPassword?: string,
    newPhone?: string,
  ): Promise<{
    hasPassword: true;
    phone: string;
    accessToken: string;
    refreshToken: string;
  }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw AppError.notFound('کاربر یافت نشد.');

    if (user.passwordHash && !user.passwordIsTemp) {
      // رمز حقیقی — تغییر با رمز فعلی؛ رمز موقت سیستم از این گیت رد است
      if (!currentPassword || !(await verifyPassword(user.passwordHash, currentPassword))) {
        throw AppError.badRequest('رمز عبور فعلی اشتباه است.', 'PASSWORD_WRONG');
      }
    }

    let phone = user.phone;
    if (newPhone && newPhone !== user.phone) {
      const clash = await this.prisma.user.findUnique({ where: { phone: newPhone } });
      if (clash) {
        if (clash.passwordHash) {
          throw AppError.badRequest(
            'برای این شماره موبایل قبلاً رمز تعیین شده است. اگر این شماره موبایل متعلق به شماست و رمز آن را نمی‌دانید، با شماره پشتیبانی 09196421264 تماس بگیرید.',
            'PHONE_HAS_PASSWORD',
          );
        }
        await this.absorbUser(clash, user);
      }
      phone = newPhone;
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        phone,
        passwordHash: await hashPassword(password),
        // رمز واقعی تعیین شد — دیگر موقت نیست و نوار قرمز کنار می‌رود
        passwordIsTemp: false,
        tempPassword: null,
      },
    });

    // تعیین/تغییر رمز = نشست‌های دیگر باطل، ولی کاربرِ همین‌جا ورد نمی‌خورد
    // (خواستهٔ مالک ۱-۱۲ عصر). مهر ابطال عمداً ۲ ثانیه در گذشته است: گارد
    // اکسس‌توکن «iat*1000 <= مهر» را رد می‌کند؛ توکن تازهٔ همین لحظه (iat به
    // ثانیه) از مهرِ گذشته‌تر می‌گذرد و توکن‌های قدیمی‌تر از ۲ ثانیه پیش می‌میرند.
    const revokedAt = new Date(Date.now() - 2000);
    await this.prisma.refreshToken
      .updateMany({ where: { userId }, data: { revokedAt } })
      .catch(() => undefined);
    await this.prisma.user
      .update({ where: { id: userId }, data: { sessionsRevokedAt: revokedAt } })
      .catch(() => undefined);
    this.cache.invalidate(`user:alive:${userId}`);

    // جفت توکن تازه برای همین کلاینت — فرانت نشستش را بی‌وقفه ادامه می‌دهد
    const fresh = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, role: true },
    });

    return {
      hasPassword: true,
      phone,
      accessToken: await this.signAccessToken(fresh!.id, fresh!.phone, fresh!.role),
      refreshToken: await this.issueRefreshToken(userId),
    };
  }

  /** جذب حساب بی‌رمزِ شمارهٔ ویرایش‌شده در حساب فعلی (از setPassword).
   *  «بی‌رمز» یعنی هنوز کسی مالکیتش را با رمز claim نکرده — آرتیفکت ورود
   *  سشن است. همهٔ رابطه‌های مالکیت‌دار به مالک جدید منتقل می‌شوند؛ ردیف‌های
   *  تصادم‌کننده با قید یکتای حساب جدید حذف می‌شوند (معنایش با ردیف موجود
   *  یکی است)؛ کیف پول/پرچم‌ها ادغام و فیلدهای خالی از حساب پرمحتوا پر
   *  می‌شوند؛ در پایان ردیف کاربر قدیمی حذف می‌شود. */
  private async absorbUser(stale: User, keeper: User): Promise<void> {
    const sid = stale.id;
    const kid = keeper.id;
    const p = this.prisma;

    // ۱) رابطه‌های سادهٔ مالکیت — فقط جابه‌جایی مالک (بدون قید یکتا)
    // آگهی‌ها با دستور خام جابه‌جا می‌شوند: updateMany عادی @updatedAt را به
    // «اکنون» می‌گذارد و ادغام اکانت، مهرهای دقیق پاسکال (ثبت/آپدیت/قیمت)
    // را پاک می‌کرد (خواستهٔ مالک ۱۳-۱۱: مهرهای آگهی عین پاسکال بمانند).
    await p.$runCommandRaw({
      update: 'Product',
      updates: [
        { q: { user_id: { $oid: sid } }, u: { $set: { user_id: { $oid: kid } } } },
      ],
    });
    await p.buyRequest.updateMany({ where: { userId: sid }, data: { userId: kid } });
    await p.chargeOrder.updateMany({ where: { userId: sid }, data: { userId: kid } });
    await p.packageOrder.updateMany({ where: { userId: sid }, data: { userId: kid } });
    await p.walletAdjustment.updateMany({ where: { userId: sid }, data: { userId: kid } });
    await p.ladderOrder.updateMany({ where: { userId: sid }, data: { userId: kid } });
    await p.verificationOrder.updateMany({ where: { userId: sid }, data: { userId: kid } });
    await p.adminMessage.updateMany({ where: { userId: sid }, data: { userId: kid } });
    await p.activityLog.updateMany({ where: { userId: sid }, data: { userId: kid } });
    await p.productView.updateMany({ where: { viewerId: sid }, data: { viewerId: kid } });
    await p.file.updateMany({ where: { ownerId: sid }, data: { ownerId: kid } });
    await p.supplyOffer.updateMany({ where: { sellerId: sid }, data: { sellerId: kid } });
    await p.supplyOffer.updateMany({ where: { buyerId: sid }, data: { buyerId: kid } });
    await p.callLog.updateMany({ where: { callerId: sid }, data: { callerId: kid } });
    await p.callLog.updateMany({ where: { calleeId: sid }, data: { calleeId: kid } });

    // ۲) علاقه‌مندی کالا — قید یکتای (userId, productId): تکراری حذف
    {
      const rows = await p.favoriteProduct.findMany({
        where: { userId: sid },
        select: { id: true, productId: true },
      });
      if (rows.length) {
        const keeperKeys = new Set(
          (
            await p.favoriteProduct.findMany({
              where: { userId: kid },
              select: { productId: true },
            })
          ).map((r) => r.productId),
        );
        const dupIds = rows.filter((r) => keeperKeys.has(r.productId)).map((r) => r.id);
        if (dupIds.length) await p.favoriteProduct.deleteMany({ where: { id: { in: dupIds } } });
        await p.favoriteProduct.updateMany({ where: { userId: sid }, data: { userId: kid } });
      }
    }

    // ۳) علاقه‌مندی فروشنده — دو سمت: مالک (userId) و هدف (sellerId)
    {
      const owned = await p.favoriteSeller.findMany({
        where: { userId: sid },
        select: { id: true, sellerId: true },
      });
      for (const r of owned) {
        const dup = await p.favoriteSeller.findUnique({
          where: { userId_sellerId: { userId: kid, sellerId: r.sellerId } },
        });
        if (dup) await p.favoriteSeller.delete({ where: { id: r.id } }).catch(() => undefined);
        else
          await p.favoriteSeller
            .update({ where: { id: r.id }, data: { userId: kid } })
            .catch(() => undefined);
      }
      const received = await p.favoriteSeller.findMany({
        where: { sellerId: sid },
        select: { id: true, userId: true },
      });
      for (const r of received) {
        if (r.userId === kid) continue; // خودِ مالک جدید — بی‌معنا
        const dup = await p.favoriteSeller.findUnique({
          where: { userId_sellerId: { userId: r.userId, sellerId: kid } },
        });
        if (dup) await p.favoriteSeller.delete({ where: { id: r.id } }).catch(() => undefined);
        else
          await p.favoriteSeller
            .update({ where: { id: r.id }, data: { sellerId: kid } })
            .catch(() => undefined);
      }
    }

    // ۴) دسته‌های دفتر خرید — قید یکتای (userId, categoryId)
    {
      const rows = await p.buyerCategory.findMany({
        where: { userId: sid },
        select: { id: true, categoryId: true },
      });
      for (const r of rows) {
        const dup = await p.buyerCategory.findUnique({
          where: { userId_categoryId: { userId: kid, categoryId: r.categoryId } },
        });
        if (dup) await p.buyerCategory.delete({ where: { id: r.id } }).catch(() => undefined);
        else
          await p.buyerCategory
            .update({ where: { id: r.id }, data: { userId: kid } })
            .catch(() => undefined);
      }
    }

    // ۵) پرونده‌های پیگیری — نام تکراری با پسوند شماره یکتا می‌شود
    {
      const staleLists = await p.followFolder.findMany({ where: { userId: sid } });
      if (staleLists.length) {
        const keeperNames = new Set(
          (await p.followFolder.findMany({ where: { userId: kid }, select: { name: true } })).map(
            (l) => l.name,
          ),
        );
        for (const l of staleLists) {
          if (!keeperNames.has(l.name)) continue;
          let i = 2;
          let name = `${l.name} (${i})`;
          while (keeperNames.has(name)) name = `${l.name} (${++i})`;
          await p.followFolder.update({ where: { id: l.id }, data: { name } });
          keeperNames.add(name);
        }
        await p.followFolder.updateMany({ where: { userId: sid }, data: { userId: kid } });
        // موارد پیگیری denorm مالک خودشان را دارند — همراه پرونده‌ها منتقل شوند
        await p.followItem.updateMany({ where: { userId: sid }, data: { userId: kid } });
      }
    }
    // (بازنشانی نشانِ کاربران دیگر حذف شد — هدف پیگیری دیگر کاربر نیست؛ آگهی/درخواست است)


    // ۶) نظرات فروشنده — دو سمت (نویسنده/فروشنده) + ممنوعیت خودفروشی
    {
      const written = await p.sellerReview.findMany({
        where: { authorId: sid },
        select: { id: true, sellerId: true },
      });
      for (const r of written) {
        if (r.sellerId === kid) {
          await p.sellerReview.delete({ where: { id: r.id } }).catch(() => undefined);
          continue;
        }
        const dup = await p.sellerReview.findUnique({
          where: { authorId_sellerId: { authorId: kid, sellerId: r.sellerId } },
        });
        if (dup) await p.sellerReview.delete({ where: { id: r.id } }).catch(() => undefined);
        else
          await p.sellerReview
            .update({ where: { id: r.id }, data: { authorId: kid } })
            .catch(() => undefined);
      }
      const received = await p.sellerReview.findMany({
        where: { sellerId: sid },
        select: { id: true, authorId: true },
      });
      for (const r of received) {
        if (r.authorId === kid) {
          await p.sellerReview.delete({ where: { id: r.id } }).catch(() => undefined);
          continue;
        }
        const dup = await p.sellerReview.findUnique({
          where: { authorId_sellerId: { authorId: r.authorId, sellerId: kid } },
        });
        if (dup) await p.sellerReview.delete({ where: { id: r.id } }).catch(() => undefined);
        else
          await p.sellerReview
            .update({ where: { id: r.id }, data: { sellerId: kid } })
            .catch(() => undefined);
      }
    }

    // ۷) گفتگوها — کاربر قدیمی در هر سمت؛ تصادم کلید یکتا = حذف تکراری
    {
      const threads = await p.chatThread.findMany({
        where: { OR: [{ sellerId: sid }, { buyerId: sid }] },
        select: { id: true, sellerId: true, buyerId: true, productId: true },
      });
      for (const t of threads) {
        const sellerId = t.sellerId === sid ? kid : t.sellerId;
        const buyerId = t.buyerId === sid ? kid : t.buyerId;
        if (sellerId === buyerId) {
          // گفتگوی میان همان دو حسابِ در حال ادغام — بی‌معنا شده
          await p.chatThread.delete({ where: { id: t.id } }).catch(() => undefined);
          continue;
        }
        const dup = await p.chatThread.findFirst({
          where: { id: { not: t.id }, sellerId, buyerId, productId: t.productId },
        });
        if (dup) await p.chatThread.delete({ where: { id: t.id } }).catch(() => undefined);
        else
          await p.chatThread
            .update({ where: { id: t.id }, data: { sellerId, buyerId } })
            .catch(() => undefined);
      }
    }

    // ۸) نظرسنجی — بازخوردها (چندتایی) به حساب جذب‌شده منتقل می‌شوند
    {
      await p.feedbackItem
        .updateMany({ where: { userId: sid }, data: { userId: kid } })
        .catch(() => undefined);
      // موافقت‌ها تک‌تک — تداخل با موافقت قبلی حساب جذب‌شده (یکتایی item+user) نادیده گرفته می‌شود
      const staleVotes = await p.feedbackUpvote.findMany({ where: { userId: sid }, select: { itemId: true } });
      for (const v of staleVotes) {
        await p.feedbackUpvote
          .upsert({
            where: { itemId_userId: { itemId: v.itemId, userId: kid } },
            create: { itemId: v.itemId, userId: kid },
            update: {},
          })
          .then(() => p.feedbackUpvote.deleteMany({ where: { itemId: v.itemId, userId: sid } }))
          .catch(() => undefined);
      }
    }

    // ۹) ادغام پرچم‌ها/کیف پول/بسته — فیلدهای خالی از حساب جذب‌شده پر می‌شوند.
    // هویت پاسکالی حساب جذب‌شده هم به مالک جدید می‌رسد (خواستهٔ مالک ۲۰-۱۱):
    // بدون این، پس از ادغام bUserName گم می‌شد و «ایمپورت از وب» و آپدیت
    // قیمت‌های بعدی پاسکال برای این کاربر کار نمی‌کرد.
    const betterPackage =
      (stale.packageExpiresAt?.getTime() ?? 0) > (keeper.packageExpiresAt?.getTime() ?? 0);
    await p.user.update({
      where: { id: kid },
      data: {
        walletBalance: { increment: stale.walletBalance },
        isSeller: keeper.isSeller || stale.isSeller,
        isBuyer: keeper.isBuyer || stale.isBuyer,
        isVerified: keeper.isVerified || stale.isVerified,
        bVerified: keeper.bVerified || stale.bVerified,
        bUserName: keeper.bUserName ?? stale.bUserName,
        failedImport: keeper.failedImport || stale.failedImport,
        activePakageType: Math.max(keeper.activePakageType, stale.activePakageType),
        ...(betterPackage
          ? { packageExpiresAt: stale.packageExpiresAt, packageStartedAt: stale.packageStartedAt }
          : {}),
        firstName: keeper.firstName || stale.firstName,
        lastName: keeper.lastName || stale.lastName,
        sex: keeper.sex ?? stale.sex,
        avatarUrl: keeper.avatarUrl ?? stale.avatarUrl,
        businessDesc: keeper.businessDesc ?? stale.businessDesc,
        provinceId: keeper.provinceId ?? stale.provinceId,
        cityId: keeper.cityId ?? stale.cityId,
        ...(keeper.profile !== null
          ? { profile: keeper.profile as Prisma.InputJsonValue }
          : stale.profile !== null
            ? { profile: stale.profile as Prisma.InputJsonValue }
            : {}),
        // سند رفتار پاسکال — الگوی profile: مالک خودش دارد وگرنه از جذب‌شده
        ...(keeper.b !== null
          ? { b: keeper.b as Prisma.InputJsonValue }
          : stale.b !== null
            ? { b: stale.b as Prisma.InputJsonValue }
            : {}),
      },
    });

    // ۱۰) حذف ردیف کاربر قدیمی — نشست‌ها/پوش‌ها کاسکید می‌شوند؛
    //     بقیهٔ رابطه‌ها در بالا منتقل شده‌اند
    await p.user.delete({ where: { id: sid } });
  }

  // ─── OTP (پنل پیامک — ساختار برای آینده) ──────────────────────────────────

  /** POST /auth/sendOtp — ارسال کد ۴ رقمی؛ rate limit ۳ کد در ۱۰ دقیقه.
   *  OTP_FIXED_CODE (env) غیرخالی باشد همان کد صادر می‌شود (فعلاً 1234 —
   *  تا خرید پنل پیامک؛ بعداً خالی شود تا کد تصادفی واقعی برود).
   *  تا آن زمان فرانت از /auth/login (روش سشن) استفاده می‌کند. */
  async sendOtp(phone: string): Promise<{ devCode?: string; expiresInSec: number }> {
    // سقف ارسال برای هر شماره
    const since = new Date(Date.now() - OTP_RATE_WINDOW_MS);
    const recent = await this.prisma.otpCode.count({ where: { phone, createdAt: { gt: since } } });
    if (recent >= OTP_RATE_LIMIT) {
      throw AppError.badRequest(
        'به تعداد کد تایید درخواست‌شده زیاد است؛ چند دقیقه بعد تلاش کنید.',
        'OTP_RATE_LIMITED',
      );
    }

    const code = OTP_FIXED_CODE || String(randomInt(1000, 10000));
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await this.prisma.otpCode.create({
      data: { phone, codeHash: sha256(`${phone}:${code}`), expiresAt },
    });

    // TODO (پنل پیامک): OTP_FIXED_CODE از .env خالی شود → کد تصادفی ۴ رقمی + ارسال پیامک.
    // فعلاً کد ثابت 1234 صادر می‌شود و در development همان کد در پاسخ هم برمی‌گردد (devCode).
    return { expiresInSec: OTP_TTL_MS / 1000, ...(isDev ? { devCode: code } : {}) };
  }

  /** POST /auth/verifyOtp — تایید کد + ورود/ثبت‌نام خودکار (توکن‌ها را برمی‌گرداند) */
  async verifyOtp(phone: string, code: string): Promise<{
    isNewUser: boolean;
    accessToken: string;
    refreshToken: string;
  }> {
    const latest = await this.prisma.otpCode.findFirst({
      where: { phone },
      orderBy: { createdAt: 'desc' },
    });

    if (!latest || latest.expiresAt < new Date()) {
      throw AppError.badRequest('کد تایید منقضی شده است؛ دوباره درخواست کنید.', 'OTP_EXPIRED');
    }
    if (latest.attempts >= OTP_MAX_ATTEMPTS) {
      throw AppError.badRequest('تلاش‌های شما بیش از حد مجاز بود؛ کد جدید بگیرید.', 'OTP_LOCKED');
    }

    if (latest.codeHash !== sha256(`${phone}:${code}`)) {
      await this.prisma.otpCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      throw AppError.badRequest('کد تایید اشتباه است.', 'OTP_WRONG');
    }

    // کد مصرف شد
    await this.prisma.otpCode.delete({ where: { id: latest.id } }).catch(() => undefined);

    // ورود/ثبت‌نام یکجا — مثل پاسکال
    let user = await this.prisma.user.findUnique({ where: { phone } });
    let isNewUser = false;
    if (!user) {
      isNewUser = true;
      user = await this.prisma.user.create({
        data: {
          phone,
          userName: await uniqueUserName(this.prisma),
          lastLoginAt: new Date(),
        },
      });
    } else {
      if (!user.isActive) {
        throw AppError.forbidden('این حساب توسط پشتیبانی غیرفعال شده است؛ با پشتیبانی آیمچ تماس بگیرید.');
      }
      await this.prisma.user
        .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
        .catch(() => undefined);
    }

    const accessToken = await this.signAccessToken(user.id, user.phone, user.role);
    const refreshToken = await this.issueRefreshToken(user.id);

    return { isNewUser, accessToken, refreshToken };
  }

  /**
   * POST /auth/refreshToken — چرخشی: توکن جدید صادر و قبلی باطل می‌شود.
   *
   * (۳۰-۱۲ بازنگری مالک — «لاگین تلگرامی») پنجرهٔ مهلت استفادهٔ مجدد:
   * دو تبِ بازِ همان مرورگر ممکن است هم‌زمان هر دو با «یک» رفرش‌توکن تمدید
   * بخواهند؛ بدون مهلت، دومی رد می‌شد و چون localStorage مشترک است، خروجِ
   * دومی «هر دو» تب را بیرون می‌انداخت — ریشهٔ واقعی «با هر بیلد همه
   * لاگ‌اوت شدند» (رفرش‌ها بعد از ری‌استارت سرور هم‌زمان شلیک می‌شدند).
   * حالا استفادهٔ مجدد تا ۹۰ ثانیه پس از چرخش هم جفتِ تازه می‌گیرد؛ ردیفِ
   * قبلی revoked می‌ماند و reaper طبق روال پاکش می‌کند. خارج از پنجره =
   * همان خطای قبلی (توکن دزدیده‌شده هنوز رد می‌شود).
   */
  async refreshToken(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    const tokenHash = sha256(refreshToken);
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    const now = new Date();

    if (!row || row.expiresAt < now) {
      throw AppError.unauthorized('نشست شما منقضی شده است؛ دوباره وارد شوید.');
    }
    if (row.revokedAt) {
      const withinGrace = now.getTime() - row.revokedAt.getTime() <= REFRESH_REUSE_GRACE_MS;
      if (!withinGrace) {
        throw AppError.unauthorized('نشست شما منقضی شده است؛ دوباره وارد شوید.');
      }
      // داخل پنجرهٔ مهلت: تمدید هم‌زمانِ تب دوم — رد نمی‌شود؛ ردیف همان revoked می‌ماند
    } else {
      await this.prisma.refreshToken.update({
        where: { id: row.id },
        data: { revokedAt: now },
      });
    }
    const user = await this.prisma.user.findUnique({ where: { id: row.userId } });
    if (!user) throw AppError.unauthorized('حساب کاربری یافت نشد.');
    // غیرفعال‌شدن کاربر (A3) — نشست‌های باز هم باید بمیرند
    if (!user.isActive) {
      throw AppError.unauthorized('حساب کاربری غیرفعال است.');
    }

    return {
      accessToken: await this.signAccessToken(user.id, user.phone, user.role),
      refreshToken: await this.issueRefreshToken(user.id),
    };
  }

  /** POST /auth/logout — خروج واقعی، سمت سرور:
   *  ۱) مهر sessions_revoked_at روی کاربر → هر اکسس‌توکنی که قبل از این لحظه
   *     صادر شده (حتی اگر امضایش تا ۷ روز معتبر باشد) فوراً باطل می‌شود.
   *  ۲) همه رفرش‌توکن‌های باز کاربر باطل می‌شوند.
   *  ۳) کش «زنده بودن نشست» ابطال می‌شود تا اثر آن فوری باشد.
   * کاربر از توکن معتبر یا رفرش‌توکن معتبر شناسایی می‌شود؛ هیچ‌کدام نبود
   * (مثلاً کلاینت از قبل پاک شده) → خروج بی‌اثر و موفق (idempotent). */
  async logout(userId?: string, refreshToken?: string): Promise<void> {
    let uid = userId;
    if (!uid && refreshToken) {
      const row = await this.prisma.refreshToken.findUnique({
        where: { tokenHash: sha256(refreshToken) },
      });
      if (row && !row.revokedAt && row.expiresAt > new Date()) uid = row.userId;
    }

    if (uid) {
      const now = new Date();
      await this.prisma.user
        .update({ where: { id: uid }, data: { sessionsRevokedAt: now } })
        .catch(() => undefined);
      // نکته MongoDB: فیلتر revokedAt: null با فیلدهای غایب match نمی‌شود —
      // همه توکن‌های کاربر بدون قید وضعیت باطل می‌شوند (timestamp تازه بی‌ضرر است)
      await this.prisma.refreshToken.updateMany({
        where: { userId: uid },
        data: { revokedAt: now },
      });
      this.cache.invalidate(`user:alive:${uid}`);
      // حضور: خروج = آفلاین همان لحظه — سوکت‌ها قطع + مهر offline_at
      forceUserDeparture(uid);
    }
  }

  // ─── داخلی ──────────────────────────────────────────────────────────────────

  private loginLocked(phone: string): boolean {
    const fail = this.loginFails.get(phone);
    return Boolean(fail?.lockedUntil && fail.lockedUntil > Date.now());
  }

  private registerLoginFail(phone: string): void {
    const now = Date.now();
    const fail = this.loginFails.get(phone) ?? { count: 0, firstAt: now };
    if (now - fail.firstAt > LOGIN_FAIL_WINDOW_MS) {
      fail.count = 0;
      fail.firstAt = now;
    }
    fail.count += 1;
    if (fail.count >= LOGIN_FAIL_LIMIT) fail.lockedUntil = now + LOGIN_LOCK_MS;
    this.loginFails.set(phone, fail);
  }

  private clearLoginFails(phone: string): void {
    this.loginFails.delete(phone);
  }

  private async signAccessToken(userId: string, phone: string, role: string): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, phone, role },
      { expiresIn: jwtExpiresInSeconds() },
    );
  }


  /** کد رفرال یکتا ۵رقمی — عین الگوی marketing؛ تلاش چندباره تا یکتا */
  private async uniqueReferralCode(): Promise<string> {
    for (let i = 0; i < 25; i++) {
      const code = String(10_000 + Math.floor(Math.random() * 89_999));
      const dup = await this.prisma.user.findFirst({ where: { referralCode: code }, select: { id: true } });
      if (!dup) return code;
    }
    // احتمال تداخل ۲۵باره عملاً صفر است؛ به‌عنوان آخری، برچسب زمانی یکتا
    return `${Date.now()}`.slice(-8);
  }

  private async issueRefreshToken(userId: string): Promise<string> {
    const token = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    await this.prisma.refreshToken.create({ data: { tokenHash: sha256(token), userId, expiresAt } });
    return token;
  }
}
