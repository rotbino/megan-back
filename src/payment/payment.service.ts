/**
 * ─── درگاه پرداخت آنلاین زیبال (۱۷-۱۲) ─────────────────────────────────────
 *
 * روش «اصلی» پرداخت سایت (کارت‌به‌کارت به‌عنوان روش دوم باقی می‌ماند):
 *  • POST /payment/createZibalPayment (auth) — شارژ کیف پول (purpose=wallet)
 *    یا خرید/رزرو بسته اشتراک (purpose=package)؛ سند pending می‌سازد، از زیبال
 *    trackId می‌گیرد و آدرس درگاه را برمی‌گرداند تا مرورگر ریدایرکت شود.
 *  • GET  /payment/zibalCallback (عمومی) — بازگشت مرورگر از درگاه؛ «وریفای»
 *    سمت سرور (هرگز به query مرورگر اعتماد نمی‌شود)، سپس اعمال «بلافاصله»:
 *    شارژ کیف یا فعال‌سازی/تمدید بسته؛ بعد ریدایرکت ۳۰۲ به صفحهٔ نتیجه.
 *  • POST /payment/getZibalPayment (auth) — استعلام نتیجه برای صفحهٔ نتیجه؛
 *    اگر سند هنوز pending باشد وریفای دوباره تلاش می‌شود (خودترمیم شبکه).
 *
 * امنیت/صحت:
 *  • مبلغ از پاسخ وریفای چک می‌شود (amount × ۱۰ == مبلغ سفارش) وگرنه اعمال
 *    نمی‌شود (amount_mismatch)؛
 *  • اعمال «یک‌بارمصرف» است: آپدیت شرطی «فقط سند pending» داخل همان تراکنشِ
 *    اعمال (P2025 = درخواست موازی قبلاً اعمال کرده)؛
 *  • snapshot کمپین/پلن لحظهٔ درخواست ذخیره می‌شود و دقیقاً همان اعمال می‌شود
 *    (عین createPackageOrder) — کاربر پس از پرداخت شگفتی نمی‌بیند.
 */

import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { OnlinePayment } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { AppError } from '../common/errors/app-error';
import { zibal } from '../common/config/env';
import { SiteSettingsService } from '../site-settings/site-settings.service';
import { customBonusPercent, customChargeMin } from '../site-settings/billing';
import { PackagesService } from '../packages/packages.service';
import { planDefByKey } from '../packages/plan-defs';
import type { AuthUser } from '../common/guards';
import type { CreateZibalPaymentDto } from './dto';
import {
  zibalRequestPayment,
  zibalVerifyPayment,
  zibalStartUrl,
  zibalResultMessage,
  zibalStatusMessage,
} from './zibal.client';

/** trackId عددی زیبال — ۵ تا ۲۰ رقم */
const TRACK_ID_RE = /^\d{5,20}$/;

/** نتیجهٔ نهایی وریفای/اعمال — برای callback (ریدایرکت) و صفحهٔ نتیجه */
type PaymentState = 'paid' | 'failed' | 'canceled' | 'pending' | 'error' | 'unknown';
interface PaymentOutcome {
  state: PaymentState;
  payment: OnlinePayment;
  message?: string;
  /** فقط package/paid — انقضای اعتبار اعمال‌شده */
  expiresAt?: Date;
}

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SiteSettingsService,
    private readonly packages: PackagesService,
  ) {}

  // ─── ساخت پرداخت ───────────────────────────────────────────────────────────

  /** POST /payment/createZibalPayment — سند pending + trackId زیبال + آدرس درگاه */
  async createZibalPayment(user: AuthUser, dto: CreateZibalPaymentDto) {
    // ۱) مبلغ/اعتبارسنجی — عین کارت‌به‌کارت (تنظیمات پویا + جدول Plan + کمپین)
    let amount: number; // مبلغ قابل پرداخت (تومان)
    let description: string;
    let walletMeta: { packageKey: string; bonusPercent: number; charge: number } | null = null;
    let packageMeta: {
      planKey: string;
      months: number;
      baseAmount: number;
      discountPercent: number;
      campaignId: string | null;
      campaignTitle: string | null;
    } | null = null;

    if (dto.purpose === 'wallet') {
      const billing = await this.settings.getBilling();
      const packageKey = (dto.packageKey || '').trim();
      let bonusPercent: number;
      if (packageKey === 'custom') {
        amount = Math.round(Number(dto.amount));
        const minAmount = customChargeMin(billing);
        if (!Number.isFinite(amount) || amount < minAmount) {
          throw AppError.badRequest(
            `حداقل مبلغ شارژ دلخواه ${minAmount.toLocaleString('fa-IR')} تومان است.`,
            'CUSTOM_CHARGE_MIN',
          );
        }
        if (amount > billing.customCharge.maxAmount) {
          throw AppError.badRequest(
            `حداکثر مبلغ شارژ دلخواه ${billing.customCharge.maxAmount.toLocaleString('fa-IR')} تومان است.`,
            'CUSTOM_CHARGE_MAX',
          );
        }
        bonusPercent = customBonusPercent(amount, billing.customCharge.tiers);
      } else {
        const pkg = billing.chargePackages.find((p) => p.key === packageKey);
        if (!pkg) {
          throw AppError.badRequest('پکیج شارژ نامعتبر است.', 'PACKAGE_INVALID');
        }
        amount = pkg.amount;
        bonusPercent = pkg.bonusPercent;
      }
      const charge = Math.round(amount * (1 + bonusPercent / 100));
      walletMeta = { packageKey, bonusPercent, charge };
      description = `شارژ کیف پول آیمچ — ${amount.toLocaleString('fa-IR')} تومان`;
    } else {
      const planKey = (dto.planKey || '').trim();
      const plan = await this.packages.findPlanByKey(planKey);
      // (۲۸-۱۲) فقط بسته‌های تعریف‌شده در کد فروخته می‌شوند — ردیف‌های قدیمیِ
      // ادمین (خارج از ساختار ثابت) در درگاه پذیرفته نمی‌شوند
      if (!plan || !plan.isActive || !planDefByKey(plan.key)) {
        throw AppError.badRequest('بسته انتخابی نامعتبر است.', 'PACKAGE_INVALID');
      }
      // تخفیف کمپین جاری — snapshot (عین createPackageOrder؛ کاربران جدید
      // بیننده‌محورند: پنجرهٔ شخصی بسته/سهمیه پر = بدون تخفیف)
      const campaign = await this.packages.activeCampaign();
      let percent = campaign ? this.packages.currentPercent(campaign, campaign.purchaseCount) : 0;
      if (campaign?.type === 'new_user') {
        const userCtx = await this.packages.resolveNewUserContext(campaign, user.id);
        percent = userCtx?.eligible ? percent : 0;
      }
      amount = Math.round((plan.amount * (100 - percent)) / 100);
      packageMeta = {
        planKey: plan.key,
        months: plan.months,
        baseAmount: plan.amount,
        discountPercent: percent,
        campaignId: campaign?.id ?? null,
        campaignTitle: percent > 0 && campaign ? campaign.title : null,
      };
      description = `خرید بسته اشتراک ${plan.title} آیمچ — ${amount.toLocaleString('fa-IR')} تومان`;
    }

    if (amount < 1_000) {
      throw AppError.badRequest('مبلغ پرداخت حداقل ۱٬۰۰۰ تومان است.', 'AMOUNT_TOO_LOW');
    }

    // ۲) سند pending «قبل» از تماس با زیبال — تا هرگز trackId بی‌سند (پول بدون
    //    صاحب) نماند؛ اگر تماس شکست بخورد سند failed می‌شود و درگاهی وجود ندارد
    const payment = await this.prisma.onlinePayment.create({
      data: {
        userId: user.id,
        purpose: dto.purpose,
        amount,
        ...(walletMeta ?? {}),
        ...(packageMeta ?? {}),
      },
    });

    // ۳) درخواست از زیبال — مبلغ تومان × ۱۰ = ریال
    let req;
    try {
      req = await zibalRequestPayment({
        amount: amount * 10,
        callbackUrl: `${zibal.WEB_URL}/api/payment/zibalCallback`,
        description,
        mobile: user.phone,
      });
    } catch (err) {
      // درگاهی ساخته نشده — سند بی‌trackId فاقد ارزش است؛ حذف تا کالکشن شلوغ
      // نشود و ایندکس یکتای trackId در db pushهای آینده سالم بماند
      await this.prisma.onlinePayment.delete({ where: { id: payment.id } }).catch(() => undefined);
      this.logger.warn(`zibal request failed (network) userId=${user.id} purpose=${dto.purpose}`);
      throw err;
    }
    if (req.result !== 100 || !req.trackId) {
      await this.prisma.onlinePayment.delete({ where: { id: payment.id } }).catch(() => undefined);
      this.logger.warn(`zibal request failed result=${req.result} userId=${user.id} purpose=${dto.purpose}`);
      throw AppError.badRequest(zibalResultMessage(req.result), 'ZIBAL_REQUEST_FAILED');
    }

    // ۴) trackId را به سند بچسبان — از این لحظه بازگشت از درگاه قابل وریفای است
    await this.prisma.onlinePayment.update({
      where: { id: payment.id },
      data: { trackId: String(req.trackId) },
    });

    return {
      trackId: String(req.trackId),
      paymentUrl: zibalStartUrl(req.trackId),
      amount,
      /** شارژ نهایی کیف (wallet) یا مبلغ نهایی بسته (package) — برای پیام UI */
      credit: walletMeta ? walletMeta.charge : amount,
    };
  }

  // ─── بازگشت از درگاه (callback عمومی) ───────────────────────────────────────

  /** GET /payment/zibalCallback — وریفای+اعمال، بعد آدرس ریدایرکت ۳۰۲ به صفحهٔ نتیجه.
   *  هیچ‌گاه crash نمی‌کند؛ هر خطایی → state=pending تا صفحهٔ نتیجه دوباره بپرسد. */
  async buildCallbackRedirect(query: Record<string, string | undefined>): Promise<string> {
    const trackId = String(query.trackId ?? '').trim();
    const redirectTo = (state: PaymentState): string =>
      `${zibal.WEB_URL}/payment/result?${new URLSearchParams({ trackId, state }).toString()}`;

    if (!TRACK_ID_RE.test(trackId)) return redirectTo('unknown');

    const payment = await this.prisma.onlinePayment.findUnique({ where: { trackId } });
    if (!payment) return redirectTo('unknown');

    try {
      const outcome = await this.verifyAndApply(payment);
      return redirectTo(outcome.state);
    } catch (err) {
      this.logger.error(`zibal callback failed trackId=${trackId}`, err as Error);
      return redirectTo('pending');
    }
  }

  // ─── وریفای + اعمال (هستهٔ مشترک callback و استعلام) ─────────────────────────

  /** وضعیت‌های پایانی از خود سند — بدون تماس دوباره با زیبال */
  private static stateOf(payment: OnlinePayment): PaymentState {
    switch (payment.status) {
      case 'paid':
        return 'paid';
      case 'failed':
        return 'failed';
      case 'canceled':
        return 'canceled';
      case 'amount_mismatch':
        return 'error';
      default:
        return 'pending';
    }
  }

  /** پیام فارسی وضعیت‌های پایانی از خود سند */
  private static terminalMessage(payment: OnlinePayment): string | undefined {
    switch (payment.status) {
      case 'failed':
        return zibalStatusMessage(payment.zibalStatus ?? -2);
      case 'canceled':
        return 'پرداخت توسط شما لغو شد.';
      case 'amount_mismatch':
        return 'مبلغ پرداخت‌شده با سفارش مغایرت دارد؛ برای پیگیری با پشتیبانی تماس بگیرید.';
      default:
        return undefined;
    }
  }

  /**
   * وریفای سمت سرور + اعمال یک‌بارمصرف خواستهٔ کاربر:
   *  • ۱۰۰/۲۰۱ → paid: چک مبلغ و سپس اعمال (شارژ کیف یا بسته) در «یک» تراکنش
   *    با گارد آپدیت شرطی (فقط سند pending) — P2025 یعنی هم‌زمانی؛
   *  • ۲۰۲ → ناموفق/لغو (status=3 لغو)؛
   *  • ۲۰۳/… → error؛ خطای شبکهٔ وریفای → pending (سند دست‌نخورده، retry-pending).
   */
  private async verifyAndApply(payment: OnlinePayment): Promise<PaymentOutcome> {
    if (!payment.trackId) {
      return { state: 'pending', payment, message: 'این پرداخت هنوز به درگاه ارسال نشده است.' };
    }
    if (payment.status === 'paid') {
      return { state: 'paid', payment };
    }
    if (payment.status !== 'pending') {
      // failed/canceled/amount_mismatch — نتیجهٔ پایانی قبلی؛ idempotent
      return {
        state: PaymentService.stateOf(payment),
        payment,
        message: PaymentService.terminalMessage(payment),
      };
    }

    // وریفای — منبع حقیقت؛ پاسخ‌های query مرورگر هرگز ملاک نیستند
    let verify;
    try {
      verify = await zibalVerifyPayment(payment.trackId);
    } catch (err) {
      if (err instanceof AppError) {
        // ZIBAL_NETWORK/BAD_RESPONSE — بعداً دوباره قابل وریفای است
        return { state: 'pending', payment, message: err.message };
      }
      throw err;
    }

    // ناموفق/پرداخت‌نشده — status=3 یعنی لغوی کاربر (پیام دقیق به کاربر)
    if (verify.result === 202) {
      const zStatus = verify.status ?? -2;
      const canceled = zStatus === 3;
      const status: 'failed' | 'canceled' = canceled ? 'canceled' : 'failed';
      const updated = await this.prisma.onlinePayment
        .update({
          where: { id: payment.id },
          data: { status, zibalStatus: zStatus, result: verify.result },
        })
        .catch(() => ({ ...payment, status, zibalStatus: zStatus, result: verify.result }));
      return {
        state: status,
        payment: updated,
        message: zibalStatusMessage(zStatus),
      } as PaymentOutcome;
    }

    if (verify.result !== 100 && verify.result !== 201) {
      // ۲۰۳ trackId نامعتبر و… — نتیجهٔ پایانی؛ سند failed می‌ماند برای گزارش
      const updated = await this.prisma.onlinePayment
        .update({
          where: { id: payment.id },
          data: { status: 'failed', zibalStatus: verify.status ?? null, result: verify.result },
        })
        .catch(() => ({ ...payment, status: 'failed', result: verify.result }));
      return {
        state: 'failed',
        payment: updated,
        message: zibalResultMessage(verify.result),
      } as PaymentOutcome;
    }

    // موفق — چک مبلغ: پاسخ زیبال «ریال» است و باید دقیقاً مبلغ سفارش × ۱۰ باشد؛
    // مغایرت یعنی تحاسب نادرست → اعمال نمی‌شود (مالک از لاگ پیگیری می‌کند)
    if (typeof verify.amount !== 'number' || verify.amount !== payment.amount * 10) {
      this.logger.error(
        `ZIBAL_AMOUNT_MISMATCH trackId=${payment.trackId} expected=${payment.amount * 10} got=${verify.amount}`,
      );
      const updated = await this.prisma.onlinePayment
        .update({
          where: { id: payment.id },
          data: {
            status: 'amount_mismatch',
            zibalStatus: verify.status ?? null,
            result: verify.result,
          },
        })
        .catch(() => ({ ...payment, status: 'amount_mismatch' }));
      return {
        state: 'error',
        payment: updated,
        message: 'مبلغ پرداخت‌شده با سفارش مغایرت دارد؛ برای پیگیری با پشتیبانی تماس بگیرید.',
      } as PaymentOutcome;
    }

    const now = new Date();
    const zibalMeta = {
      zibalStatus: verify.status ?? null,
      result: verify.result,
      refNumber: verify.refNumber != null ? String(verify.refNumber) : null,
      cardNumber: verify.cardNumber ?? null,
    };

    // اعمال — دو مسیر؛ هر دو گارد یک‌بارمصرف درون تراکنش دارند
    try {
      if (payment.purpose === 'wallet') {
        await this.prisma.$transaction([
          // گارد: فقط سند pending اعمال می‌شود (P2025 → rollback کامل)
          this.prisma.onlinePayment.update({
            where: { id: payment.id, status: 'pending' },
            data: {
              status: 'paid',
              ...zibalMeta,
              paidAt: now,
              verifiedAt: now,
              appliedAt: now,
            },
          }),
          this.prisma.user.update({
            where: { id: payment.userId },
            data: { walletBalance: { increment: payment.charge ?? payment.amount } },
          }),
        ]);
      } else {
        // پلن از DB؛ اگر میان درخواست و پرداخت حذف شد از تعریف ثابت کد ساخته
        // می‌شود (عین reviewPackageOrder) تا پول پرداخت‌شده کاربر بی‌اعمال نماند
        let plan = await this.packages.findPlanByKey(payment.planKey ?? '');
        if (!plan) {
          const def = planDefByKey(payment.planKey ?? '');
          if (!def) {
            this.logger.error(`ZIBAL_PLAN_MISSING trackId=${payment.trackId} planKey=${payment.planKey}`);
            return {
              state: 'error',
              payment,
              message: 'بستهٔ این پرداخت یافت نشد؛ مبلغ شما توسط پشتیبانی پیگیری می‌شود.',
            };
          }
          plan = {
            key: def.key,
            title: def.title,
            months: def.months,
            pakageType: def.pakageType,
            amount: def.defaultAmount,
            id: '',
            bestSeller: def.bestSeller,
            features: null,
            isActive: true,
            sortOrder: def.sortOrder,
            soldCount: 0,
            ladderQuota: def.defaultLadderQuota,
            dailyContactLimit: def.defaultDailyContactLimit,
            createdAt: now,
            updatedAt: now,
          };
        }
        const applied = await this.packages.applyPaidPackageOrder({
          userId: payment.userId,
          plan,
          amount: payment.amount,
          baseAmount: payment.baseAmount ?? plan.amount,
          discountPercent: payment.discountPercent ?? 0,
          campaignId: payment.campaignId ?? null,
          campaignTitle: payment.campaignTitle ?? null,
          trackId: payment.trackId,
          paidAt: now,
          zibal: { paymentId: payment.id, ...zibalMeta },
        });
        const fresh = await this.prisma.onlinePayment.findUnique({ where: { id: payment.id } });
        return {
          state: 'paid',
          payment: fresh ?? { ...payment, status: 'paid' },
          expiresAt: applied.expiresAt,
        };
      }
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        // درخواست موازی همین trackId را اعمال کرده — نتیجهٔ سند ملاک است
        const fresh = await this.prisma.onlinePayment.findUnique({ where: { id: payment.id } });
        if (fresh?.status === 'paid') {
          return { state: 'paid', payment: fresh };
        }
        if (fresh) {
          return {
            state: PaymentService.stateOf(fresh),
            payment: fresh,
            message: PaymentService.terminalMessage(fresh),
          };
        }
      }
      throw err; // خطای واقعی DB — callback پاسخ pending می‌دهد؛ استعلام retry می‌کند
    }

    const fresh = await this.prisma.onlinePayment.findUnique({ where: { id: payment.id } });
    return { state: 'paid', payment: fresh ?? { ...payment, status: 'paid' } };
  }

  // ─── استعلام نتیجه (صفحهٔ نتیجه) ────────────────────────────────────────────

  /** POST /payment/getZibalPayment — نتیجهٔ پرداختِ خودم؛ سند pending → وریفای دوباره */
  async getZibalPayment(user: AuthUser, trackId: string) {
    if (!TRACK_ID_RE.test(trackId)) {
      throw AppError.badRequest('شناسه پرداخت نامعتبر است.', 'TRACK_INVALID');
    }
    const payment = await this.prisma.onlinePayment.findUnique({ where: { trackId } });
    if (!payment) throw AppError.notFound('پرداخت یافت نشد.');
    if (payment.userId !== user.id) {
      throw AppError.forbidden('این پرداخت متعلق به حساب شما نیست.');
    }

    // pending → وریفای/اعمال دوباره (خودترمیم پس از خطای لحظه‌ای شبکهٔ callback)
    let outcome: PaymentOutcome;
    if (payment.status === 'pending') {
      outcome = await this.verifyAndApply(payment);
    } else {
      outcome = {
        state: PaymentService.stateOf(payment),
        payment,
        message: PaymentService.terminalMessage(payment),
      };
    }
    const p = outcome.payment;

    // انقضای بستهٔ اعمال‌شده (از ردیف سفارش با همان trackId — برای پیام موفق)
    let expiresAt: Date | null = outcome.expiresAt ?? null;
    if (!expiresAt && p.purpose === 'package' && outcome.state === 'paid' && p.trackId) {
      const order = await this.prisma.packageOrder.findFirst({
        where: { trackId: p.trackId },
        select: { expiresAt: true },
      });
      expiresAt = order?.expiresAt ?? null;
    }

    const plan =
      p.purpose === 'package'
        ? await this.packages.findPlanByKey(p.planKey ?? '').catch(() => null)
        : null;

    return {
      /** paid | failed | canceled | pending | error */
      state: outcome.state,
      purpose: p.purpose,
      amount: p.amount,
      /** فقط wallet: شارژ نهایی (با درصد اضافه) */
      charge: p.charge,
      bonusPercent: p.bonusPercent,
      /** فقط package */
      planKey: p.planKey,
      planTitle: plan?.title ?? null,
      months: p.months,
      discountPercent: p.discountPercent,
      /** وضعیت خام سند — pending|paid|failed|canceled|amount_mismatch */
      status: p.status,
      refNumber: p.refNumber,
      cardNumber: p.cardNumber,
      paidAt: p.paidAt,
      createdAt: p.createdAt,
      expiresAt,
      /** پیام فارسی وضعیت (خطای دقیق زیبال) — null در موفقیت */
      message: outcome.message ?? null,
    };
  }
}
