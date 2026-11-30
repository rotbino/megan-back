/**
 * توکن دعوتِ ورود مستقیم پنل (خواستهٔ مالک ۱-۲ — بازطراحی نهایی فلوی دعوت).
 *
 * کارشناس فروش از پنل بازاریابی «ارسال لینک دعوت» را می‌زند؛ لینکی که برای
 * فروشنده فرستاده می‌شود با این توکن امضا می‌شود؛ فروشنده فقط روی لینک
 * کلیک می‌کند → POST /auth/inviteLogin همان لحظه او را وارد می‌کند و فرانت
 * مستقیم به فهرست محصولات خودش می‌برد — بدون شماره و بدون رمز (رمز بعداً
 * از بنر قرمز پنل خواسته می‌شود و دیگر بیرون انداخته نمی‌شود).
 *
 * ── فرمت v2 فشرده (خواستهٔ مالک ۱-۱۲: «لینک تا حد امکان کوتاه» — هزینهٔ
 * پیامک، ترسِ لینک طولانی) ──
 *   payload باینری ۲۰ بایت:
 *     [0..12)  ObjectId کاربر (sub)
 *     [12..16) کد دعوت معرف به‌صورت uint32 (0 = بدون معرف)
 *     [16..20) انقضا epoch ثانیه uint32
 *   امضا: HMAC-SHA256(payload) بریده به ۱۰ بایت (۸۰ بیت — بالاتر از
 *   حداقل ۶۴ بیتی NIST برای چنین توکنی)
 *   توکن = base64url(payload ‖ tag) بدون جداکننده و بدون padding
 *        = دقیقاً ۴۰ کاراکتر (قبلاً ~۱۶۰ بود)
 *   purpose ضمنی است — خود فرمت باینری این معنا را می‌رساند.
 *
 * فرمت قدیمی (JSON+نقطه) هنوز در verify پذیرفته می‌شود تا لینک‌های
 * در جریان قبل از تعویض کار کنند.
 *
 * چندبار-مصرف در بازهٔ اعتبار (۱۴ روز) — پیام‌رسان‌ها برای پیش‌نمایش لینک
 * GET می‌گیرند و یک‌بارمصرف بودن یعنی سوختن تصادفی توکن قبل از کلیک خود
 * فروشنده. هر بار «ارسال لینک» توکن تازه با اعتبار تازه صادر می‌شود.
 * امنیت: توکن بستۀ این کاربر است، با راز سرور امضا شده و عمر محدود دارد؛
 * اگر فروشنده رمز تعیین کرده باشد ورود با رمز همچنان مسیر عادی‌اش است.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from './config/env';

/** اعتبار توکن دعوت — ۱۴ روز */
export const INVITE_TOKEN_TTL_SEC = 14 * 24 * 3600;

/** طول فرمت فشرده — ۲۰ بایت داده + ۱۰ بایت امضا = ۳۰ بایت → base64url ۴۰ کاراکتر */
const COMPACT_LEN = 30;
const PAYLOAD_LEN = 20;
const TAG_LEN = 10;

const PURPOSE = 'invite-login';

/** امضای مشترک هر دو فرمت — HMAC روی دادهٔ امضاشونده */
const tagOf = (data: Buffer): Buffer => createHmac('sha256', env.JWT_SECRET).update(data).digest();

/** ساخت توکن دعوت برای کاربر (sub) با کد دعوت کارشناس فروش (ref) */
export function signInviteToken(input: { sub: string; ref?: string | null }): string {
  const exp = Math.floor(Date.now() / 1000) + INVITE_TOKEN_TTL_SEC;
  // sub باید ObjectId هگز ۲۴تایی باشد — ۱۲ بایت باینری
  if (!/^[0-9a-f]{24}$/.test(input.sub)) throw new Error('شناسهٔ کاربر برای توکن دعوت نامعتبر است');
  // ref کد رفرال عددی ۵ رقمی است؛ غیرعددی/نالی → 0 (بدون معرف)
  const refNum = Number.parseInt(input.ref ?? '', 10);
  const payload = Buffer.alloc(PAYLOAD_LEN);
  payload.write(input.sub, 0, 12, 'hex');
  payload.writeUInt32BE(Number.isFinite(refNum) && refNum > 0 ? Math.min(refNum, 0xffffffff) : 0, 12);
  payload.writeUInt32BE(exp, 16);

  const blob = Buffer.concat([payload, tagOf(payload).subarray(0, TAG_LEN)]);
  return blob.toString('base64url'); // بدون padding — ۴۰ کاراکتر
}

/** بررسی توکن دعوت — امضا/انقضا؛ نامعتبر = null (بدون پرتاب).
 *  هر دو فرمت را می‌شناسد: فشردهٔ جدید (۴۰ کاراکتر) و JSON قدیمی. */
export function verifyInviteToken(token: string): { sub: string; ref: string | null } | null {
  if (!token) return null;

  /* ── فرمت فشردهٔ v2 ── */
  if (!token.includes('.')) {
    try {
      const blob = Buffer.from(token, 'base64url');
      if (blob.length !== COMPACT_LEN) return null;
      const payload = blob.subarray(0, PAYLOAD_LEN);
      const tag = blob.subarray(PAYLOAD_LEN);
      const expect = tagOf(payload).subarray(0, TAG_LEN);
      if (tag.length !== expect.length || !timingSafeEqual(tag, expect)) return null;
      const sub = payload.subarray(0, 12).toString('hex');
      if (!/^[0-9a-f]{24}$/.test(sub)) return null;
      const exp = payload.readUInt32BE(16);
      if (exp * 1000 <= Date.now()) return null;
      const refNum = payload.readUInt32BE(12);
      return { sub, ref: refNum > 0 ? String(refNum) : null };
    } catch {
      return null;
    }
  }

  /* ── فرمت قدیمی JSON+نقطه ── */
  try {
    const dot = token.indexOf('.');
    if (dot <= 0) return null;
    const body = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expect = createHmac('sha256', env.JWT_SECRET).update(body).digest();
    const got = Buffer.from(sig, 'base64url');
    if (got.length !== expect.length || !timingSafeEqual(got, expect)) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      sub?: unknown;
      ref?: unknown;
      purpose?: unknown;
      exp?: unknown;
    };
    if (payload.purpose !== PURPOSE || typeof payload.sub !== 'string' || payload.sub.length === 0) return null;
    const exp = Number(payload.exp);
    if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) return null;
    return { sub: payload.sub, ref: typeof payload.ref === 'string' && payload.ref ? payload.ref : null };
  } catch {
    return null;
  }
}
