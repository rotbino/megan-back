import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { AppError } from '../common/errors/app-error';
import { ChatService } from '../chat/chat.service';
import type { AuthUser } from '../common/guards';
import type {
  CreateInquiryDto,
  ProformaItemDto,
  QuoteProformaDto,
} from './dto';

/** ISO یا null — فرانت با parseServerDate/RelativeTime نمایش می‌دهد */
const fmtIso = (d: Date | null | undefined): string | null => (d ? new Date(d).toISOString() : null);

/** سقف اقلام چت‌خلاصه — پیام خودکار خیلی بلند نشود */
const SUMMARY_MAX_ITEMS = 8;

export interface InquiryItemDtoOut {
  productId: number | null;
  productName: string;
  unit: string;
  quantity: number;
}

export interface ProformaItemOut {
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ProformaDtoOut {
  items: ProformaItemOut[];
  shippingCost: number;
  validDays: number;
  paymentTerms: string | null;
  note: string | null;
  status: string;
  editNote: string | null;
  number: number;
  quotedAt: string | null;
  acceptedAt: string | null;
  /** جمع اقلام (بدون حمل) */
  itemsTotal: number;
  /** جمع نهایی با احتساب حمل */
  total: number;
}

export interface InquiryDtoOut {
  id: string;
  status: string;
  note: string | null;
  threadId: string | null;
  createdAt: string;
  updatedAt: string;
  /** طرف مقابل + خودم — پنل هر دو سمت همان شکل را می‌گیرد */
  seller: { id: string; userName: string; firstName: string; lastName: string; avatarUrl: string | null };
  buyer: { id: string; userName: string; firstName: string; lastName: string; avatarUrl: string | null };
  items: InquiryItemDtoOut[];
  proforma: ProformaDtoOut | null;
}

/** اقلام Json پیش‌فاکتور — شکل ذخیره‌شده */
interface StoredProformaItem {
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
}

/**
 * ─── استعلام/پیش‌فاکتور کاتالوگ (۲۸-۱۲ «کاتالوگ حرفه‌ای») ─────────────────────
 *
 * حلقهٔ کامل: خریدار از صفحهٔ عمومی کاتالوگ سبد استعلام می‌فرستد → فروشنده
 * در پنل با پیش‌فاکتور پاسخ می‌دهد → خریدار تأیید/درخواست اصلاح. ادامهٔ
 * مذاکره در چت موجود؛ هر رویداد چرخه یک پیام خودکارِ شفاف در همان گفتگو
 * می‌نشیند (تا push وب‌پوش هم برسد). برای همهٔ کاربران بدون محدودیت.
 */
@Injectable()
export class InquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
  ) {}

  // ─── خریدار: ثبت استعلام ──────────────────────────────────────────────

  async create(buyer: AuthUser, dto: CreateInquiryDto): Promise<InquiryDtoOut> {
    const seller = await this.prisma.user.findUnique({
      where: { userName: dto.sellerUserName.trim() },
      select: { id: true, userName: true, isActive: true },
    });
    if (!seller || !seller.isActive) throw AppError.notFound('فروشنده یافت نشد.');
    if (seller.id === buyer.id) {
      throw AppError.badRequest('استعلام از کاتالوگ خودتان معنا ندارد.', 'SELF_INQUIRY');
    }

    // ادغام اقلام تکراری + اعتبارسنجی مالکیت/تأیید آگهی‌ها
    const merged = new Map<number, number>();
    for (const it of dto.items) merged.set(it.productId, (merged.get(it.productId) ?? 0) + it.quantity);
    const productIds = [...merged.keys()];
    const rows = await this.prisma.product.findMany({
      where: { id: { in: productIds }, userId: seller.id, status: 'confirmed', ownerPaused: false },
      select: { id: true, productName: true, unit: true, minSaleAmount: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const id of productIds) {
      const p = byId.get(id);
      if (!p) throw AppError.badRequest('یکی از کالاهای انتخابی در این کاتالوگ یافت نشد.', 'INQUIRY_PRODUCT_MISSING');
      const qty = merged.get(id)!;
      if (qty < p.minSaleAmount) {
        throw AppError.badRequest(
          `«${p.productName}»: حداقل سفارش ${p.minSaleAmount.toLocaleString('fa-IR')} ${p.unit} است.`,
          'INQUIRY_BELOW_MIN',
        );
      }
    }

    const inquiry = await this.prisma.catalogInquiry.create({
      data: {
        sellerId: seller.id,
        buyerId: buyer.id,
        note: dto.note?.trim() || null,
        status: 'new',
        items: {
          create: productIds.map((id) => ({
            productId: id,
            productName: byId.get(id)!.productName,
            unit: byId.get(id)!.unit,
            quantity: merged.get(id)!,
          })),
        },
      },
      include: this.listInclude(),
    });

    // گفتگوی مستقیم خریدار↔فروشنده (بدون آگهی زمینه) + پیام خودکار
    const final = await this.attachThreadAndNotify(inquiry, buyer, 'create');
    return this.toDto(final);
  }

  // ─── لیست‌ها ───────────────────────────────────────────────────────────

  /** استعلام‌های دریافتی من (فروشنده) — جدیدترین اول */
  async getForSeller(user: AuthUser): Promise<{ items: InquiryDtoOut[]; total: number; newCount: number }> {
    const [rows, total, newCount] = await Promise.all([
      this.prisma.catalogInquiry.findMany({
        where: { sellerId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: this.listInclude(),
      }),
      this.prisma.catalogInquiry.count({ where: { sellerId: user.id } }),
      this.prisma.catalogInquiry.count({ where: { sellerId: user.id, status: 'new' } }),
    ]);
    return { items: rows.map((r) => this.toDto(r)), total, newCount };
  }

  /** استعلام‌های ارسالی من (خریدار) — جدیدترین اول */
  async getForBuyer(user: AuthUser): Promise<{ items: InquiryDtoOut[]; total: number }> {
    const [rows, total] = await Promise.all([
      this.prisma.catalogInquiry.findMany({
        where: { buyerId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: this.listInclude(),
      }),
      this.prisma.catalogInquiry.count({ where: { buyerId: user.id } }),
    ]);
    return { items: rows.map((r) => this.toDto(r)), total };
  }

  // ─── فروشنده: صدور/بازصدور پیش‌فاکتور ──────────────────────────────────

  async quote(seller: AuthUser, dto: QuoteProformaDto): Promise<InquiryDtoOut> {
    const inquiry = await this.ownInquiry(seller, dto.inquiryId, 'seller');
    if (inquiry.status === 'accepted') {
      throw AppError.badRequest('این استعلام قبلاً تأیید شده است؛ پیش‌فاکتور قابل تغییر نیست.', 'PROFORMA_LOCKED');
    }
    if (inquiry.status === 'cancelled') {
      throw AppError.badRequest('این استعلام لغو شده است.', 'INQUIRY_CANCELLED');
    }

    const items: StoredProformaItem[] = dto.items.map((it) => ({
      productName: it.productName.trim().slice(0, 120),
      unit: it.unit.trim().slice(0, 20),
      quantity: it.quantity,
      unitPrice: it.unitPrice,
    }));
    const itemsTotal = items.reduce((a, it) => a + it.quantity * it.unitPrice, 0);

    const existing = inquiry.proforma;
    // بازصدور فقط بعد از «درخواست اصلاح» نسخه را جلو می‌برد (v1 → v2 → …)
    const nextNumber = existing ? existing.number + 1 : 1;

    await this.prisma.proformaInvoice.upsert({
      where: { inquiryId: inquiry.id },
      create: {
        inquiryId: inquiry.id,
        items: items as unknown as Prisma.InputJsonValue,
        shippingCost: dto.shippingCost ?? 0,
        validDays: dto.validDays ?? 7,
        paymentTerms: dto.paymentTerms?.trim() || null,
        note: dto.note?.trim() || null,
        status: 'sent',
        number: nextNumber,
        quotedAt: new Date(),
      },
      update: {
        items: items as unknown as Prisma.InputJsonValue,
        shippingCost: dto.shippingCost ?? 0,
        validDays: dto.validDays ?? 7,
        paymentTerms: dto.paymentTerms?.trim() || null,
        note: dto.note?.trim() || null,
        status: 'sent',
        editNote: null,
        number: nextNumber,
        quotedAt: new Date(),
      },
    });

    await this.prisma.catalogInquiry.update({
      where: { id: inquiry.id },
      data: { status: 'quoted' },
    });

    const fresh = await this.prisma.catalogInquiry.findUniqueOrThrow({
      where: { id: inquiry.id },
      include: this.listInclude(),
    });
    await this.notifyChat(fresh, 'quote', itemsTotal);
    return this.toDto(fresh);
  }

  // ─── خریدار: تأیید / درخواست اصلاح / لغو ────────────────────────────────

  /** تأیید پیش‌فاکتور — سند می‌بندد و چرخه تمام می‌شود */
  async accept(buyer: AuthUser, inquiryId: string): Promise<InquiryDtoOut> {
    const inquiry = await this.ownInquiry(buyer, inquiryId, 'buyer');
    const pf = await this.assertProforma(inquiry, 'sent');
    await this.prisma.proformaInvoice.update({
      where: { id: pf.id },
      data: { status: 'accepted', acceptedAt: new Date() },
    });
    await this.prisma.catalogInquiry.update({
      where: { id: inquiry.id },
      data: { status: 'accepted' },
    });
    const fresh = await this.reload(inquiry.id);
    await this.notifyChat(fresh, 'accept');
    return this.toDto(fresh);
  }

  /** درخواست اصلاح پیش‌فاکتور — فروشنده نسخهٔ بعدی را صادر می‌کند */
  async requestEdit(buyer: AuthUser, inquiryId: string, note: string): Promise<InquiryDtoOut> {
    const inquiry = await this.ownInquiry(buyer, inquiryId, 'buyer');
    const pf = await this.assertProforma(inquiry, 'sent');
    await this.prisma.proformaInvoice.update({
      where: { id: pf.id },
      data: { status: 'edit_requested', editNote: note.trim().slice(0, 500) },
    });
    const fresh = await this.reload(inquiry.id);
    await this.notifyChat(fresh, 'requestEdit');
    return this.toDto(fresh);
  }

  /** لغو توسط خریدار — فقط قبل از تأیید */
  async cancelByBuyer(buyer: AuthUser, inquiryId: string): Promise<InquiryDtoOut> {
    const inquiry = await this.ownInquiry(buyer, inquiryId, 'buyer');
    if (inquiry.status === 'accepted') {
      throw AppError.badRequest('این استعلام تأیید شده و قابل لغو نیست.', 'PROFORMA_LOCKED');
    }
    if (inquiry.status === 'cancelled') return this.toDto(inquiry);
    await this.prisma.catalogInquiry.update({
      where: { id: inquiry.id },
      data: { status: 'cancelled' },
    });
    const fresh = await this.reload(inquiry.id);
    await this.notifyChat(fresh, 'cancel');
    return this.toDto(fresh);
  }

  /** رد/لغو توسط فروشنده */
  async declineBySeller(seller: AuthUser, inquiryId: string): Promise<InquiryDtoOut> {
    const inquiry = await this.ownInquiry(seller, inquiryId, 'seller');
    if (inquiry.status === 'accepted') {
      throw AppError.badRequest('این استعلام تأیید شده و قابل رد نیست.', 'PROFORMA_LOCKED');
    }
    if (inquiry.status === 'cancelled') return this.toDto(inquiry);
    await this.prisma.catalogInquiry.update({
      where: { id: inquiry.id },
      data: { status: 'cancelled' },
    });
    const fresh = await this.reload(inquiry.id);
    await this.notifyChat(fresh, 'decline');
    return this.toDto(fresh);
  }

  // ─── خصوصی ─────────────────────────────────────────────────────────────

  private listInclude() {
    return {
      items: true,
      proforma: true,
      seller: { select: { id: true, userName: true, firstName: true, lastName: true, avatarUrl: true } },
      buyer: { select: { id: true, userName: true, firstName: true, lastName: true, avatarUrl: true } },
    } satisfies Prisma.CatalogInquiryInclude;
  }

  private async reload(id: string) {
    return this.prisma.catalogInquiry.findUniqueOrThrow({
      where: { id },
      include: this.listInclude(),
    });
  }

  /** مالکیت استعلام — side='seller' یعنی فقط صاحب کاتالوگ، 'buyer' یعنی فرستنده */
  private async ownInquiry(user: AuthUser, inquiryId: string, side: 'seller' | 'buyer') {
    const inquiry = await this.prisma.catalogInquiry.findUnique({
      where: { id: inquiryId },
      include: this.listInclude(),
    });
    if (!inquiry) throw AppError.notFound('استعلام یافت نشد.');
    if (side === 'seller' && inquiry.sellerId !== user.id) {
      throw AppError.forbidden('این استعلام متعلق به کاتالوگ شما نیست.');
    }
    if (side === 'buyer' && inquiry.buyerId !== user.id) {
      throw AppError.forbidden('این استعلام متعلق به شما نیست.');
    }
    return inquiry;
  }

  private assertProforma(
    inquiry: { proforma: { status: string; id: string } | null },
    expected: string,
  ) {
    if (!inquiry.proforma) {
      throw AppError.badRequest('برای این استعلام هنوز پیش‌فاکتوری صادر نشده است.', 'NO_PROFORMA');
    }
    if (inquiry.proforma.status !== expected) {
      throw AppError.badRequest('این پیش‌فاکتور در وضعیت قابل انجام این کار نیست.', 'PROFORMA_STATE');
    }
    return inquiry.proforma;
  }

  /** ساخت گفتگو (در صورت نبود) + پیام خودکار رویداد — هرگز جریان اصلی را نمی‌شکند */
  private async attachThreadAndNotify<
    T extends {
      id: string;
      threadId: string | null;
      status: string;
      note: string | null;
      items: { productName: string; unit: string; quantity: number }[];
      proforma: { number: number; shippingCost: number; items: unknown } | null;
      seller: { id: string; userName: string };
      buyer: { id: string; userName: string };
    },
  >(inquiry: T, actor: AuthUser, event: 'create'): Promise<T> {
    try {
      const thread = await this.chat.startThread(actor, { userName: inquiry.seller.userName });
      await this.prisma.catalogInquiry.update({
        where: { id: inquiry.id },
        data: { threadId: thread.id },
      });
      const withThread = { ...inquiry, threadId: thread.id };
      await this.notifyChat(withThread, event);
      return withThread;
    } catch {
      // چت پایین/خطا — استعلام بدون پیام هم معتبر است
      return inquiry;
    }
  }

  /** پیام خودکار رویدادهای چرخه — فرستنده = بازیگرِ رویداد (شفاف، بدون جعل) */
  private async notifyChat(
    inquiry: {
      id: string;
      threadId: string | null;
      status: string;
      note: string | null;
      items: { productName: string; unit: string; quantity: number }[];
      proforma: { number: number; shippingCost: number; items: unknown } | null;
      seller: { userName: string; id: string };
      buyer: { id: string; userName: string };
    },
    event: 'create' | 'quote' | 'accept' | 'requestEdit' | 'cancel' | 'decline',
    itemsTotal?: number,
  ) {
    if (!inquiry.threadId) return;
    const actor: AuthUser =
      event === 'create' || event === 'accept' || event === 'requestEdit' || event === 'cancel'
        ? { id: inquiry.buyer.id, phone: '', role: 'USER' }
        : { id: inquiry.seller.id, phone: '', role: 'USER' };

    let text: string;
    switch (event) {
      case 'create': {
        const lines = inquiry.items
          .slice(0, SUMMARY_MAX_ITEMS)
          .map((it) => `• ${it.productName} — ${it.quantity.toLocaleString('fa-IR')} ${it.unit}`);
        const more =
          inquiry.items.length > SUMMARY_MAX_ITEMS
            ? `\n• و ${inquiry.items.length - SUMMARY_MAX_ITEMS} قلم دیگر`
            : '';
        text = `درخواست استعلام قیمت برای ${inquiry.items.length.toLocaleString('fa-IR')} کالا از کاتالوگ شما ثبت شد:\n${lines.join('\n')}${more}${
          inquiry.note ? `\nیادداشت خریدار: ${inquiry.note}` : ''
        }\n(پیام خودکار — پاسخ از پنل فروشنده، بخش «کاتالوگ من» یا همین گفتگو)`;
        break;
      }
      case 'quote': {
        text = `پیش‌فاکتور برای استعلام شما صادر شد${itemsTotal != null ? ` — جمع اقلام: ${itemsTotal.toLocaleString('fa-IR')} تومان` : ''}${
          inquiry.proforma && inquiry.proforma.shippingCost > 0
            ? ` (به‌علاوهٔ حمل ${inquiry.proforma.shippingCost.toLocaleString('fa-IR')} تومان)`
            : ''
        }.\nسند کامل: پنل → استعلام‌های من\n(پیام خودکار)`;
        break;
      }
      case 'accept':
        text = `پیش‌فاکتور شمارهٔ ${(inquiry.proforma?.number ?? 1).toLocaleString('fa-IR')} تأیید شد. سپاس!\n(پیام خودکار)`;
        break;
      case 'requestEdit':
        text = `درخواست اصلاح پیش‌فاکتور ثبت شد. فروشنده نسخهٔ جدید صادر می‌کند.\n(پیام خودکار)`;
        break;
      case 'cancel':
        text = `استعلام توسط خریدار لغو شد.\n(پیام خودکار)`;
        break;
      default:
        text = `استعلام توسط فروشنده بسته شد.\n(پیام خودکار)`;
        break;
    }

    try {
      await this.chat.sendMessage(actor, { threadId: inquiry.threadId, text });
    } catch {
      // آتش‌وفراموش — رویداد اصلی مهم‌تر از پیام است
    }
  }

  // ─── سریال‌سازی ────────────────────────────────────────────────────────

  private toDto(r: {
    id: string;
    status: string;
    note: string | null;
    threadId: string | null;
    createdAt: Date;
    updatedAt: Date;
    seller: { id: string; userName: string; firstName: string; lastName: string; avatarUrl: string | null };
    buyer: { id: string; userName: string; firstName: string; lastName: string; avatarUrl: string | null };
    items: { productId: number | null; productName: string; unit: string; quantity: number }[];
    proforma: {
      items: unknown;
      shippingCost: number;
      validDays: number;
      paymentTerms: string | null;
      note: string | null;
      status: string;
      editNote: string | null;
      number: number;
      quotedAt: Date | null;
      acceptedAt: Date | null;
    } | null;
  }): InquiryDtoOut {
    const pfItems: StoredProformaItem[] = Array.isArray(r.proforma?.items)
      ? (r.proforma!.items as StoredProformaItem[])
      : [];
    const itemsTotal = pfItems.reduce((a, it) => a + it.quantity * it.unitPrice, 0);
    const shippingCost = r.proforma?.shippingCost ?? 0;
    return {
      id: r.id,
      status: r.status,
      note: r.note,
      threadId: r.threadId,
      createdAt: new Date(r.createdAt).toISOString(),
      updatedAt: new Date(r.updatedAt).toISOString(),
      seller: r.seller,
      buyer: r.buyer,
      items: r.items.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        unit: it.unit,
        quantity: it.quantity,
      })),
      proforma:
        r.proforma == null
          ? null
          : {
              items: pfItems.map((it) => ({ ...it, lineTotal: it.quantity * it.unitPrice })),
              shippingCost,
              validDays: r.proforma.validDays,
              paymentTerms: r.proforma.paymentTerms,
              note: r.proforma.note,
              status: r.proforma.status,
              editNote: r.proforma.editNote,
              number: r.proforma.number,
              quotedAt: fmtIso(r.proforma.quotedAt),
              acceptedAt: fmtIso(r.proforma.acceptedAt),
              itemsTotal,
              total: itemsTotal + shippingCost,
            },
    };
  }
}
