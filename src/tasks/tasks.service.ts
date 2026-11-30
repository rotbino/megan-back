/**
 * تسک‌های کاربر — «کارهای مهم من».
 *
 * هر تسک چیزی است که کاربر «باید انجام بدهد» و هنوز نکرده؛ تا انجام نشود
 * در پاسخ می‌ماند و بج زنگولهٔ فرانت (TasksBell) هم نمی‌پرد. تسک‌ها
 * stateless اند: از وضعیت واقعی داده‌ها محاسبه می‌شوند، نه جدول جدا؛ یعنی
 * «انجام دادن» همان کار خودش تسک را حذف می‌کند.
 *
 * (۲۸-۱۱ دور ۶ — بازآرایی خواستهٔ مالک، موتور «دیتای کامل»):
 * اولین برنامهٔ بازاریابی ایمچ ~۵۰ هزار کاربرِ ایمپورت‌شده را دعوت می‌کند
 * و از آن به بعد همین لیست کارها باید کاربر را قدم‌به‌قدم وادارد دیتای خود —
 * کالاها، ویژگی‌ها و بخصوص قیمت‌ها — را کامل و همیشه به‌روز نگه دارد و به
 * پیام‌های طرف مقابل پاسخ بدهد. قواعد:
 *  • سقف نمایش = ۵ تسک (بیشتر = گیج‌کردن کاربر؛ خواستهٔ مالک)؛
 *  • اولویت مالک: ۱) پاسخ به مشتری ۲) آپدیت قیمتِ منقضی ۳) آپدیت
 *    قیمتِ هیچ‌گاه-آپدیت‌نشده ۴) تکمیل ویژگی‌های کالا ۵) تکمیل پروفایل؛
 *    سرنخ/احراز/اولین آگهی رتبهٔ بعدی‌اند؛
 *  • «تکمیل ویژگی‌ها» برای همه معنا دارد چون شرایط معامله (نحوهٔ پرداخت،
 *    حمل و تحویل) اتریبیوت عمومیِ همهٔ کالاست؛ گزینهٔ «سایر» آزاد هم در
 *    فرم جا داده شده؛
 *  • «به محض انقضای قیمت» → تسک فوری (خواستهٔ مالک).
 */
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import type { AuthUser } from '../common/guards';

export type TaskSeverity = 'urgent' | 'warning' | 'info';

export interface UserTaskDto {
  /** کلید پایدار — فرانت برای آیکون/رنگ مپ می‌کند */
  key: string;
  title: string;
  description: string;
  /** مقصد کلیک — دقیقاً همان فرم/صفحه‌ای که کار باید آنجا انجام شود */
  href: string;
  /** تعداد موارد (مثلاً N کالای منقضی) — فقط برای تسک‌های شمارشی */
  count?: number;
  severity: TaskSeverity;
}

/** وضعیت‌هایی که پیگیری دیگر معنا ندارد — از شمارِ سررسیده‌ها کنار گذاشته می‌شوند */
const FOLLOW_DEAD_STATUSES = ['closed', 'dropped'];

const DAY_MS = 86_400_000;

/** انقضای قیمت — همان قرارداد products.service (مهر + پنجرهٔ اعتبار) */
const isPriceExpired = (p: { priceUpdatedAt: Date | null; priceValidityDays?: number | null }): boolean =>
  p.priceUpdatedAt
    ? Date.now() > new Date(p.priceUpdatedAt).getTime() + (p.priceValidityDays ?? 3) * DAY_MS
    : false;

/** ویژگی‌های کالا خالی؟ — features JSON: null/[] یا آرایهٔ اقلام خالی */
function featuresEmpty(features: unknown): boolean {
  if (features == null) return true;
  if (Array.isArray(features)) {
    if (features.length === 0) return true;
    // اقلام خالی («کلید: مقدار» هیچ‌وقت پر نشده) هم حسابِ خالی است
    return features.every(
      (f) =>
        f == null ||
        (typeof f === 'object' &&
          !(f as { key?: unknown; value?: unknown }).key &&
          !(f as { key?: unknown; value?: unknown }).value),
    );
  }
  return false;
}

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyTasks(user: AuthUser): Promise<UserTaskDto[]> {
    const [me, followGroups, verifyOrder, threads, liveProducts, buyRequestCount] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { id: user.id },
          select: {
            isVerified: true,
            isBuyer: true,
            isSeller: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
            provinceId: true,
            cityId: true,
            businessDesc: true,
          },
        }),
        // سرنخ‌های سررسیدهٔ امروز/عقب‌افتاده — به تفکیک نوع سرنخ (خرید/فروش).
        // نکتهٔ MongoDB: null قبل از Date می‌نشیند و $lte null را هم مَچ
        // می‌کند — «not: null» یادآورهای حذف‌شده را کنار می‌گذارد.
        this.prisma.followItem.groupBy({
          by: ['targetType'],
          _count: { _all: true },
          where: {
            userId: user.id,
            nextFollowAt: { lte: endOfToday(), not: null },
            status: { notIn: FOLLOW_DEAD_STATUSES },
          },
        }),
        // آخرین سفارش احراز — برای تشخیص «رد شده → دوباره بفرست»
        this.prisma.verificationOrder.findFirst({
          where: { userId: user.id },
          orderBy: { createdAt: 'desc' },
          select: { status: true, rejectionReason: true },
        }),
        // مکالمات — آخرین پیامِ هر ترد؛ پیام آخر از طرف مقابل = منتظر پاسخ
        this.prisma.chatThread.findMany({
          where: { OR: [{ sellerId: user.id }, { buyerId: user.id }] },
          orderBy: [{ lastMessageAt: 'desc' }],
          take: 100,
          include: {
            messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { senderId: true } },
          },
        }),
        // آگهی‌های زندهٔ تاییدشدهٔ خودِ کاربر — پایهٔ تسک‌های قیمت/ویژگی؛
        // ایمپورتی‌های تیم هم همین حالا برای مالک‌شان در پنل دیده می‌شوند
        // (خواستهٔ مالک ۱-۲: فرایند دعوت بدون گام ایمپورت — محصولات حاضرند)
        this.prisma.product.findMany({
          where: { userId: user.id, status: 'confirmed' },
          select: {
            id: true,
            productName: true,
            priceUpdatedAt: true,
            priceValidityDays: true,
            features: true,
            sellerType: true,
            paymentTypes: true,
          },
        }),
        // درخواست‌های زنده — اولین قدم فعال‌سازی خریدارِ خالص
        this.prisma.buyRequest.count({
          where: { userId: user.id, status: { notIn: ['deleted'] } },
        }),
      ]);

    const tasks: UserTaskDto[] = [];
    if (!me) return tasks;

    const productCount = liveProducts.length;

    // ─── ۱. پاسخ به مشتری‌ها (اولویت اول مالک — دور ۶) ──────────────────
    // آخرین پیامِ ترد از طرف مقابل است و کاربر هنوز پاسخ نداده — مشتری
    // منتظر است. (خودِ پیام‌های کاربر در بخش پیام/فوتر دیده می‌شوند؛ اینجا
    // فقط «رسیده بی‌پاسخ» شمرده می‌شود.)
    const waitingReply = threads.filter(
      (t) => t.messages.length > 0 && t.messages[0].senderId !== user.id,
    );
    if (waitingReply.length > 0) {
      const n = waitingReply.length;
      tasks.push({
        key: 'reply_customers',
        title: 'پاسخ به پیام مشتری‌ها',
        description:
          n === 1
            ? 'یک مشتری هنوز پاسخ شما را نگرفته — پیامش را همین حالا جواب بدهید.'
            : `${toFa(n)} مشتری منتظر پاسخ شما هستند — جواب بدهید تا معامله از دست نرود.`,
        href: '/panel/messages',
        count: n,
        severity: 'urgent',
      });
    }

    // ─── ۲. آپدیت قیمتِ منقضی (اولویت دوم مالک — «به محض انقضای قیمت») ──
    const expired = liveProducts.filter((p) => isPriceExpired(p));
    if (expired.length > 0) {
      const n = expired.length;
      tasks.push({
        key: 'price_expired',
        title: 'قیمت کالاهایتان منقضی شده — آپدیت کنید',
        description:
          n === 1
            ? `«${expired[0].productName}» قیمتش از پنجرهٔ اعتبار گذشته — آپدیت قیمتش تا در جستجوها دیده شوید.`
            : `${toFa(n)} کالای شما قیمت منقضی‌شده دارند — قیمت محصولات خود را آپدیت کنید تا دیده بمانید.`,
        href: '/panel/products?filter=expired',
        count: n,
        severity: 'urgent',
      });
    }

    // ─── ۳. آپدیت قیمتِ هیچ‌گاه-آپدیت-نشده ─────────────────────
    // کالاهایی که قیمت‌شان هنوز هیچ مهرِ آپدیت دستی ندارد (قیمت اولیه‌شان
    // قدیم است) — اگر کالای منقضی دارد، تسک ۲ همین را می‌گوید
    if (
      productCount > 0 &&
      expired.length === 0 &&
      liveProducts.every((p) => p.priceUpdatedAt == null)
    ) {
      tasks.push({
        key: 'price_stale',
        title: 'قیمت محصولات خود را آپدیت کنید',
        description:
          'قیمت کالاهایتان هنوز یک‌بار هم به‌روز نشده است — با آپدیت قیمت و موجودی، دیده‌شدن شما در جستجوی خریداران بیشتر می‌شود.',
        href: '/panel/products',
        severity: 'warning',
      });
    }

    // ─── ۴. تکمیل ویژگی‌های کالا (دور ۶) ────────────────────────────────
    // ویژگی/شرایط معامله ناقص: نه features معناداری دارد و نه هیچ شرایطی.
    // اتریبیوت‌های عمومی (نحوهٔ پرداخت، حمل، تحویل) برای همهٔ کالاها معنا
    // دارند پس این تسک همیشه به‌معناست تا زمانی که کالاها کامل شوند.
    const incomplete = liveProducts.filter(
      (p) =>
        featuresEmpty(p.features) &&
        (p.sellerType == null || p.sellerType === '') &&
        (p.paymentTypes == null || p.paymentTypes.length === 0),
    );
    if (incomplete.length > 0) {
      const n = incomplete.length;
      tasks.push({
        key: 'attrs_missing',
        title: 'تکمیل ویژگی‌های کالا',
        description:
          n === 1
            ? `«${incomplete[0].productName}» هنوز ویژگی/شرایط معامله ندارد — تکمیلش کنید تا خریدارها در فیلتر پیشرفته پیدا تان کنند.`
            : `${toFa(n)} کالای شما هنوز ویژگی/شرایط معامله ندارد — تکمیلشان کنید وگرنه رقیبان شما به جای شما دیده می‌شوند.`,
        href: '/panel/products?filter=attrs',
        count: n,
        severity: 'warning',
      });
    }

    // ─── ۵. تکمیل پروفایل — فقط بخش‌های واقعاً خالی فهرست می‌شوند ───────────
    const missing: string[] = [];
    if (!me.avatarUrl) missing.push('عکس پروفایل');
    if (!me.firstName.trim() && !me.lastName.trim()) missing.push('نام و نام خانوادگی');
    if (me.provinceId == null || me.cityId == null) missing.push('استان و شهر');
    if (!me.businessDesc || me.businessDesc.trim().length < 30) missing.push('معرفی کسب‌وکار');
    if (missing.length > 0) {
      tasks.push({
        key: 'profile',
        title: 'تکمیل پروفایل',
        description: `این بخش‌ها خالی است: ${missing.join('، ')} — پروفایل کامل اعتماد و دیده‌شدن شما را چند برابر می‌کند.`,
        href: '/panel/profile/edit',
        severity: 'info',
      });
    }

    // ─── ۶. سرنخ‌های سررسیده — بعد از دیتای کسب‌وکار (رتبهٔ دور ۶) ────────
    for (const g of followGroups) {
      const n = g._count._all;
      if (n <= 0) continue;
      if (g.targetType === 'product') {
        tasks.push({
          key: 'follow_due_buy',
          title: 'پیگیری سرنخ‌های خرید',
          description: `${toFa(n)} سرنخ ذخیره‌شده برای پیگیری امروز یا عقب‌افتاده دارید — تماس بگیرید یا یادآور جدید بگذارید.`,
          href: '/panel/saved?due=today',
          count: n,
          severity: 'urgent',
        });
      } else if (g.targetType === 'buy_request') {
        tasks.push({
          key: 'follow_due_sell',
          title: 'پیگیری سرنخ‌های فروش',
          description: `${toFa(n)} درخواست خرید ذخیره‌شده برای پیگیری امروز یا عقب‌افتاده دارید — مشتری‌های داغ منتظرند.`,
          href: '/panel/sell-leads?due=today',
          count: n,
          severity: 'urgent',
        });
      }
    }

    // ─── ۷. احراز هویت — «در حال بررسی» تسک نیست (کاری از کاربر برنمی‌آید) ──
    if (!me.isVerified && verifyOrder?.status !== 'pending') {
      tasks.push({
        key: 'verify',
        title: verifyOrder?.status === 'rejected' ? 'احراز هویت رد شده — دوباره بفرستید' : 'احراز هویت کنید',
        description:
          verifyOrder?.status === 'rejected' && verifyOrder.rejectionReason
            ? `دلیل رد: ${verifyOrder.rejectionReason} — مدارک را اصلاح و دوباره ارسال کنید.`
            : 'با آپلود مدارک، نشان «تایید هویت شده» می‌گیرید و طرف مقابل با خیال راحت به شما پیام و تماس می‌دهد.',
        href: '/panel/verification',
        severity: 'warning',
      });
    }

    // ─── ۸. اولین قدم فعال‌سازی — فروشنده: اولین آگهی؛ خریدارِ خالص:
    //        اولین درخواست خرید ────────────────────────────────
    if (me.isSeller && productCount === 0) {
      tasks.push({
        key: 'first_product',
        title: 'اولین آگهی کالای خود را ثبت کنید',
        description: 'تا وقتی آگهی ندارید، خریداران شما را پیدا نمی‌کنند — ثبت آگهی اولین قدم فروش در ایمچ است.',
        href: '/panel/products/new',
        severity: 'info',
      });
    }
    if (me.isBuyer && !me.isSeller && buyRequestCount === 0) {
      tasks.push({
        key: 'first_request',
        title: 'اولین درخواست خرید خود را ثبت کنید',
        description: 'درخواست خریدتان پس از تایید برای فروشندگانِ همان کالا ارسال می‌شود و پیشنهاد قیمت می‌گیرید.',
        href: '/panel/buy-requests/new',
        severity: 'info',
      });
    }

    // ─── اولویت مالک (دور ۶) — rank تعریفی، بعد سقف ۵ تسک ──────────────────
    // نمایش بیشتر از ۵ کاربر را می‌ترساند (خواستهٔ مالک)؛ مهم‌ترین‌ها می‌مانند.
    const RANK: Record<string, number> = {
      reply_customers: 0,
      price_expired: 1,
      price_stale: 3,
      attrs_missing: 4,
      profile: 5,
      follow_due_buy: 6,
      follow_due_sell: 6,
      verify: 7,
      first_product: 8,
      first_request: 8,
    };
    return tasks
      .sort((a, b) => (RANK[a.key] ?? 99) - (RANK[b.key] ?? 99))
      .slice(0, 5);
  }
}

/** پایان امروز به وقت سرور — همان قرارداد computeNextFollowAt در follow.service */
function endOfToday(): Date {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return end;
}

/** ارقام فارسی برای متن توضیح */
function toFa(n: number): string {
  return n.toLocaleString('fa-IR');
}
