/**
 * توکن دعوتِ ورود مستقیم پنل (خواستهٔ مالک ۱-۲ — بازطراحی نهایی فلوی دعوت).
 *
 * کارشناس فروش از پنل بازاریابی «ارسال لینک دعوت» را می‌زند؛ لینکی که برای
 * فروشنده فرستاده می‌شود با این توکن امضا می‌شود؛ فروشنده فقط روی لینک
 * کلیک می‌کند → POST /auth/inviteLogin همان لحظه او را وارد می‌کند و فرانت
 * مستقیم به فهرست محصولات خودش می‌برد — بدون شماره و بدون رمز (رمز بعداً
 * از بنر قرمز پنل خواسته می‌شود و دیگر بیرون انداخته نمی‌شود).
 *
 * توکن = HMAC-SHA256 با همان راز JWT سایت؛ بدون جدول و بدون state:
 *   payload = { sub, ref, purpose, exp }
 *   توکن    = base64url(JSON payload) + '.' + base64url(hmac)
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

const PURPOSE = 'invite-login';

/** ساخت توکن دعوت برای کاربر (sub) با کد دعوت کارشناس فروش (ref) */
export function signInviteToken(input: { sub: string; ref?: string | null }): string {
  const payload = {
    sub: input.sub,
    ref: input.ref ?? null,
    purpose: PURPOSE,
    exp: Math.floor(Date.now() / 1000) + INVITE_TOKEN_TTL_SEC,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', env.JWT_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

/** بررسی توکن دعوت — امضا/انقضا/purpose؛ نامعتبر = null (بدون پرتاب) */
export function verifyInviteToken(token: string): { sub: string; ref: string | null } | null {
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
