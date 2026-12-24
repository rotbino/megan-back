import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import { AppError } from '../common/errors/app-error';
import { SiteSettingsService } from '../site-settings/site-settings.service';

/**
 * چت عمومی سایت (۲۴-۱۲) — سرویس مشترک ویجت عمومی و کنسول اپراتور.
 *
 * پیام‌ها همان SupportMessage‌اند؛ این سرویس فقط «درِ عمومی» همان گفتگوست:
 *  • وضعیت (روشن/خاموش) از SiteSetting.data.siteChatEnabled — ادمین می‌تواند
 *    مثلاً جمعه‌ها خاموشش کند.
 *  • مهمان: با شماره + نام یک گفتگوی SupportMessage باز می‌کند (بدون ثبت‌نام)؛
 *    پیام اول با senderRole='user' ثبت می‌شود و اپراتور همان‌جا جواب می‌دهد.
 *    اگر بعداً با همان شماره عضو شود، تاریخچه‌اش همان است — بی‌درز.
 *  • اپراتور: کاربر عادی با role='CHAT_OPERATOR' (سعید یوسفی ۰۹۱۹۶۴۲۱۲۶۴) —
 *    از صفحهٔ جدا /site-chat لیست/پیام/پاسخ + بج منتظران.
 *  • بج: شمار گفتگوهایی که آخرین پیامشان از کاربر و خوانده‌نشده است.
 */
@Injectable()
export class SiteChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SiteSettingsService,
  ) {}

  // ─── وضعیت روشن/خاموش ─────────────────────────────────────────────────────

  /** چت عمومی روشن است؟ (پیش‌فرض روشن) — ادمین خاموش/روشن می‌کند */
  async isEnabled(): Promise<boolean> {
    const doc = await this.prisma.siteSetting.findUnique({ where: { id: 'main' } });
    const v = (doc?.data as Record<string, unknown> | null)?.siteChatEnabled;
    return v !== false; // undefined/true → روشن
  }

  async setEnabled(enabled: boolean): Promise<boolean> {
    const doc = await this.prisma.siteSetting.findUnique({ where: { id: 'main' } });
    const data = {
      ...(doc?.data as Record<string, unknown> | null ?? {}),
      siteChatEnabled: enabled,
    };
    await this.prisma.siteSetting.upsert({
      where: { id: 'main' },
      create: { id: 'main', data: data as never },
      update: { data: data as never },
    });
    return enabled;
  }

  /** ویجت عمومی — وضعیت برای فرانت (تنها چیزی که مهمان لازم دارد) */
  async publicStatus() {
    return { enabled: await this.isEnabled() };
  }

  // ─── سمت کاربر/مهمان ───────────────────────────────────────────────────────

  /**
   * گفتگوی چت عمومی من (کاربر واردشده) — همان SupportMessage، خوانده‌نشده‌های
   * پاسخ اپراتور جدا شمرده می‌شود. خواندن واقعی با markRead صریح (تب مرئی).
   */
  async myConversation(userId: string, markRead: boolean) {
    const [messages, unread] = await Promise.all([
      this.prisma.supportMessage.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        take: 100,
      }),
      this.prisma.supportMessage.count({
        where: { userId, senderRole: 'admin', readAt: null },
      }),
    ]);
    if (markRead && unread > 0) {
      await this.prisma.supportMessage.updateMany({
        where: { userId, senderRole: 'admin', readAt: null },
        data: { readAt: new Date() },
      });
    }
    return { messages: messages.map(toChatMessage), unread };
  }

  /** ارسال پیام کاربر/ویجت — همان SupportMessage.sendMessage بدون فایل */
  async sendFromUser(userId: string, text: string) {
    const t = text.trim();
    if (t.length < 2) throw AppError.badRequest('متن پیام خیلی کوتاه است.', 'CHAT_TEXT_SHORT');
    if (t.length > 1000) throw AppError.badRequest('متن پیام طولانی است.', 'CHAT_TEXT_LONG');
    const msg = await this.prisma.supportMessage.create({
      data: { userId, senderRole: 'user', text: t, readAt: null },
    });
    return toChatMessage(msg);
  }

  /**
   * مهمان: شروع گفتگو با شماره + نام — پیام اول ثبت می‌شود؛ اپراتور در
   * کنسول همان گفتگو را می‌بیند. اگر شماره عضو باشد به همان حساب می‌چسبد
   * (تاریخچه یکی می‌ماند). اگر شماره عضو نبود حسابِ خالیِ هم‌شمار ساخته
   * می‌شود تا گفتگو در سیستم باشد؛ عضویت واقعی بعد از ورود همان شماره است.
   */
  async sendFromGuest(input: { phone: string; name?: string; text: string }) {
    if (!(await this.isEnabled())) {
      throw AppError.forbidden('چت پشتیبانی موقتاً خاموش است.');
    }
    const phone = input.phone.replace(/\D/g, '');
    if (!/^09\d{9}$/.test(phone)) {
      throw AppError.badRequest('شماره موبایل معتبر نیست (۰۹xxxxxxxxx).', 'CHAT_PHONE_INVALID');
    }
    const t = (input.text ?? '').trim();
    if (t.length < 2) throw AppError.badRequest('متن پیام خیلی کوتاه است.', 'CHAT_TEXT_SHORT');
    if (t.length > 1000) throw AppError.badRequest('متن پیام طولانی است.', 'CHAT_TEXT_LONG');

    // حساب: عضو موجود یا ساختهٔ سبک برای مهمان (بدون رمز — ورود با شماره است)
    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          phone,
          userName: `guest${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`,
          firstName: (input.name ?? '').trim().slice(0, 60),
          isBuyer: true,
          isActive: true,
        },
      });
    }

    const msg = await this.prisma.supportMessage.create({
      data: { userId: user.id, senderRole: 'user', text: t, readAt: null },
    });
    return { userId: user.id, message: toChatMessage(msg) };
  }

  // ─── سمت اپراتور (کنسول /site-chat) ───────────────────────────────────────

  /** آیا کاربر اپراتور چت است؟ — role='CHAT_OPERATOR' (یا ADMIN) */
  async isOperator(userId: string): Promise<boolean> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isActive: true },
    });
    if (!u || !u.isActive) return false;
    return u.role === 'CHAT_OPERATOR' || u.role === 'ADMIN';
  }

  /**
   * لیست گفتگوها برای اپراتور — آخرین پیام هر کاربر + شمار خوانده‌نشده.
   * گروه‌بندی سبک در حافظه (پیمایش descend + map).
   */
  async operatorThreads() {
    const recent = await this.prisma.supportMessage.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        user: { select: { id: true, phone: true, userName: true, firstName: true, lastName: true } },
      },
    });
    const byUser = new Map<
      string,
      {
        userId: string;
        phone: string;
        name: string;
        lastText: string;
        lastAt: Date;
        lastFrom: 'user' | 'admin';
        unread: number;
      }
    >();
    for (const m of recent) {
      const ex = byUser.get(m.userId);
      if (ex) {
        if (m.senderRole === 'user' && m.readAt == null) ex.unread += 1;
        continue;
      }
      byUser.set(m.userId, {
        userId: m.userId,
        phone: m.user.phone,
        name: [m.user.firstName, m.user.lastName].filter(Boolean).join(' ').trim() || m.user.userName,
        lastText: m.text.slice(0, 120),
        lastAt: m.createdAt,
        lastFrom: m.senderRole === 'user' ? 'user' : 'admin',
        unread: m.senderRole === 'user' && m.readAt == null ? 1 : 0,
      });
    }
    return [...byUser.values()].sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());
  }

  /** پیام‌های یک گفتگو — خواندنِ واقعی: پیام‌های کاربر خوانده‌شده می‌شوند */
  async operatorMessages(operatorId: string, targetUserId: string) {
    if (!(await this.isOperator(operatorId))) {
      throw AppError.forbidden('شما اپراتور چت نیستید.');
    }
    await this.prisma.supportMessage.updateMany({
      where: { userId: targetUserId, senderRole: 'user', readAt: null },
      data: { readAt: new Date() },
    });
    const messages = await this.prisma.supportMessage.findMany({
      where: { userId: targetUserId },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    return messages.map(toChatMessage);
  }

  /** پاسخ اپراتور — همان SupportMessage با senderRole='admin' */
  async operatorReply(operatorId: string, targetUserId: string, text: string) {
    if (!(await this.isOperator(operatorId))) {
      throw AppError.forbidden('شما اپراتور چت نیستید.');
    }
    const t = text.trim();
    if (t.length < 1) throw AppError.badRequest('متن پاسخ خالی است.', 'CHAT_REPLY_EMPTY');
    if (t.length > 1000) throw AppError.badRequest('متن پاسخ طولانی است.', 'CHAT_REPLY_LONG');
    const op = await this.prisma.user.findUnique({ where: { id: operatorId }, select: { userName: true } });
    const msg = await this.prisma.supportMessage.create({
      data: {
        userId: targetUserId,
        senderRole: 'admin',
        adminUsername: op?.userName ?? 'operator',
        text: t,
        readAt: null,
      },
    });
    return toChatMessage(msg);
  }

  /** بج اپراتور — چند گفتگو منتظر پاسخ است (آخرین پیام از کاربر و خوانده‌نشده) */
  async operatorBadge(): Promise<{ awaiting: number }> {
    const unreadGroups = await this.prisma.supportMessage.groupBy({
      by: ['userId'],
      where: { senderRole: 'user', readAt: null },
      _count: { _all: true },
    });
    return { awaiting: unreadGroups.length };
  }
}

/** شکل واحد پیام برای ویجت و کنسول */
function toChatMessage(m: {
  id: string;
  senderRole: string;
  adminUsername?: string | null;
  text: string;
  createdAt: Date;
}): { id: string; from: 'me' | 'support'; name?: string | null; text: string; at: string } {
  return {
    id: m.id,
    from: m.senderRole === 'admin' ? 'support' : 'me',
    name: m.senderRole === 'admin' ? (m.adminUsername ?? 'پشتیبانی آیمچ') : null,
    text: m.text,
    at: m.createdAt.toISOString(),
  };
}
