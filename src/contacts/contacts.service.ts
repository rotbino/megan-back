import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import { AppError } from '../common/errors/app-error';
import type { AuthUser } from '../common/guards';
import type { ContactInputDto } from './dto';

export interface ContactDto {
  id: string;
  name: string | null;
  /** نرمال‌شده — هم‌شکل User.phone برای اعضای ایرانی */
  phone: string;
  /** عضو آیمچ است؟ (تطبیق لحظه‌ای با User.phone) */
  isMember: boolean;
  /** فقط برای اعضا — برای لینک پروفایل/گفتگو در آینده */
  memberUserName: string | null;
  memberAvatarUrl: string | null;
}

/** ردیف دفتر مشتریان (۲۸-۱۲) — مخاطبِ نشان‌شده + سوابق تعامل لحظه‌ای */
export interface CustomerDto {
  id: string;
  name: string | null;
  phone: string;
  /** یادداشت فروشنده — محل تحویل، شرایط خاص و… */
  note: string | null;
  /** عضو آیمچ است (تطبیق شماره) — بدون رضایتش تماس/چت نمایش نمی‌شود */
  isMember: boolean;
  memberUserName: string | null;
  memberFirstName: string | null;
  memberLastName: string | null;
  memberAvatarUrl: string | null;
  /** استعلام‌های دریافتی من از این مشتری */
  inquiriesCount: number;
  lastInquiryAt: string | null;
}

/**
 * ─── مخاطبین گوشی (۴-۱۱) ────────────────────────────────────────────────────
 * «ارسال به مخاطبین» — دکمهٔ فقط-موبایل جعبهٔ اشتراک: مخاطبین گوشی با
 * Contact Picker مرورگر (Android Chrome) یک‌بار خوانده و اینجا ذخیره
 * می‌شوند؛ از آن پس همیشه در آیمچ در دسترس‌اند. اعضا متمایز دیده می‌شوند
 * و بقیه دکمهٔ «دعوت به آیمچ» (پیامک) می‌گیرند.
 */
@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  /** نرمال‌سازی شمارهٔ ایرانی به شکل User.phone (09xxxxxxxxx) — ارقام فارسی،
   *  +98/0098/98 و جداکننده‌ها همه پاک می‌شوند؛ غیرایرانی = ارقام خام */
  static normalizePhone(raw: string): string {
    const fa = '۰۱۲۳۴۵۶۷۸۹';
    let s = (raw ?? '')
      .trim()
      .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)))
      .replace(/[\s\-().]/g, '');
    if (s.startsWith('+')) s = s.slice(1);
    if (s.startsWith('00')) s = s.slice(2);
    if (/^989\d{9}$/.test(s)) s = `0${s.slice(2)}`;
    if (/^9\d{9}$/.test(s)) s = `0${s}`;
    return s;
  }

  /** POST /contacts/import — upsert دسته‌ای مخاطبین گوشی من */
  async importContacts(user: AuthUser, dto: { items: ContactInputDto[] }): Promise<{ imported: number }> {
    // نرمال + حذف تکراری/خالی — idempotent (بارها «لود یک‌باره» بی‌ضرر است)
    const byPhone = new Map<string, string | null>();
    for (const it of dto.items) {
      const phone = ContactsService.normalizePhone(it.phone);
      if (!/^\d{4,24}$/.test(phone)) continue; // حروف/کوتاه — بی‌صدا رد
      const name = it.name?.trim().slice(0, 80) || null;
      // اولین نام پر مقدار برنده می‌شود (رکوردهای بعدی همان شماره فقط نام خالی را پر می‌کنند)
      if (!byPhone.has(phone) || (!byPhone.get(phone) && name)) byPhone.set(phone, name);
    }
    if (byPhone.size === 0) throw AppError.badRequest('مخاطب معتبری برای ذخیره ارسال نشد.', 'NO_VALID_CONTACTS');

    let imported = 0;
    for (const [phone, name] of byPhone) {
      const existing = await this.prisma.contact.findUnique({
        where: { userId_phone: { userId: user.id, phone } },
        select: { id: true, name: true },
      });
      if (existing) {
        // نام گوشی را به‌روز کن اگر جدید مقدار دارد و قدیمی ندارد
        if (name && !existing.name) {
          await this.prisma.contact.update({ where: { id: existing.id }, data: { name } });
        }
      } else {
        await this.prisma.contact.create({ data: { userId: user.id, phone, name } });
        imported++;
      }
    }
    return { imported };
  }

  /** GET /contacts — لیست مخاطبین من + عضویت لحظه‌ای در آیمچ */
  async getMyContacts(user: AuthUser): Promise<{ items: ContactDto[]; total: number }> {
    const rows = await this.prisma.contact.findMany({
      where: { userId: user.id },
      orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
      take: 500,
    });
    if (rows.length === 0) return { items: [], total: 0 };

    // تطبیق عضویت — گروهی روی شماره‌ها
    const members = await this.prisma.user.findMany({
      where: { phone: { in: rows.map((r) => r.phone) } },
      select: { phone: true, userName: true, avatarUrl: true, isActive: true },
    });
    const memberByPhone = new Map(members.filter((m) => m.isActive).map((m) => [m.phone, m]));

    return {
      items: rows.map((r) => {
        const m = memberByPhone.get(r.phone);
        return {
          id: r.id,
          name: r.name,
          phone: r.phone,
          isMember: Boolean(m),
          memberUserName: m?.userName ?? null,
          memberAvatarUrl: m?.avatarUrl ?? null,
        };
      }),
      total: rows.length,
    };
  }

  /** DELETE /contacts/:id — حذف یک مخاطب از لیست من */
  async deleteContact(user: AuthUser, id: string): Promise<{ deleted: true }> {
    const c = await this.prisma.contact.findUnique({ where: { id }, select: { userId: true } });
    if (!c || c.userId !== user.id) throw AppError.notFound('مخاطب یافت نشد.');
    await this.prisma.contact.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── دفتر مشتریان (۲۸-۱۲ «کاتالوگ حرفه‌ای») ────────────────────────────
  // همان ردیف‌های Contact با نشان isCustomer — یک لیست تلفنی واحد که هم در
  // «ارسال به مخاطبین» هم در دفتر مشتریان می‌نشیند. سوابق هر مشتری (استعلام/
  // پیش‌فاکتور) از تطبیق شماره با User.phone در لحظهٔ خواندن ساخته می‌شود.

  /** POST /contacts/listCustomers — دفتر مشتریان من + سوابق تعامل */
  async listCustomers(user: AuthUser): Promise<{ items: CustomerDto[]; total: number }> {
    const rows = await this.prisma.contact.findMany({
      where: { userId: user.id, isCustomer: true },
      orderBy: [{ createdAt: 'desc' }],
      take: 200,
    });
    if (rows.length === 0) return { items: [], total: 0 };

    // عضویت در آیمچ + سوابق استعلام — گروهی روی شماره‌ها
    const members = await this.prisma.user.findMany({
      where: { phone: { in: rows.map((r) => r.phone) } },
      select: { id: true, phone: true, userName: true, firstName: true, lastName: true, avatarUrl: true, isActive: true },
    });
    const memberByPhone = new Map(members.filter((m) => m.isActive).map((m) => [m.phone, m]));

    const memberIds = [...new Set([...memberByPhone.values()].map((m) => m.id))];
    const inquiryGroups =
      memberIds.length > 0
        ? await this.prisma.catalogInquiry.groupBy({
            by: ['buyerId'],
            where: { sellerId: user.id, buyerId: { in: memberIds } },
            _count: { _all: true },
            _max: { createdAt: true },
          })
        : [];
    const inquiryByBuyer = new Map(inquiryGroups.map((g) => [g.buyerId, g]));

    const items: CustomerDto[] = rows.map((r) => {
      const m = memberByPhone.get(r.phone);
      const inq = m ? inquiryByBuyer.get(m.id) : undefined;
      return {
        id: r.id,
        name: r.name,
        phone: r.phone,
        note: r.note ?? null,
        isMember: Boolean(m),
        memberUserName: m?.userName ?? null,
        memberFirstName: m?.firstName ?? null,
        memberLastName: m?.lastName ?? null,
        memberAvatarUrl: m?.avatarUrl ?? null,
        inquiriesCount: inq?._count._all ?? 0,
        lastInquiryAt: inq?._max.createdAt ? new Date(inq._max.createdAt).toISOString() : null,
      };
    });
    return { items, total: items.length };
  }

  /** POST /contacts/addCustomer — افزودن مشتری دستی (upsert با نشان مشتری) */
  async addCustomer(user: AuthUser, dto: { name?: string; phone: string; note?: string }): Promise<CustomerDto> {
    const phone = ContactsService.normalizePhone(dto.phone);
    if (!/^\d{4,24}$/.test(phone)) throw AppError.badRequest('شماره مشتری معتبر نیست.', 'BAD_PHONE');
    const name = dto.name?.trim().slice(0, 80) || null;
    const note = dto.note?.trim().slice(0, 500) || null;
    const saved = await this.prisma.contact.upsert({
      where: { userId_phone: { userId: user.id, phone } },
      create: { userId: user.id, phone, name, note, isCustomer: true },
      update: { isCustomer: true, ...(name ? { name } : {}), ...(note ? { note } : {}) },
    });
    return this.oneCustomer(saved);
  }

  /** POST /contacts/importCustomers — مخاطبین گزینش‌شدهٔ گوشی به‌عنوان مشتری */
  async importCustomers(
    user: AuthUser,
    dto: { items: { name?: string; phone: string }[] },
  ): Promise<{ imported: number }> {
    const byPhone = new Map<string, string | null>();
    for (const it of dto.items) {
      const phone = ContactsService.normalizePhone(it.phone);
      if (!/^\d{4,24}$/.test(phone)) continue;
      const name = it.name?.trim().slice(0, 80) || null;
      if (!byPhone.has(phone) || (!byPhone.get(phone) && name)) byPhone.set(phone, name);
    }
    if (byPhone.size === 0) throw AppError.badRequest('مخاطب معتبری برای ذخیره ارسال نشد.', 'NO_VALID_CONTACTS');

    let imported = 0;
    for (const [phone, name] of byPhone) {
      const existing = await this.prisma.contact.findUnique({
        where: { userId_phone: { userId: user.id, phone } },
        select: { id: true, name: true },
      });
      if (existing) {
        await this.prisma.contact.update({
          where: { id: existing.id },
          data: {
            isCustomer: true,
            ...(name && !existing.name ? { name } : {}),
          },
        });
      } else {
        await this.prisma.contact.create({
          data: { userId: user.id, phone, name, isCustomer: true },
        });
        imported++;
      }
    }
    return { imported };
  }

  /** POST /contacts/updateCustomer — ویرایش نام/یادداشت */
  async updateCustomer(
    user: AuthUser,
    id: string,
    dto: { name?: string; note?: string },
  ): Promise<CustomerDto> {
    const c = await this.prisma.contact.findUnique({ where: { id }, select: { userId: true } });
    if (!c || c.userId !== user.id) throw AppError.notFound('مشتری یافت نشد.');
    const saved = await this.prisma.contact.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim().slice(0, 80) || null } : {}),
        ...(dto.note !== undefined ? { note: dto.note.trim().slice(0, 500) || null } : {}),
      },
    });
    return this.oneCustomer(saved);
  }

  /** POST /contacts/setCustomerFlag — برداشتن نشان (مخاطب حذف نمی‌شود) */
  async setCustomerFlag(user: AuthUser, id: string, isCustomer: boolean): Promise<{ isCustomer: boolean }> {
    const c = await this.prisma.contact.findUnique({ where: { id }, select: { userId: true } });
    if (!c || c.userId !== user.id) throw AppError.notFound('مخاطب یافت نشد.');
    await this.prisma.contact.update({ where: { id }, data: { isCustomer } });
    return { isCustomer };
  }

  /** یک رکورد Contact → CustomerDto با تطبیق لحظه‌ای عضویت/سوابق */
  private async oneCustomer(
    row: { id: string; userId: string; name: string | null; phone: string; note: string | null },
  ): Promise<CustomerDto> {
    const member = await this.prisma.user.findFirst({
      where: { phone: row.phone, isActive: true },
      select: { id: true, userName: true, firstName: true, lastName: true, avatarUrl: true },
    });
    let inquiriesCount = 0;
    let lastInquiryAt: string | null = null;
    if (member) {
      const agg = await this.prisma.catalogInquiry.aggregate({
        where: { sellerId: row.userId, buyerId: member.id },
        _count: { _all: true },
        _max: { createdAt: true },
      });
      inquiriesCount = agg._count._all;
      lastInquiryAt = agg._max.createdAt ? new Date(agg._max.createdAt).toISOString() : null;
    }
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      note: row.note,
      isMember: Boolean(member),
      memberUserName: member?.userName ?? null,
      memberFirstName: member?.firstName ?? null,
      memberLastName: member?.lastName ?? null,
      memberAvatarUrl: member?.avatarUrl ?? null,
      inquiriesCount,
      lastInquiryAt,
    };
  }
}
