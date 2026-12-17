/**
 * ─── کلاینت REST درگاه پرداخت زیبال (IPG — پرداخت‌یار) ───────────────────────
 *
 * API زیبال REST با JSON است (help.zibal.ir/ipg):
 *  ۱) POST https://gateway.zibal.ir/v1/request {merchant, amount(ریال),
 *     callbackUrl, description?, mobile?} → {result: 100, trackId}
 *  ۲) ریدایرکت مرورگر کاربر به https://gateway.zibal.ir/start/{trackId}
 *  ۳) پس از پرداخت، مرورگر به callbackUrl با query (trackId, success, status)
 *     برمی‌گردد — این پارامترها فقط «راهنمای UX»اند؛ منبع حقیقت وریفای است.
 *  ۴) POST https://gateway.zibal.ir/v1/verify {merchant, trackId} →
 *     {result: 100, amount, status, refNumber, cardNumber, paidAt, …}
 *
 * سندباکس: مرچنت آزمایشی «zibal» (env ZIBAL_SANDBOX=1).
 * همهٔ فراخوانی‌ها با fetch بومی + سقف زمانی (الگوی ایمپورتر) — بدون axios.
 */

import { zibal } from '../common/config/env';
import { AppError } from '../common/errors/app-error';

/** آدرس‌های درگاه زیبال */
const API_BASE = 'https://gateway.zibal.ir/v1';
const START_URL = 'https://gateway.zibal.ir/start';

/** مرچنت مؤثر — سندباکس مرچنت آزمایشی را می‌گذارد */
export function zibalMerchant(): string {
  return zibal.SANDBOX ? 'zibal' : zibal.MERCHANT;
}

/** پاسخ request زیبال */
export interface ZibalRequestResponse {
  result: number;
  message: string;
  trackId: number;
}

/** پاسخ verify زیبال — فیلدهای اختیاری در حالت‌های ناموفق غایب‌اند */
export interface ZibalVerifyResponse {
  result: number;
  message: string;
  /** مبلغ پرداختی (ریال) — تنها منبع قابل‌اعتماد مبلغ */
  amount?: number;
  /** کد وضعیت پرداخت (۲=پرداخت‌شده، ۳=لغو، −۲=ناموفق، …) */
  status?: number;
  /** شماره پیگیری بانکی */
  refNumber?: number;
  /** کارت ماسک‌شده پرداخت‌کننده */
  cardNumber?: string;
  /** تاریخ پرداخت (قالب زیبال — جلالی) */
  paidAt?: string;
}

/** POST به REST زیبال — خطای شبکه/HTTP → AppError فارسی قابل نمایش */
async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw AppError.badRequest(
      'ارتباط با درگاه پرداخت برقرار نشد؛ لطفاً چند لحظه بعد دوباره تلاش کنید.',
      'ZIBAL_NETWORK',
    );
  }
  if (!res.ok) {
    throw AppError.badRequest(
      'درگاه پرداخت پاسخ معتبری نداد؛ لطفاً چند لحظه بعد دوباره تلاش کنید.',
      'ZIBAL_BAD_RESPONSE',
    );
  }
  return (await res.json()) as T;
}

/** ۱) درخواست پرداخت — مبلغ ریالی؛ خروجی trackId برای شروع پرداخت */
export function zibalRequestPayment(input: {
  /** مبلغ به «ریال» (تومان × ۱۰) */
  amount: number;
  callbackUrl: string;
  description?: string;
  /** موبایل پرداخت‌کننده — در درگاه پیش‌پر می‌شود */
  mobile?: string;
}): Promise<ZibalRequestResponse> {
  return post<ZibalRequestResponse>('request', {
    merchant: zibalMerchant(),
    amount: Math.round(input.amount),
    callbackUrl: input.callbackUrl,
    ...(input.description ? { description: input.description } : {}),
    ...(input.mobile ? { mobile: input.mobile } : {}),
  });
}

/** ۴) وریفای — تک‌بارمصرف؛ ۱۰۰ = موفق، ۲۰۱ = قبلاً وریفای‌شده */
export function zibalVerifyPayment(trackId: string): Promise<ZibalVerifyResponse> {
  return post<ZibalVerifyResponse>('verify', {
    merchant: zibalMerchant(),
    trackId: Number(trackId),
  });
}

/** آدرس صفحهٔ پرداخت زیبال برای trackId */
export function zibalStartUrl(trackId: number | string): string {
  return `${START_URL}/${trackId}`;
}

/** پیام فارسی کدهای result (خروجی request/verify) — جدول رسمی زیبال */
export function zibalResultMessage(code: number): string {
  switch (code) {
    case 100:
      return 'با موفقیت تایید شد.';
    case 102:
      return 'درگاه پرداخت یافت نشد؛ با پشتیبانی تماس بگیرید.';
    case 103:
      return 'درگاه پرداخت غیرفعال است؛ با پشتیبانی تماس بگیرید.';
    case 104:
      return 'درگاه پرداخت نامعتبر است؛ با پشتیبانی تماس بگیرید.';
    case 105:
      return 'مبلغ پرداخت باید بیش از ۱٬۰۰۰ ریال باشد.';
    case 106:
      return 'آدرس بازگشت درگاه نامعتبر است؛ با پشتیبانی تماس بگیرید.';
    case 113:
      return 'مبلغ پرداخت از سقف مجاز درگاه بیشتر است.';
    case 115:
      return 'درگاه پرداخت به دلیل محدودیت امنیتی موقتاً در دسترس نیست؛ با پشتیبانی تماس بگیرید.';
    case 201:
      return 'این تراکنش قبلاً تایید شده است.';
    case 202:
      return 'سفارش پرداخت نشده یا ناموفق بوده است.';
    case 203:
      return 'شناسه تراکنش نامعتبر است.';
    default:
      return `درگاه پرداخت با خطا پاسخ داد (کد ${code}).`;
  }
}

/** پیام فارسی کدهای status وضعیت پرداخت (بازگشت از بانک) — جدول رسمی زیبال */
export function zibalStatusMessage(code: number): string {
  switch (code) {
    case -1:
      return 'پرداخت در انتظار انجام است.';
    case -2:
      return 'پرداخت ناموفق بود — خطای داخلی درگاه.';
    case 1:
      return 'پرداخت شده - تاییدشده.';
    case 2:
      return 'پرداخت شده - در انتظار تایید.';
    case 3:
      return 'پرداخت توسط شما لغو شد.';
    case 4:
      return 'شماره کارت نامعتبر است.';
    case 5:
      return 'موجودی حساب کافی نیست.';
    case 6:
      return 'رمز واردشده اشتباه است.';
    case 7:
      return 'تعداد درخواست‌ها بیش از حد مجاز است.';
    case 8:
      return 'تعداد پرداخت اینترنتی روزانه بیش از حد مجاز است.';
    case 9:
      return 'مبلغ پرداخت اینترنتی روزانه بیش از حد مجاز است.';
    case 10:
      return 'صادرکننده کارت نامعتبر است.';
    case 11:
      return 'خطای سوییچ — لطفاً دوباره تلاش کنید.';
    case 12:
      return 'کارت قابل دسترسی نیست.';
    case 15:
      return 'تراکنش استرداد شده است.';
    case 16:
      return 'تراکنش در حال استرداد است.';
    case 18:
      return 'تراکنش ریورس شده است.';
    default:
      return 'پرداخت ناموفق بود؛ در صورت کسر مبلغ تا ۷۲ ساعت خودکار بازمی‌گردد.';
  }
}
