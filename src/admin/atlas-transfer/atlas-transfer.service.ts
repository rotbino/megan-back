import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { randomUUID, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { AppError } from '../../common/errors/app-error';
import { cleanPascalWatermark } from '../../importer/pascal-wm-clean';
import { applyImachWatermark } from '../../uploads/imach-watermark';
import { isNetworkError, waitForOnline } from '../../importer/net-watch';

/**
 * انتقال تدریجی اطلس → مونگوی پارس‌پک (خواستهٔ مالک ۱۹-۱۲ — پس از حذف
 * ۷ گیگ تصاویر آگهی/کاربران توسط آروان):
 *
 * به‌جای کپی یک‌بارهٔ کل دیتابیس (admin-backup) «کاربر به کاربر» پیش می‌رویم:
 *   یک کاربر Atlas → همهٔ اسناد وابسته‌اش (آگهی‌ها، فایل‌ها، کامنت‌ها،
 *   چت‌ها، درخواست‌ها، تراکنش‌ها…) → مونگوی پارس‌پک؛ بعد کاربر بعدی.
 *   هم‌زمان تصاویر همان کاربر از سرچشمهٔ باسکول (metadata.originalUrl) با
 *   حذف واترمارک پاسکال دانلود و روی دیسک سرور (UPLOAD_PATH) با همان
 *   storage_key ذخیره می‌شوند — عین پایپ‌لاین reimport-buskool-images.
 *
 *  • مبدأ: DATABASE_URL (اطلس — پروفایل cloud)
 *  • مقصد: PARS_MONGO_URL (پیش‌فرض mongodb://127.0.0.1:27017) + نام
 *    دیتابیس PARS_MONGO_DB (پیش‌فرض: نام دیتابیس مبدأ)
 *  • پیشرفت هر کاربر در کالکشن __atlasTransfer «مقصد» ذخیره می‌شود:
 *    قطعی اینترنت/برق وسط کار = دوباره start → از همان‌جا ادامه می‌یابد
 *  • ردیف‌های File هیچ‌وقت بازنویسی نمی‌شوند — عین مبدأ کپی می‌شوند؛ فقط
 *    بایت‌ها روی دیسک می‌نشینند (URLها در خود سنداند)
 *
 * فیلدهای اتصال عین schema.prisma (snake_case خام مونگو):
 *   User._id=ObjectId · Product.user_id=ObjectId · File.owner_id=ObjectId
 *   File.related_id=String (چندریختی: ObjectId کاربر یا id عددی آگهی)
 *   ProductEditHistory/LadderOrder/ProductView.product_id=Int (id آگهی)
 *   BComment: seller_id=ObjectId + author_id → UserForBComment (جدای User)
 */

/** کالکشن سند پیشرفت در «مقصد» (پارس‌پک) */
const PROGRESS_COLL = '__atlasTransfer';

/** مجموعه‌های سراسری — یک‌بار در ابتدای هر جاب syncAll می‌شوند */
const GLOBAL_COLLECTIONS = [
  'Category',
  'Location',
  'Counter',
  'Plan',
  'AdminUser',
  'SiteSetting',
  'Good',
  'AffiliateSetting',
] as const;

/** اسناد وابستهٔ «کاربر» — فیلد اتصال مونگویی خام */
const USER_SCOPED: { coll: string; field: string }[] = [
  { coll: 'Product', field: 'user_id' },
  { coll: 'File', field: 'owner_id' },
  { coll: 'VerificationOrder', field: 'user_id' },
  { coll: 'PushSubscription', field: 'user_id' },
  { coll: 'WebImportSession', field: 'user_id' },
  { coll: 'BuyRequest', field: 'user_id' },
  { coll: 'FollowFolder', field: 'user_id' },
  { coll: 'FollowItem', field: 'user_id' },
  { coll: 'ChargeOrder', field: 'user_id' },
  { coll: 'PackageOrder', field: 'user_id' },
  { coll: 'OnlinePayment', field: 'user_id' },
  { coll: 'WalletAdjustment', field: 'user_id' },
  { coll: 'Contact', field: 'user_id' },
  { coll: 'AdminMessage', field: 'user_id' },
  { coll: 'SupportMessage', field: 'user_id' },
  { coll: 'FeedbackItem', field: 'user_id' },
  { coll: 'FeedbackUpvote', field: 'user_id' },
  { coll: 'FavoriteProduct', field: 'user_id' },
  { coll: 'FavoriteSeller', field: 'user_id' }, // + seller_id چک می‌شود
  { coll: 'BuyerCategory', field: 'user_id' },
  { coll: 'UserCatalog', field: 'user_id' },
  { coll: 'UserBuyerBook', field: 'user_id' },
  { coll: 'SavedBuyerBook', field: 'user_id' },
  { coll: 'ServiceSignup', field: 'user_id' },
  { coll: 'AffiliateProfile', field: 'myuser_id' },
  { coll: 'CrmLead', field: 'user_id' },
];

/** اسناد وابستهٔ «آگهی» — product_id عددی (id عددی پاسکال/Counter) */
const PRODUCT_SCOPED: { coll: string; field: string }[] = [
  { coll: 'ProductEditHistory', field: 'product_id' },
  { coll: 'LadderOrder', field: 'product_id' },
  { coll: 'ProductView', field: 'product_id' },
];

/** اسناد دو-کاربره — فقط وقتی «هر دو» طرف در مقصد باشند */
const PAIR_SCOPED: { coll: string; me: string; other: string }[] = [
  { coll: 'ChatThread', me: 'seller_id', other: 'buyer_id' },
  { coll: 'SellerReview', me: 'seller_id', other: 'author_id' },
  { coll: 'SupplyOffer', me: 'seller_id', other: 'buyer_id' },
];

/** BComment: seller کاربر، author از جدول UserForBComment — جدول را جدا sync می‌کنیم */
const BCOMMENT_SELLER_FIELD = 'seller_id';

export interface TransferLogLine {
  t: number;
  msg: string;
  level: 'info' | 'warn' | 'success' | 'error';
}

/** اطلاعات یک تصویر ناکام — در سند پیشرفت کاربر می‌ماند تا جاب‌های بعدی بدانند چند بار تلاش شده */
export interface FailedImageInfo {
  key: string;
  /** related_id رشته‌ای — برای لاگ (#آگهی) */
  relId?: string;
  /** دلیل آخرین شکست (۴۰۴، not-image، …) */
  reason?: string;
  /** چند بار تا حالا از سرچشمه نیامده — ۳ یعنی «مرده» و دیگر تلاش نمی‌شود */
  tries: number;
  url?: string;
}

/** نتیجهٔ انتقال تصاویر یک کاربر */
export interface TransferImagesResult {
  done: number;
  /** شکست گذرا — جاب بعدی دوباره تلاش می‌کند */
  failed: number;
  skipped: number;
  /** تصاویر «مرده» — سرچشمه پس از تلاش‌های مکرر جواب نمی‌دهد؛ رها شده‌اند */
  dead: number;
  /** همهٔ شکست‌های باز (برای جاب‌های بعدی در سند پیشرفت ذخیره می‌شود) */
  failedImages: FailedImageInfo[];
}

export interface AtlasTransferJob {
  id: string;
  status: 'running' | 'done' | 'failed' | 'stopped';
  startedAt: string;
  finishedAt?: string;
  limit: number;
  offset: number;
  usersDone: number;
  usersFailed: number;
  usersSkipped: number;
  docsCopied: number;
  /** (۲۱-۱۲) آگهی‌های همین جاب — شمارندهٔ زندهٔ مهم‌ترین عدد */
  productsDone: number;
  imagesDone: number;
  imagesFailed: number;
  imagesSkipped: number;
  /** تصاویر «مرده» — پس از ۳ تلاش از سرچشمه رها شده‌اند (آگهی بدون تصویر می‌ماند) */
  imagesDead: number;
  /** کاربران ناقص/شکست‌خوردهٔ بازتلاش‌شدهٔ ابتدای همین جاب — جدا از سهمیهٔ limit */
  retriedUsers: number;
  /** «در انتظار شبکه» — قطعی اینترنت؛ خودکار با بازگشت اینترنت ادامه می‌یابد */
  waitingForNet: boolean;
  netWaitSince: string | null;
  error?: string;
  log: TransferLogLine[];
}

const logLine = (msg: string, level: TransferLogLine['level'] = 'info'): TransferLogLine => ({
  t: Date.now(),
  msg,
  level,
});

/** (۲۴-۱۲) سند job-state ماندگار در مقصد — resume-after-restart */
interface PersistedJobState extends AtlasTransferJob {
  /** جاب با تصاویر بود؟ (start دوباره همین را پاس می‌دهد) */
  images?: boolean;
  /** bootId پروسه‌ای که سند را آخرین بار نوشت */
  bootId?: string;
  savedAt?: string;
}

/** سقف لاگ جاب — فقط LOG_CAP خط آخر در حافظه/پاسخ می‌ماند (خواستهٔ مالک
 *  ۲۱-۱۲ برای جاب ۱۰۰۰کاربرهٔ مرحلهٔ بعد): نظرسنجی ۱.۵ثانیه‌ای هرگز با
 *  مگابایت‌ها متن صفحه را قفل نمی‌کند؛ قدیمی‌ها ساده فراموش می‌شوند. */
const LOG_CAP = 120;

// ─── بهینه‌سازی سرعت (۲۲-۱۲) ────────────────────────────────────────────────
// تشخیص ما: گلوگاه اصلی جاب، دانلودِ کاملاً سریالی تصاویر + مکث ۲۵۰-۵۰۰ms
// بین هر دانلود (خواب خالص ~۱۹دقیقه‌ای روی جاب‌های چند-هزار-تصویری) + پردازش
// sharp پشتِ هم در همان حلقه؛ یعنی شبکه و CPU هیچ‌وقت هم‌پوشان نمی‌شدند.
// راه‌حل: دانلود/پردازش تصاویر هر کاربر با کارگرهای موازی محدود
// (TRANSFER_IMAGE_CONCURRENCY، پیش‌فرض ۴) که در «دروازهٔ نرخ» مشترک صف
// می‌شوند — دروازه با پیمایش فاصله (pacing) جایگزین sleep ثابت می‌شود و
// با ۴۲۹ خودش را قفل می‌کند تا هیچ کارگری خلافِ بقیه رفتار نکند.

/** تعداد دانلود/پردازش هم‌زمان تصاویر — با env قابل تنظیم (۱..۸) */
const IMAGE_CONCURRENCY = Math.max(1, Math.min(8, Number(process.env.TRANSFER_IMAGE_CONCURRENCY) || 4));
/** فاصلهٔ هدف بین «شروع» دانلودها — با ۴۲۹ واکشی‌شده به‌آرامی زیاد می‌یابد */
const BASE_PACE_MS = 120;

/**
 * دروازهٔ نرخ مشترکِ همهٔ کارگران دانلود (۲۲-۱۲) — دو نقش:
 *  1) pacing: شروع دانلودها حداقل BASE_PACE_MS از هم فاصله می‌گیرند تا
 *     رگبارِ پی‌درپی (علت ۴۲۹های باسکول) از همان ابتدا شکل نگیرد.
 *  2) خموش ۴۲۹ (throttle): ۴۲۹ دیدیم → پنجرهٔ «هر Downloads ممنوع» تا
 *     throttleUntil باز می‌شود؛ کارگرها در آستانهٔ دروازه می‌ایستند و پس از
 *     آن فاصلهٔ هدف دو برابر (حداقل تا ۲ثانیه) — همین‌جا رفع می‌شود.
 * پیش از این، هر تلاش fetch خودش ۳-۵ مرحله بک‌آف مستقل داشت و کارگرهای
 * موازی می‌توانستند هم‌زمان به تازه‌ی ۴۲۹ ختم شوند؛ حالا تصمیم نرخ یک‌جاست.
 */
class RateGate {
  private lastStart = 0;
  private throttleUntil = 0;
  private paceMs = BASE_PACE_MS;

  private async waitUntil(t: number): Promise<void> {
    for (;;) {
      const now = Date.now();
      if (t <= now) return;
      if (t - now > 5_000) {
        // انتظارهای بلند در قطعات ۵ثانیه‌ای — چرخهٔ توقف جاب را پاس بده
        await new Promise((r) => setTimeout(r, 5_000));
      } else {
        await new Promise((r) => setTimeout(r, t - now));
      }
    }
  }

  /** شروع یک دانلود — هر شروع از دروازه فاصله می‌گیرد؛ ۴۲۹ فعال = صبر */
  async acquire(): Promise<void> {
    const now = Date.now();
    const nextStart = Math.max(this.lastStart + this.paceMs, this.throttleUntil);
    this.lastStart = Math.max(now, nextStart);
    await this.waitUntil(nextStart);
  }

  /** گزارش نتیجهٔ یک تلاش — ۴۲۹ = خموش دروازه، موفقیت = آرام‌شدن فاصله */
  report(status: number | 'ok'): void {
    if (status === 429) {
      this.throttleUntil = Math.max(this.throttleUntil, Date.now() + 15_000);
      this.paceMs = Math.min(2_000, this.paceMs * 2);
    } else if (status === 'ok' && this.paceMs > BASE_PACE_MS) {
      this.paceMs = Math.max(BASE_PACE_MS, Math.floor(this.paceMs / 2));
    }
  }

  get currentPaceMs(): number {
    return this.paceMs;
  }
}

/** نتایج یک تصویر — عین شمارنده‌های حلقهٔ سریالی قبلی، حالا از هر کارگر */
interface ImageOutcome {
  kind: 'done' | 'skipped' | 'noSource' | 'failed' | 'soft' | 'dead';
  key: string;
  relId?: string;
  reason?: string;
  url?: string;
  tries?: number;
}

/** مبدأٔ مهاجرت (اطلس) — DATABASE_URL ابری یا ATLAS_SOURCE_URL منتقل‌شده */
function atlasSourceUrl(): string {
  return process.env.ATLAS_SOURCE_URL || process.env.DATABASE_URL || '';
}

function parsMongoUrl(): string {
  return process.env.PARS_MONGO_URL || 'mongodb://127.0.0.1:27017';
}

/** ریشهٔ uploads واقعی پروژه — resolve از دایرکتوری سرویس، نه cwd پروسه */
function resolveUploadRoot(): string {
  const p = process.env.UPLOAD_PATH || './uploads';
  // مطلق → همان؛ نسبی → نسبت به ریشهٔ ریپو (src/admin/atlas-transfer → ۳ بالا)
  return resolve(__dirname, '..', '..', '..', p);
}

/** مسیر عمومی فایل‌ها — PUBLIC_BASE_URL یا پیش‌فرض آدرس سایت */
function publicFilesBase(): string {
  const base = (process.env.PUBLIC_BASE_URL || 'https://imach.ir').replace(/\/+$/, '');
  return `${base}/uploads`;
}

/** ریشهٔ نسخه‌های اریجینالِ بدون واترمارک (خواستهٔ مالک ۲۱-۱۲ — روز ریبرند):
 *  پوشه‌ای کنار uploads، بیرون از ریشهٔ سرو عمومی (fastifyStatic فقط خودِ
 *  uploads را سرو می‌کند) — پیش‌فرض uploads-originals؛ با ORIGINALS_UPLOAD_PATH
 *  قابل‌تغییر. ساختار داخلش عین uploads: <کلید ذخیرهٔ همان فایل>. */
function resolveOriginalsRoot(uploadRoot: string): string {
  const p = process.env.ORIGINALS_UPLOAD_PATH?.trim();
  if (p) return resolve(__dirname, '..', '..', '..', p);
  return resolve(uploadRoot, '..', 'uploads-originals');
}

function parsMongoDb(): string {
  if (process.env.PARS_MONGO_DB) return process.env.PARS_MONGO_DB;
  try {
    const u = new URL(process.env.DATABASE_URL || '');
    return u.pathname.replace(/^\//, '') || 'megan_online_db';
  } catch {
    return 'megan_online_db';
  }
}

function maskUrl(u: string): string {
  const scheme = u.trim().match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//)?.[1] ?? 'mongodb';
  const rest = u
      .trim()
      .replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '')
      .replace(/^[^/@]*@/, '')
      .split('?')[0]
      .replace(/\/+$/, '');
  return `${scheme}://${rest}`;
}

function friendlyError(err: unknown): string {
  const e = err as { message?: string; code?: number | string; name?: string };
  const msg = String(e?.message ?? err ?? '').slice(0, 220);
  if (e?.name === 'MongoServerSelectionError') {
    return 'سرور مونگو در دسترس نیست — اگر مقصد پارس‌پک است، سرویس mongod را اجرا کنید و دوباره تلاش کنید.';
  }
  if (String(e?.code) === '8000' || /over your space quota/i.test(msg)) {
    return `سهمیهٔ فضای کلاستر ابری پر است و نوشتن بلاک شده: ${msg}`;
  }
  return msg || 'خطای ناشناخته';
}

/** هدر دانلود تصویر — عین ایمپورتر (باسکول هدر مرورگر می‌خواهد) */
const BROWSER_HEADERS: Record<string, string> = {
  'user-agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  referer: 'https://www.buskool.com/',
};

@Injectable()
export class AtlasTransferService implements OnModuleInit {
  private readonly logger = new Logger(AtlasTransferService.name);
  private current: AtlasTransferJob | null = null;
  private stopRequested = false;
  private pauseRequested = false;
  private paused = false;
  /** دروازهٔ نرخ مشترک دانلودها — تمام جاب‌ها و کارگرها از همین یک نمی‌گذرند */
  private readonly rateGate = new RateGate();
  /** شناسهٔ بوتِ همین پروسه — جابِ runningِ پروسهٔ قبلی (restart/sleep) این‌جا شناخته می‌شود */
  private readonly bootId = randomUUID();
  /** (۲۴-۱۲) شمار خودثبت‌نام‌های مبدأ — آخرین getInfo برای نمایش پنل */
  private organicRemaining = 0;
  /** (۲۴-۱۲) تایمر persist — سند job-state را در مقصد زنده نگه می‌دارد */
  private persistTimer: ReturnType<typeof setInterval> | null = null;
  /** _id سند job-state در کالکشن پیشرفت مقصد */
  private readonly jobStateId = '__jobState__' as never;

  /**
   * (۲۴-۱۲ — خواستهٔ مالک «وقتی سرور دوباره وصل شد فرایند متوقف‌شده ادامه پیدا
   * کند») بعد از بالا آمدن پروسه: سند جابِ ماندگار را می‌خوانیم؛ اگر جابی
   * «running» بود که bootId دیگری دارد یعنی پروسهٔ قبلی (قطعی/ری‌استارت)
   * وسط کار خوابیده — با سهمیهٔ باقی‌مانده خودکار ادامه می‌دهیم. اسناد
   * idempotent (upsert) و bookmark خودشان دقیق‌ترین ادامه را می‌سازند.
   */
  async onModuleInit(): Promise<void> {
    void this.autoResumeAfterRestart();
  }

  /** سند job-state مقصد — snapshot جاب + bootId */
  private async readPersistedJobState(): Promise<PersistedJobState | null> {
    try {
      const dst = await this.connect(parsMongoUrl(), 6000);
      if (!dst.client) return null;
      try {
        const row = (await dst.client
            .db(parsMongoDb())
            .collection(PROGRESS_COLL)
            .findOne({ _id: this.jobStateId })) as unknown as PersistedJobState | null;
        return row ?? null;
      } finally {
        await dst.client.close().catch(() => {});
      }
    } catch {
      return null; // مقصد خواب — شاید بعداً بالا آمد؛ start دستی همیشه ممکن است
    }
  }

  /** هر تغییر مهم جاب → سند job-state را در «مقصد» هم‌زمان نگه می‌دارد */
  private async persistJobState(job: AtlasTransferJob, images: boolean): Promise<void> {
    try {
      const dst = await this.connect(parsMongoUrl(), 5000);
      if (!dst.client) return;
      try {
        const { log, ...snapshot } = job;
        await dst.client
            .db(parsMongoDb())
            .collection(PROGRESS_COLL)
            .updateOne(
                { _id: this.jobStateId },
                {
                  $set: {
                    ...snapshot,
                    images,
                    bootId: this.bootId,
                    savedAt: new Date().toISOString(),
                  },
                },
                { upsert: true },
            );
      } finally {
        await dst.client.close().catch(() => {});
      }
    } catch {
      /* مقصد موقتاً در دسترس نیست — bookmark خودش تضمین ادامه است */
    }
  }

  /** پاک‌کردن سند job-state فقط اگر متعلق به همین jobId است (null = بی‌قید) */
  private async clearJobStateIfOwner(jobId: string | null): Promise<void> {
    try {
      const dst = await this.connect(parsMongoUrl(), 4000);
      if (!dst.client) return;
      try {
        const db = dst.client.db(parsMongoDb());
        await db
            .collection(PROGRESS_COLL)
            .deleteOne(jobId ? { _id: this.jobStateId, id: jobId } : { _id: this.jobStateId });
      } finally {
        await dst.client.close().catch(() => {});
      }
    } catch {
      /* مهم نیست */
    }
  }

  /**
   * قلب resume-after-restart: سندِ runningِ پروسهٔ دیگری را می‌گیرد و
   * همین پروسه با همان تنظیمات (limit باقی‌مانده + images) ادامه می‌دهد.
   */
  private async autoResumeAfterRestart(): Promise<void> {
    const persisted = await this.readPersistedJobState();
    if (!persisted) return;
    const stale = persisted.status === 'running' && persisted.bootId && persisted.bootId !== this.bootId;
    if (!stale) return;
    const remaining = Math.max(1, (persisted.limit ?? 15000) - (persisted.usersDone ?? 0) - (persisted.retriedUsers ?? 0));
    this.logger.log(
        `atlas-transfer: جابِ runningِ پروسهٔ قبلی پیدا شد (bootId دیگر) — خودکار ادامه با ${remaining} کاربر باقی‌مانده`,
    );
    try {
      await this.start({ limit: remaining, images: persisted.images !== false });
      const job = this.current;
      if (job) {
        this.pushLog(job, logLine('سرور بالا آمد و جاب متوقف‌شدهٔ پروسهٔ قبلی پیدا شد — خودکار از همان‌جا ادامه می‌یابد', 'success'));
      }
    } catch (err) {
      this.logger.warn(`atlas-transfer auto-resume ناموفق: ${friendlyError(err)}`);
    }
  }

  /** هر ۲۰ ثانیه snapshot جاب جاری را در سند job-state مقصد تازه نگه می‌دارد */
  private startPersistLoop(job: AtlasTransferJob, images: boolean): void {
    this.stopPersistLoop();
    this.persistTimer = setInterval(() => {
      void this.persistJobState(job, images);
    }, 20_000);
    // تایمر فقط سند را تازه می‌کند — پروسه را نگه ندارد
    (this.persistTimer as unknown as { unref?: () => void }).unref?.();
  }

  private stopPersistLoop(): void {
    if (this.persistTimer) {
      clearInterval(this.persistTimer);
      this.persistTimer = null;
    }
  }

  /** لاگ حلقه‌ای — push + هرس تا سقف LOG_CAP خط آخر (خواستهٔ مالک ۲۱-۱۲) */
  private pushLog(job: AtlasTransferJob, line: TransferLogLine): void {
    job.log.push(line);
    if (job.log.length > LOG_CAP) job.log.splice(0, job.log.length - LOG_CAP);
  }

  // ─── POST /admin/atlas-transfer/getInfo ───────────────────────────────────

  async getInfo() {
    // مبدأ = اطلس: در پروفایل cloud همان DATABASE_URL؛ در پروفایل local
    // (که سایت از مونگوی پارس‌پک می‌خواند) آدرس اطلس در ATLAS_SOURCE_URL
    // حفظ شده است (env.ts موقع سوییچ منتقلش می‌کند).
    const srcUrl = atlasSourceUrl();
    const dstUrl = parsMongoUrl();
    const [src, dst, daymatInfo] = await Promise.all([
      this.connect(srcUrl, 8000),
      this.connect(dstUrl, 5000),
      // (۲۴-۱۲) وضعیت دیمت — همان پنل، شمارش زنده
      this.getDaymatInfo().catch(() => null),
    ]);
    try {
      let srcUsers = 0;
      let transferred = 0;
      let failedUsers = 0;
      let partialUsers = 0;
      let products = 0;
      let imagesDone = 0;
      let imagesFailed = 0;
      let imagesDead = 0;
      let failedList: { userId: string; userName: string; error: string }[] = [];
      if (src.client) {
        srcUsers = await src.client.db().collection('User').countDocuments().catch(() => 0);
        // (۲۴-۱۲) خودثبت‌نام‌های آیمچ در مبدأ — پشتِ کاربران باسکولی، در
        // انتهای لیست؛ bookmark هرگز آن‌ها را جا نمی‌اندازد
        const organics = await src.client
            .db()
            .collection('User')
            .countDocuments({ b_user_name: null, import_source: null })
            .catch(() => 0);
        if (organics > 0) this.organicRemaining = organics;
      }
      if (dst.client) {
        const db = dst.client.db(parsMongoDb());
        transferred = await db.collection(PROGRESS_COLL).countDocuments({ status: 'done' }).catch(() => 0);
        failedUsers = await db.collection(PROGRESS_COLL).countDocuments({ status: 'failed' }).catch(() => 0);
        // اسناد آمده ولی تصویری ناکام مانده — با جاب بعدی دوباره تلاش می‌شود
        partialUsers = await db.collection(PROGRESS_COLL).countDocuments({ status: 'partialImages' }).catch(() => 0);
        // (۲۱-۱۲ — خواستهٔ مالک «مهم‌ترین عدد گزارش») کل آگهی‌های مقصد، مستقیم
        // از خود دیتابیس مقصد شمرده می‌شود — نه از جمعِ فیلدهای پیشرفت که برای
        // کاربران منتقل‌شدهٔ قدیمی خالی است. هم‌ارز آگهی‌های فعالی که سایت نشان
        // می‌دهد (همان شرط confirmed لیست‌ها).
        products = await db.collection('Product').countDocuments({ status: 'confirmed' }).catch(() => 0);
        const agg = await db
            .collection(PROGRESS_COLL)
            .aggregate([
              {
                $group: {
                  _id: null,
                  images: { $sum: '$imagesDone' },
                  imgFailed: { $sum: '$imagesFailed' },
                  imgDead: { $sum: '$imagesDead' },
                },
              },
            ])
            .toArray()
            .catch(() => []);
        imagesDone = Number(agg[0]?.images ?? 0);
        imagesFailed = Number(agg[0]?.imgFailed ?? 0);
        imagesDead = Number(agg[0]?.imgDead ?? 0);
        failedList = await db
            .collection(PROGRESS_COLL)
            .find({ status: 'failed' }, { projection: { userName: 1, error: 1 } })
            .sort({ finishedAt: -1 })
            .limit(30)
            .toArray()
            .then((rows) =>
                rows.map((r) => ({
                  userId: String(r._id),
                  userName: String(r.userName ?? ''),
                  error: String(r.error ?? '').slice(0, 180),
                })),
            )
            .catch(() => []);
      }
      return {
        server: {
          isVercel: !!process.env.VERCEL,
          platform: process.platform,
          node: process.version,
          profile: process.env.APP_PROFILE === 'local' ? 'local' : 'cloud',
          uploadPath: resolveUploadRoot(),
        },
        source: { url: maskUrl(srcUrl), ok: !src.error, error: src.error, users: srcUsers },
        destination: {
          url: maskUrl(`${dstUrl}/${parsMongoDb()}`),
          ok: !dst.error,
          error: dst.error,
          database: parsMongoDb(),
          transferred,
        },
        progress: {
          transferred,
          failed: failedUsers,
          partialImages: partialUsers,
          remaining: Math.max(0, srcUsers - transferred - failedUsers - partialUsers),
          /** (۲۴-۱۲) خودثبت‌نام‌های آیمچِ مبدأ — پوشش کامل انتقال را نشان می‌دهد */
          selfRegistered: this.organicRemaining,
          products,
          imagesDone,
          imagesFailed,
          imagesDead,
        },
        failedList,
        currentJobId: this.current?.status === 'running' ? this.current.id : null,
        /** (۲۴-۱۲) مهاجرت دیمت — شمارش منبع/مقصد برای پنل همان صفحه */
        daymat: daymatInfo,
      };
    } finally {
      await src.client?.close().catch(() => {});
      await dst.client?.close().catch(() => {});
    }
  }

  // ─── bookmark: آخرین _id دیده‌شده — resume دقیق مستقل از شمارش status ──

  /** سند bookmark مقصد را می‌خواند — _id آخرین کاربرِ دیده‌شدهٔ آخرین جاب.
   *  خطای شبکه‌ای پرتاب می‌شود تا با netRetry مکث شود — بلعیدنِ بی‌صدا یعنی
   *  «شروع از صفر» در اولین قطعی (بگ ۲۱-۱۲). خطای منطقی = null. */
  private async readBookmark(ddb: Db): Promise<ObjectId | null> {
    try {
      const row = await ddb
          .collection(PROGRESS_COLL)
          .findOne({ _id: '__bookmark__' as never });
      if (!row) return null;
      const id = (row as { lastSeenId?: unknown }).lastSeenId;
      if (typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id)) return new ObjectId(id);
      return null;
    } catch (err) {
      if (this.isNetWait(err)) throw err;
      return null;
    }
  }

  /** سند bookmark را ذخیره می‌کند — با هر کاربر دیده‌شده فراخوانده می‌شود */
  private async saveBookmark(ddb: Db, lastSeenId: ObjectId): Promise<void> {
    await ddb
        .collection(PROGRESS_COLL)
        .updateOne(
            { _id: '__bookmark__' as never },
            { $set: { lastSeenId: lastSeenId.toHexString(), at: new Date().toISOString() } },
            { upsert: true },
        );
  }

  // ─── POST /admin/atlas-transfer/start ────────────────────────────────────

  async start(dto: { limit?: number; offset?: number; images?: boolean }) {
    if (this.current?.status === 'running') {
      throw AppError.conflict('یک جاب انتقال در حال اجراست — منتظر بمانید یا متوقفش کنید.', 'ATLAS_BUSY');
    }
    const srcUrl = atlasSourceUrl();
    const dstUrl = parsMongoUrl();
    if (!srcUrl) throw AppError.badRequest('آدرس مبدأ (اطلس) در دسترس نیست.', 'ATLAS_NO_SOURCE');

    const job: AtlasTransferJob = {
      id: randomUUID(),
      status: 'running',
      startedAt: new Date().toISOString(),
      // (۲۴-۱۲ — خواستهٔ مالک) پیش‌فرض جاب = ۱۵۰۰۰ کاربر — کل باقی‌ماندهٔ مهاجرت
      // در یک جاب می‌رود؛ bookmark/sweep خودشان تمام‌شده‌ها را رد می‌کنند.
      limit: Math.max(1, Math.min(Number(dto.limit) || 15000, 100000)),
      offset: Math.max(0, Number(dto.offset) || 0),
      usersDone: 0,
      usersFailed: 0,
      usersSkipped: 0,
      docsCopied: 0,
      productsDone: 0,
      imagesDone: 0,
      imagesFailed: 0,
      imagesSkipped: 0,
      imagesDead: 0,
      retriedUsers: 0,
      waitingForNet: false,
      netWaitSince: null,
      log: [logLine('جاب انتقال اطلس شروع شد')],
    };
    this.current = job;
    this.stopRequested = false;
    this.pauseRequested = false;
    this.paused = false;

    // (۲۴-۱۲) سند job-state در مقصد — snapshotِ زندهٔ جاب؛ restart سرور وسط
    // کار → سند می‌ماند → onModuleInit همان‌جا ادامه می‌دهد
    await this.persistJobState(job, dto.images !== false);
    this.startPersistLoop(job, dto.images !== false);

    void this.runWithNetGuard(job, srcUrl, dstUrl, dto.images !== false).catch((err: unknown) => {
      job.status = 'failed';
      job.error = friendlyError(err);
      job.finishedAt = new Date().toISOString();
      this.pushLog(job, logLine(`خطای کشنده: ${job.error}`, 'error'));
      this.logger.error(`atlas-transfer: ${job.error}`);
    }).finally(() => {
      void this.stopPersistLoop();
      // سند job-state فقط اگر هنوز مالِ همین جاب است پاک شود (اگر سرویس
      // دیگری ادامهٔ auto-resume را گرفته، سند مال اوست — دست نمی‌زنیم)
      void this.clearJobStateIfOwner(job.id);
    });

    return { jobId: job.id };
  }

  getJob(jobId: string): AtlasTransferJob | null {
    if (this.current?.id === jobId) return this.current;
    return null;
  }

  stop(jobId: string) {
    if (this.current?.id === jobId) {
      this.stopRequested = true;
      // (۲۴-۱۲) توقف «خواستهٔ کاربر» است نه خواب پروسه — سندِ همین جاب پاک
      // شود تا auto-resume بعد از restart دوباره آن را برنگرداند
      void this.stopPersistLoop();
      void this.clearJobStateIfOwner(jobId);
      return { stopped: true, status: this.current.status };
    }
    return { stopped: false, status: 'unknown' };
  }

  pause(jobId: string) {
    if (this.current?.id === jobId) {
      this.pauseRequested = true;
      this.paused = true;
      return { paused: true, status: this.current.status };
    }
    return { paused: false, status: 'unknown' };
  }

  resume(jobId: string) {
    if (this.current?.id === jobId) {
      this.pauseRequested = false;
      this.paused = false;
      return { resumed: true, status: this.current.status };
    }
    return { resumed: false, status: 'unknown' };
  }

  // ─── اجرا ────────────────────────────────────────────────────────────────

  /**
   * علامت «در انتظار شبکه» روی جاب — یک‌بار در هر دورهٔ قطعی لاگ می‌کند
   * (idempotent). علت: پنل باید همان لحظه ببیند جاب «مکث» کرده نه اینکه در
   * حلقهٔ بازتلاشِ بی‌علامت بچرخد — حتی وقتی سنجش اینترنت جواب می‌دهد ولی
   * وابستگیِ درگیر (مبدأ اطلس/تصاویر باسکول) هنوز نیامده است.
   */
  private markNetWaiting(job: AtlasTransferJob, why?: unknown): void {
    if (job.waitingForNet) return;
    job.waitingForNet = true;
    job.netWaitSince = new Date().toISOString();
    const reason = String((why as Error | undefined)?.message ?? why ?? '').slice(0, 90);
    this.pushLog(
        job,
        logLine(
            `${reason ? 'اتصال وابستگی برقرار نشد' : 'اینترنت قطع شد'}${reason ? ` (${reason})` : ''} — ` +
                'جاب همین‌جا مکث کرد؛ با بازگشت اتصال، خودکار از همان‌جا ادامه می‌یابد',
            'warn',
        ),
    );
  }

  /** رفع علامت انتظار — فقط اگر این دورهٔ قطعی علامت خورده بود لاگ موفقیت می‌دهد */
  private clearNetWaiting(job: AtlasTransferJob): void {
    if (!job.waitingForNet) return;
    job.waitingForNet = false;
    job.netWaitSince = null;
    this.pushLog(job, logLine('✓ اتصال برگشت — ادامهٔ انتقال از همان‌جا', 'success'));
  }

  /**
   * بایست تا مسیر شبکه (سنجش NET_PROBE_URL) جواب بدهد — علامت و لاگِ
   * «قطع/وصل» با markNetWaiting/clearNetWaiting مدیریت می‌شود (۲۱-۱۲).
   * توقف جاب (stop) در هر سیکل پاس داده می‌شود.
   */
  private async waitOnline(job: AtlasTransferJob): Promise<void> {
    const probeUrl = process.env.NET_PROBE_URL?.trim() || 'https://www.buskool.com/';
    const probe = async (): Promise<boolean> => {
      try {
        await fetch(probeUrl, {
          method: 'HEAD',
          signal: AbortSignal.timeout(8_000),
          headers: { 'User-Agent': 'megan-transfer-netwatch' },
        });
        return true; // هر پاسخ HTTP یعنی مسیر شبکه باز است
      } catch {
        return false;
      }
    };
    if (await probe()) return;
    this.markNetWaiting(job);
    for (;;) {
      if (this.stopRequested) throw new Error('JOB_STOPPED');
      await new Promise((r) => setTimeout(r, 5_000));
      if (await probe()) return;
    }
  }

  /**
   * عملیات شبکه‌ای در برابر قطعی (قلب خواستهٔ ۲۱-۱۲ «همونجا پالز بشه»):
   * خطای شبکه = مکث + بازتلاشِ همان عملیات بعد از بازگشت — هرگز شکستِ
   * کاربر/جاب نیست. خطای منطقی عیناً پرتاب می‌شود؛ JOB_STOPPED پاس می‌شود.
   * موفقیت = رفع علامت انتظار (لاگ «اتصال برگشت» یک‌بار).
   */
  private async netRetry<T>(job: AtlasTransferJob, fn: () => Promise<T>): Promise<T> {
    for (;;) {
      try {
        const out = await fn();
        this.clearNetWaiting(job);
        return out;
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        if (!this.isNetWait(err)) throw err;
        this.markNetWaiting(job, err);
        await this.waitOnline(job);
        await new Promise((r) => setTimeout(r, 1_500));
      }
    }
  }

  /** بستن خطاهای شبکه‌ای — قطعی اینترنت شکستِ کاربر حساب نمی‌شود */
  private isNetWait(err: unknown): boolean {
    return isNetworkError(err) && !this.stopRequested;
  }

  private async connect(url: string, timeoutMs: number) {
    if (!url) return { client: null, error: 'آدرس اتصال خالی است.' };
    const client = new MongoClient(url, { serverSelectionTimeoutMS: timeoutMs, maxPoolSize: 10 });
    try {
      await client.connect();
      await client.db('admin').command({ ping: 1 });
      return { client, error: null };
    } catch (e) {
      await client.close().catch(() => {});
      return { client: null, error: friendlyError(e) };
    }
  }

  /**
   * نگهبان سطح جاب (خواستهٔ مالک ۲۱-۱۲: «وقتی اینترنت قطع میشه همونجا فرایند
   * پالز بشه و بعد از اتصال اتوماتیک از همون‌جا ادامه پیدا کنه»): خطای شبکه‌ای
   * که از هر نقطه‌ای — حتی مسیرهای بدون netRetry — بیرون بزند، دیگر جاب را
   * نمی‌کشد (قبلاً: «خطای کشنده» و مرگ جاب در اولین قطعی!). مکث می‌کند و بعد
   * از بازگشت اتصال، run را از نو اجرا می‌کند که خودش از bookmark ادامه
   * می‌دهد — یعنی دقیقاً همان کاربری که وسطش قطع شد. فقط خطای منطقی و
   * JOB_STOPPED به بیرون می‌روند.
   * (۲۴-۱۲) daymat=true یعنی هستهٔ اجرا runDaymat است (مهاجرت دیمت) —
   * همان نگهبان، مسیر دیمت را هم در برابر قطعی می‌پوشاند.
   */
  private async runWithNetGuard(job: AtlasTransferJob, srcUrl: string, dstUrl: string, images: boolean, daymat = false): Promise<void> {
    let firstAttempt = true;
    for (;;) {
      try {
        if (daymat) {
          // مسیر دیمت — اتصال‌های خودش را با همان تحمل قطعی می‌سازد
          const src = await this.connectWithRetryFor(job, srcUrl, 10_000);
          const dst = await this.connectWithRetryFor(job, dstUrl, 8_000);
          try {
            await this.runDaymat(job, src, dst);
            return;
          } finally {
            await src.close().catch(() => {});
            await dst.close().catch(() => {});
          }
        }
        return await this.run(job, srcUrl, dstUrl, images, firstAttempt);
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        if (!this.isNetWait(err)) throw err;
        this.markNetWaiting(job, err);
        await this.waitOnline(job);
        await new Promise((r) => setTimeout(r, 2_000));
        this.pushLog(job, logLine('اتصال تازه از bookmark — ادامهٔ دقیقاً از همان کاربر', 'info'));
        firstAttempt = false; // offset فقط در تلاش اول اعمال می‌شود
      }
    }
  }

  private async run(job: AtlasTransferJob, srcUrl: string, dstUrl: string, images: boolean, firstAttempt = true) {
    const connectWithRetry = async (url: string, ms: number): Promise<MongoClient> => {
      for (;;) {
        try {
          const c = new MongoClient(url, { serverSelectionTimeoutMS: ms, maxPoolSize: 20 });
          await c.connect();
          await c.db('admin').command({ ping: 1 });
          return c;
        } catch (err) {
          if ((err as Error).message === 'JOB_STOPPED') throw err;
          if (!this.isNetWait(err)) throw err;
          this.markNetWaiting(job, err);
          await this.waitOnline(job);
        }
      }
    };
    const src = await connectWithRetry(srcUrl, 10_000);
    const dst = await connectWithRetry(dstUrl, 8_000);
    this.clearNetWaiting(job);
    try {
      const sdb = src.db();
      const ddb = dst.db(parsMongoDb());

      // مجموعه‌های سراسری — قطعی وسطش = مکث و ادامه، نه بی‌صدا جاافتادن sync
      await this.netRetry(job, () => this.syncGlobals(job, sdb, ddb));

      // Bookmark واقعی: آخرین _id کاربرِ دیده‌شدهٔ جاب قبلی (ذخیره در مقصد).
      // شمارش done/failed به‌عنوان offset درست نبود: ترتیب skip در لیست با
      // ترتیب _id یکی نیست و ردیف جابه‌جا می‌شد — اینجا همیشه با فیلتر
      // _id > bookmark جلو می‌رویم؛ skipها هم دیده‌شده حساب می‌شوند.
      // همیشه خوانده می‌شود (نه فقط وقتی offset>0 — بگ ۲۰-۱۲): وگرنه هر
      // جاب جدید از ابتدای لیست شروع می‌کرد و چون skipها هم به limit
      // کسر می‌شدند، جاب دوم فقط همان کاربران اول را رد می‌کرد و هیچ
      // کاربر جدیدی منتقل نمی‌شد («هیچ کاربری ایمپورت نمی‌شود»).
      let lastSeenId: ObjectId | null = await this.netRetry(job, () => this.readBookmark(ddb)).catch(() => null);
      if (firstAttempt && job.offset > 0) {
        // خواستهٔ صریح «از اول» — bookmark نادیده گرفته می‌شود؛ کاربران done
        // به‌سریع skip می‌شوند (به سهمیه نمی‌خورند) تا به نخستین کاربر تازه برسیم
        lastSeenId = null;
        this.pushLog(job, logLine(`offset=${job.offset} داده شد — bookmark نادیده گرفته شد؛ از ابتدای لیست`, 'warn'));
      } else if (lastSeenId) {
        this.pushLog(job, logLine('ادامه از bookmark ذخیره‌شده (آخرین کاربر دیده‌شدهٔ جاب قبل)', 'info'));
      } else {
        this.pushLog(job, logLine('bookmark یافت نشد — از ابتدای لیست شروع می‌کنیم', 'info'));
      }
      let processed = 0; // فقط کاربران واقعاً تلاش‌شده — skip به limit نمی‌خورد
      let consecutiveFails = 0;
      const progColl = ddb.collection(PROGRESS_COLL);

      // Sweep ابتدای جاب: بازتلاش کاربران ناقص/شکست‌خورده — «جدا از سهمیهٔ
      // اصلی» (بگ ۲۰-۱۲ شب: sweep به همان limit می‌خورد و یک کاربرِ ناقصِ
      // همیشه-ناکام می‌توانست هر جاب را ببلعد؛ در نتیجه هیچ کاربر جدیدی
      // منتقل نمی‌شد). اسناد ناقص‌ها upsert سریع است و فقط تصاویر جاافتاده
      // (روی دیسک نیستند و «مرده» هم اعلام نشده‌اند) دوباره دانلود می‌شوند.
      const SWEEP_BUDGET = 200;
      const sweep = await this.netRetry(job, () =>
          progColl
              .find({ status: { $in: ['partialImages', 'failed'] } }, { projection: { _id: 1, userName: 1 } })
              .limit(SWEEP_BUDGET)
              .toArray(),
      ).catch(() => []);
      if (sweep.length) {
        this.pushLog(job, logLine(`بازتلاش ${sweep.length} کاربر ناقص/شکست‌خورده — جدا از سهمیهٔ اصلی`, 'info'));
        const retryUsers = await this.netRetry(job, () =>
            sdb
                .collection('User')
                .find({ _id: { $in: sweep.map((r) => r._id as never) } })
                .toArray(),
        ).catch(() => [] as Document[]);
        if (retryUsers.length < sweep.length) {
          // کاربر پیشرفت‌دار که در مبدأ دیگر نیست — «gone» تا هر جاب سراغش نیاید
          const present = new Set(retryUsers.map((u) => String(u._id)));
          for (const row of sweep) {
            const sid = String(row._id);
            if (present.has(sid) || !/^[0-9a-f]{24}$/i.test(sid)) continue;
            await progColl
                .updateOne(
                    { _id: new ObjectId(sid) as never },
                    { $set: { status: 'gone', finishedAt: new Date().toISOString() } },
                )
                .catch(() => {});
            this.pushLog(job, 
                logLine(
                    `کاربر «${String((row as { userName?: string }).userName ?? sid)}» در مبدأ نیست — از بازتلاش‌ها حذف شد`,
                    'warn',
                ),
            );
          }
        }
        for (const user of retryUsers) {
          if (this.stopRequested) break;
          await this.waitWhilePaused();
          // همان مسیر عادیِ یک کاربر — docs سریع (upsert)، فقط تصاویر ناکام
          // دوباره دانلود می‌شوند؛ bookmark جلو نمی‌رود (کاربر پشت bookmark است)
          const outcome = await this.transferOneUser(job, user, sdb, ddb, progColl, images, ddb);
          if (outcome !== 'skipped') job.retriedUsers++;
        }
        this.pushLog(job, logLine('بازتلاش ناقص‌ها تمام شد — ادامهٔ مسیر عادی', 'info'));
      }

      while (processed < job.limit) {
        if (this.stopRequested) throw new Error('JOB_STOPPED');
        await this.waitWhilePaused();

        // بچ بعد از bookmark — بزرگ‌تر از «باقی‌ماندهٔ limit + بافر skip»:
        // skipها به limit کسر نمی‌شوند، پس بافر ۲۰۰تایی سرگردانی ۵۰تایی
        // قدیمی را نمی‌سازد؛ سرِ بچ هر بار از bookmark واقعیِ همان لحظه
        // (آخرین کاربرِ دیدنشده) خوانده می‌شود. قطعی وسط خواندن = مکث و
        // بازتلاش همان بچ (نه مرگ جاب — بگ ۲۱-۱۲).
        const batch = await this.netRetry(job, () =>
            sdb
                .collection('User')
                .find(lastSeenId ? { _id: { $gt: lastSeenId } } : {})
                .sort({ _id: 1 })
                .limit(Math.min(50, job.limit - processed + 200))
                .toArray(),
        );
        if (!batch.length) {
          this.pushLog(job, logLine('به انتهای لیست کاربران اطلس رسیدیم ✓', 'success'));
          break;
        }

        for (const user of batch) {
          if (processed >= job.limit) break;
          if (this.stopRequested) break;
          await this.waitWhilePaused();

          const uid = user._id;
          // bookmark دقیقِ «همین کاربر» — نه آخرِ کل بچ (بگ گم‌شدن باقی
          // بچ وقتی پروسه وسط کار بمیرد). پیش از تلاش ذخیره می‌شود تا
          // resume بعدی از همین کاربر ادامه یابد (failed دوباره تلاش می‌شود).
          // قطعی موقع ذخیره = مکث تا وصل و سپس ذخیره — bookmark هرگز عقب نمی‌افتد.
          lastSeenId = uid;
          await this.netRetry(job, () => this.saveBookmark(ddb, lastSeenId as ObjectId)).catch(() => {});

          const outcome = await this.transferOneUser(job, user, sdb, ddb, progColl, images, ddb);
          if (outcome === 'skipped') {
            // قبلاً کامل شده — به سهمیهٔ جاب کسر نمی‌شود (خواستهٔ مالک:
            // limit=۱۰۰۰ یعنی ۱۰۰۰ کاربر «جدید»)
            if (job.usersSkipped > 0 && job.usersSkipped % 1000 === 0) {
              this.pushLog(job, logLine(`… ${job.usersSkipped.toLocaleString('fa-IR')} کاربر قبلاً کامل شده و رد شد`, 'info'));
            }
            continue;
          }
          processed++;
          job.usersDone++;
        }
        if (this.stopRequested) throw new Error('JOB_STOPPED');
      }

      job.status = 'done';
      this.clearNetWaiting(job);
      job.finishedAt = new Date().toISOString();
      this.pushLog(job, 
          logLine(
              `جاب انتقال به پایان رسید ✓ — ${job.usersDone} کاربر جدید` +
              (job.retriedUsers ? ` + ${job.retriedUsers} بازتلاش ناقص‌ها` : '') +
              `، ${job.docsCopied.toLocaleString('fa-IR')} سند، ${job.imagesDone} تصویر` +
              (job.imagesFailed ? `، ${job.imagesFailed} ناکام` : '') +
              (job.imagesDead ? `، ${job.imagesDead} مردهٔ سرچشمه` : ''),
              'success',
          ),
      );
      // (۲۴-۱۲) پایان طبیعی — سند job-state پاک شود (auto-resume نباید جابِ
      // تمام‌شده را ادامه بدهد)
      await this.persistJobState(job, images).catch(() => {});
      await this.clearJobStateIfOwner(job.id);
    } catch (err) {
      if ((err as Error).message === 'JOB_STOPPED') {
        job.status = 'stopped';
        this.clearNetWaiting(job);
        job.finishedAt = new Date().toISOString();
        this.pushLog(job, logLine('جاب متوقف شد — ادامه با «شروع» بعدی از همان کاربر', 'warn'));
        // توقف خواسته‌شده — سند job-state قبلاً در stop() پاک شد
      } else {
        throw err; // خطای منطقی به بیرون (failed)؛ خطای شبکه را نگهبان بالاتر می‌گیرد
      }
    } finally {
      await src.close().catch(() => {});
      await dst.close().catch(() => {});
    }
  }

  /** شمارندهٔ شکست پیاپی بین کاربران — برای توقف خودکار جاب */
  private consecutiveFailsVal = 0;

  /**
   * انتقال کامل یک کاربر — مسیر مشترکِ حلقهٔ عادی و sweep ناقص‌ها:
   * skip نسخه‌های done، تلاش با تحمل قطعی شبکه، ثبت done/partialImages/
   * failed در کالکشن پیشرفت و لاگ زندهٔ هر مرحله. خروجی «skipped» یعنی
   * کاربر قبلاً کامل شده و به سهمیهٔ جاب حساب نمی‌شود.
   */
  private async transferOneUser(
      job: AtlasTransferJob,
      user: Document,
      sdb: Db,
      ddb: Db,
      progColl: ReturnType<Db['collection']>,
      images: boolean,
      ddbForBookmark: Db,
  ): Promise<'skipped' | 'processed'> {
    const uid = user._id;
    const userName = String(user.user_name ?? '');
    const bUserName = (user.b_user_name as string) ?? null;

    // قبلاً کامل انجام شده — رد؛ به limit کسر نمی‌شود (خواستهٔ مالک ۲۰-۱۲:
    // جاب limit=۱۰۰۰ یعنی ۱۰۰۰ کاربر جدید). partialImages = اسناد آمده
    // ولی تصویرِ گذراً ناکام مانده — تلاش مجدد.
    const existing = await progColl.findOne({ _id: uid as never });
    if (existing?.status === 'done') {
      job.usersSkipped++;
      return 'skipped';
    }
    if (existing?.status === 'partialImages') {
      this.pushLog(job, logLine(`↻ ${userName}: تصاویر ناکام دارد — تلاش مجدد دانلود`, 'info'));
    } else {
      this.pushLog(job, 
          logLine(`⏳ در حال ایمپورت کاربر «${userName}»${bUserName ? ` (@${bUserName})` : ''}…`, 'info'),
      );
    }
    if (existing?.status === 'failed') {
      this.pushLog(job, logLine(`↻ ${userName} قبلاً شکست خورده بود — تلاش مجدد`, 'info'));
    }

    // سوابق تصاویر ناکام این کاربر از جاب‌های قبل — تصویری که ۳ بار از
    // سرچشمه نیامده «مرده» اعلام می‌شود و دیگر دانلودش تلاش نمی‌شود؛ کاربر
    // با تصاویرِ صرفاً مرده «done» حساب می‌شود (آگهی بدون عکس، در سایت فقط
    // کادرِ سادهٔ تمیز نشان می‌دهد — خواستهٔ مالک ۲۱-۱۲). شکست‌های «گذرا»
    // (محدودیت نرخ) هیچ‌وقت به سهمیهٔ مرگ نمی‌خورند.
    const prevFails = new Map<string, { tries: number; reason?: string }>();
    const prevList = Array.isArray((existing as { failedImages?: FailedImageInfo[] } | null)?.failedImages)
        ? ((existing as { failedImages?: FailedImageInfo[] }).failedImages ?? [])
        : [];
    for (const fi of prevList) {
      if (fi?.key) prevFails.set(String(fi.key), { tries: Number(fi.tries) || 0, reason: fi.reason });
    }

    const base = {
      userName,
      bUserName,
      docs: 0,
      imagesDone: 0,
      imagesFailed: 0,
      imagesSkipped: 0,
      imagesDead: 0,
      startedAt: new Date().toISOString(),
    };

    const attemptUser = async (): Promise<void> => {
      for (;;) {
        try {
          const docsRes = await this.transferUserDocs(sdb, ddb, user);
          if (docsRes.productIds.length) {
            this.pushLog(job, 
                logLine(
                    `آگهی‌های «${userName}»: ${docsRes.productIds.length} عدد — #${docsRes.productIds.slice(0, 6).join('، #')}` +
                    (docsRes.productIds.length > 6 ? '، …' : ''),
                    'info',
                ),
            );
          }
          let img: TransferImagesResult = { done: 0, failed: 0, skipped: 0, dead: 0, failedImages: [] };
          if (images) {
            img = await this.transferUserImages(sdb, user, ddb, job, prevFails, docsRes.files);
          }
          // اسناد کامل منتقل شد؛ فقط شکست‌های «گذرا» کاربر را ناقص
          // (partialImages) می‌کنند — تصاویر مردهٔ سرچشمه مانعِ «done»
          // نیستند؛ جاب بعدی هم فقط شکست‌های گذرا را دوباره می‌گیرد.
          const complete = img.failed === 0;
          await progColl.updateOne(
              { _id: uid as never },
              {
                $set: {
                  ...base,
                  status: complete ? 'done' : 'partialImages',
                  docs: docsRes.count,
                  products: docsRes.productIds.length,
                  imagesDone: img.done,
                  imagesFailed: img.failed,
                  imagesSkipped: img.skipped,
                  imagesDead: img.dead,
                  failedImages: img.failedImages.slice(0, 100),
                  finishedAt: new Date().toISOString(),
                },
              },
              { upsert: true },
          );
          job.docsCopied += docsRes.count;
          job.productsDone += docsRes.productIds.length;
          job.imagesDone += img.done;
          job.imagesFailed += img.failed;
          job.imagesSkipped += img.skipped;
          job.imagesDead += img.dead;
          this.consecutiveFailsVal = 0;
          const parts = [`${docsRes.count} سند`];
          if (docsRes.productIds.length) parts.push(`${docsRes.productIds.length} آگهی`);
          if (images) {
            parts.push(`${img.done} تصویر`);
            if (img.skipped) parts.push(`${img.skipped} از-قبل`);
            if (img.dead) parts.push(`${img.dead} مرده`);
            if (img.failed) parts.push(`${img.failed} ناکام`);
          }
          this.pushLog(job, 
              logLine(
                  `${complete ? '✔' : '⚠'} ${userName}${bUserName ? ` (@${bUserName})` : ''} — ${parts.join('، ')}` +
                  (img.failed ? ' (ناکام‌ها با جاب بعدی دوباره تلاش می‌شوند)' : ''),
                  complete ? 'success' : 'warn',
              ),
          );
          this.clearNetWaiting(job); // انتقال این کاربر موفق — دورهٔ انتظار (اگر بود) تمام شد
          return;
        } catch (err) {
          if ((err as Error).message === 'JOB_STOPPED') throw err;
          if (this.isNetWait(err)) {
            // قطعی همین‌جا — مکث و بعد تلاش همان کاربر از همان مرحله؛ حتی
            // وقتی سنجش اینترنت جواب می‌دهد ولی مبدأ/تصاویر هنوز نیامده‌اند،
            // علامت «در انتظار» روشن می‌ماند تا پنل مکث را ببیند (۲۱-۱۲)
            this.markNetWaiting(job, err);
            await this.waitOnline(job);
            await new Promise((r) => setTimeout(r, 1_500));
            continue;
          }
          throw err;
        }
      }
    };

    try {
      await attemptUser();
    } catch (err) {
      if ((err as Error).message === 'JOB_STOPPED') throw err;
      const reason = String((err as Error).message ?? err).slice(0, 300);
      await progColl
          .updateOne(
              { _id: uid as never },
              { $set: { ...base, status: 'failed', error: reason, finishedAt: new Date().toISOString() } },
              { upsert: true },
          )
          .catch(() => {});
      job.usersFailed++;
      this.consecutiveFailsVal++;
      this.pushLog(job, logLine(`✖ ${userName}: ${reason} — ذخیره شد، ادامه با کاربر بعدی`, 'error'));
      if (this.consecutiveFailsVal >= 10) {
        throw new Error(
            `${this.consecutiveFailsVal} شکست پیاپی — احتمالاً مشکل سیستمی؛ جاب متوقف شد. خطاها ذخیره‌اند؛ پس از رفع مشکل دوباره start کنید.`,
        );
      }
    }
    return 'processed';
  }

  /** مجموعه‌های سراسری — کپی کامل در ابتدای هر جاب (idempotent با upsert) */
  private async syncGlobals(job: AtlasTransferJob, sdb: Db, ddb: Db) {
    this.pushLog(job, logLine('هم‌گام‌سازی مجموعه‌های سراسری (دسته‌ها، استان‌ها، شمارنده‌ها…)'));
    let total = 0;
    for (const name of GLOBAL_COLLECTIONS) {
      try {
        let docs: Document[] = [];
        try {
          docs = await sdb.collection(name).find({}).toArray();
        } catch (e) {
          if (this.isNetWait(e)) throw e; // قطعی = مکث کل sync، نه جاافتادن بی‌صدا (۲۱-۱۲)
          continue; // کالکشن در مبدأ نیست
        }
        if (!docs.length) continue;
        const ops = docs.map((doc) => ({
          replaceOne: { filter: { _id: doc._id as never }, replacement: doc as never, upsert: true },
        }));
        await ddb.collection(name).bulkWrite(ops as never, { ordered: false });
        total += docs.length;
        this.pushLog(job, logLine(`   ${name}: ${docs.length.toLocaleString('fa-IR')} سند`, 'info'));

        const indexes = await sdb.collection(name).indexes().catch((e) => {
          if (this.isNetWait(e)) throw e; // قطعی = مکث، نه «مهم نیست»
          return [] as never[];
        });
        for (const ix of indexes) {
          if (ix.name === '_id_') continue;
          try {
            await ddb.collection(name).createIndex(ix.key as never, {
              name: ix.name,
              ...(ix.unique ? { unique: true } : {}),
              ...(ix.sparse ? { sparse: true } : {}),
            });
          } catch {
            /* ایندکس تکراری — مهم نیست */
          }
        }
      } catch (e) {
        if (this.isNetWait(e)) throw e; // قطعی = مکث sync و بازتلاش، نه هشدار
        this.pushLog(job, logLine(`⚠ ${name}: ${friendlyError(e)}`, 'warn'));
      }
    }
    this.pushLog(job, logLine(`سراسری‌ها: ${total} سند هم‌گام شد`, 'success'));
  }

  /** انتقال همهٔ اسناد وابستهٔ یک کاربر — عین مبدأ با همان _id.
   *  (۲۲-۱۲) files هم برمی‌گرداند تا transferUserImages همان کوئری‌های
   *  Product/VerificationOrder/File را به مبدأ نزند — دو سری رفت‌وبرگشت
   *  RTT ابریِ هر کاربر حذف شد. */
  private async transferUserDocs(
      sdb: Db,
      ddb: Db,
      user: Document,
  ): Promise<{ count: number; productIds: number[]; files: Document[] }> {
    const uid = user._id;
    let count = 0;

    // خود User — اگر avatar_url به آروان مرده اشاره می‌کند و فایل آواتارش
    // بعداً در transferUserImages بازسازی/بازنویسی می‌شود، اینجا هم به‌روزرسانی
    // می‌کنیم (File ردیف آواتار را پیدا و url جدید را روی User ست می‌کنیم).
    await ddb.collection('User').replaceOne({ _id: uid as never }, user as never, { upsert: true });
    count++;

    // آگهی‌ها
    const products = await sdb.collection('Product').find({ user_id: uid }).toArray();
    // id آگهی در مونگو عددی است (پاسکال/Counter) — File.related_id رشتهٔ همان
    const productNumericIds = products.map((p) => Number(p._id)).filter(Number.isFinite);
    if (products.length) {
      const ops = products.map((p) => ({
        replaceOne: { filter: { _id: p._id as never }, replacement: p as never, upsert: true },
      }));
      await ddb.collection('Product').bulkWrite(ops as never, { ordered: false });
      count += products.length;
    }

    // اسناد وابستهٔ آگهی — product_id عددی
    for (const { coll, field } of PRODUCT_SCOPED) {
      const docs = await sdb.collection(coll).find({ [field]: { $in: productNumericIds } }).toArray();
      if (!docs.length) continue;
      const ops = docs.map((d) => ({
        replaceOne: { filter: { _id: d._id as never }, replacement: d as never, upsert: true },
      }));
      await ddb.collection(coll).bulkWrite(ops as never, { ordered: false });
      count += docs.length;
    }

    // اسناد مستقیم کاربر
    for (const { coll, field } of USER_SCOPED) {
      if (coll === 'Product') continue; // بالاتر رفت
      if (coll === 'File') continue; // بالاتر: شامل آگهی‌ها هم هست
      if (coll === 'FavoriteSeller') {
        // دو-کاربره: فقط وقتی فروشنده هم منتقل شده باشد
        const docs = await sdb.collection(coll).find({ user_id: uid }).toArray();
        const dstIds = await this.dstUserIdsCache(ddb);
        for (const d of docs) {
          if (d.seller_id && !dstIds.has(String(d.seller_id))) continue;
          await ddb.collection(coll).replaceOne({ _id: d._id as never }, d as never, { upsert: true });
          count++;
        }
        continue;
      }
      const docs = await sdb.collection(coll).find({ [field]: uid }).toArray();
      if (!docs.length) continue;
      const ops = docs.map((d) => ({
        replaceOne: { filter: { _id: d._id as never }, replacement: d as never, upsert: true },
      }));
      await ddb.collection(coll).bulkWrite(ops as never, { ordered: false });
      count += docs.length;
    }

    // File — owner_id=کاربر (آواتار/گالری/مدارک احراز) + related_id در
    // {uid-رشته، idهای عددی آگهی‌ها، idهای رشتهٔ سفارش‌های احراز این کاربر}
    const relatedIds = [String(uid), ...productNumericIds.map(String)];
    {
      // مدارک احراز: File.related_id = ObjectId رشتهٔ VerificationOrder
      const vOrders = await sdb
          .collection('VerificationOrder')
          .find({ user_id: uid }, { projection: { _id: 1 } })
          .map((v) => String(v._id))
          .toArray();
      relatedIds.push(...vOrders);
    }
    const files = await sdb
        .collection('File')
        .find({ $or: [{ owner_id: uid }, { related_id: { $in: relatedIds } }] })
        .toArray();
    if (files.length) {
      const ops = files.map((d) => ({
        replaceOne: { filter: { _id: d._id as never }, replacement: d as never, upsert: true },
      }));
      await ddb.collection('File').bulkWrite(ops as never, { ordered: false });
      count += files.length;
    }

    // BComment — کامنت‌های پاسکال روی این فروشنده + نویسنده‌هایشان
    {
      const comments = await sdb.collection('BComment').find({ [BCOMMENT_SELLER_FIELD]: uid }).toArray();
      if (comments.length) {
        const authorIds = [...new Set(comments.map((c) => String(c.author_id)))];
        const authors = await sdb
            .collection('UserForBComment')
            .find({ _id: { $in: authorIds.map((a) => new ObjectId(a) as never) } })
            .toArray()
            .catch(() => []);
        for (const a of authors) {
          await ddb.collection('UserForBComment').replaceOne({ _id: a._id as never }, a as never, { upsert: true });
          count++;
        }
        const ops = comments.map((c) => ({
          replaceOne: { filter: { _id: c._id as never }, replacement: c as never, upsert: true },
        }));
        await ddb.collection('BComment').bulkWrite(ops as never, { ordered: false });
        count += comments.length;
      }
    }

    // اسناد دو-کاربره — فقط وقتی هر دو طرف منتقل شده‌اند
    {
      const dstIds = await this.dstUserIdsCache(ddb);
      for (const { coll, me, other } of PAIR_SCOPED) {
        const docs = await sdb.collection(coll).find({ [me]: uid }).toArray();
        for (const d of docs) {
          if (d[other] && !dstIds.has(String(d[other]))) continue;
          await ddb.collection(coll).replaceOne({ _id: d._id as never }, d as never, { upsert: true });
          count++;
        }
        const docs2 = await sdb.collection(coll).find({ [other]: uid }).toArray();
        for (const d of docs2) {
          if (d[me] && !dstIds.has(String(d[me]))) continue;
          await ddb.collection(coll).replaceOne({ _id: d._id as never }, d as never, { upsert: true });
          count++;
        }
      }
    }

    return { count, productIds: productNumericIds, files };
  }

  /**
   * بازنویسی url/thumb_url سند File «در مقصد» به مسیر عمومی لوکال — فقط
   * وقتی بایت‌ها واقعاً روی دیسک نشسته‌اند. مقدار قبلی در metadata.arvanUrl
   * نگه داشته می‌شود تا روزی بخواهیم به آروان برگردیم (restore) قابل بازگردانی
   * باشد. سند مبدأ (اطلس) دست نمی‌خورد.
   */
  private async rewriteFileUrls(ddb: Db | undefined, f: Document, key: string, thumbKey: string | null, thumbAbs: string | null): Promise<void> {
    if (!ddb) return;
    const newUrl = `${publicFilesBase()}/${key}`;
    if (f.url === newUrl && (f.thumb_url ?? '') === (thumbKey ? `${publicFilesBase()}/${thumbKey}` : null)) {
      return; // قبلاً بازنویسی شده
    }
    await ddb.collection('File').updateOne(
        { _id: f._id as never },
        {
          $set: {
            url: newUrl,
            ...(thumbKey ? { thumb_url: `${publicFilesBase()}/${thumbKey}` } : {}),
            // تاریخچهٔ آروان — برای بازگشت احتمالی آینده با restore-images-to-arvan
            ...(typeof f.url === 'string' && f.url !== newUrl
                ? { 'metadata.arvanUrl': f.url, 'metadata.arvanThumbUrl': f.thumb_url ?? null }
                : {}),
          },
        },
    );
    // اسلات آواتار: avatar_url خود کاربر هم به URL جدید اشاره شود
    // (User.avatarUrl توسط اپ برای نمایش مستقیم خوانده می‌شود)
    if (f.related_model === 'User' && f.field_key === 'avatar') {
      await ddb.collection('User').updateOne(
          { _id: f.owner_id as never },
          { $set: { avatar_url: newUrl } },
      ).catch(() => {});
    }
  }

  /** کش سریع idهای کاربران مقصد — برای چک اسناد دو-کاربره */
  private dstIdsCacheVal: { db: Db; ids: Set<string> } | null = null;
  private async dstUserIdsCache(ddb: Db): Promise<Set<string>> {
    if (this.dstIdsCacheVal?.db === ddb && this.dstIdsCacheVal.ids.size > 0) {
      return this.dstIdsCacheVal.ids;
    }
    const ids = new Set<string>();
    let after: ObjectId | null = null;
    for (;;) {
      const batch: Document[] = await ddb
          .collection('User')
          .find(after ? { _id: { $gt: after } } : {})
          .sort({ _id: 1 })
          .limit(1000)
          .project({ _id: 1 })
          .toArray()
          .catch(() => []);
      for (const b of batch) ids.add(String(b._id));
      if (batch.length < 1000) break;
      after = batch[batch.length - 1]._id as ObjectId;
    }
    this.dstIdsCacheVal = { db: ddb, ids };
    return ids;
  }

  /**
   * تصاویر کاربر — دانلود از سرچشمهٔ باسکول + حذف واترمارک پاسکال + ریسایز
   * (اصلی ۱۲۰۰px + تامبنیل ۵۰۰px — عین پایپ‌لاین reimport-buskool-images) و
   * ذخیره در «فولدر uploads واقعی پروژه» با همان storage_key/thumb_storage_key.
   * فایل موجود روی دیسک = رد (فقط URL بازنویسی می‌شود). تصویری که ۳ بار از
   * سرچشمه نیامده «مرده» اعلام می‌شود و دیگر تلاش نمی‌شود؛ خطاهای گذرا
   * (محدودیت نرخ/۵xx سرچشمه) به سهمیهٔ «مرگ» نمی‌خورند و با بک‌آف نمایی
   * تلاش می‌شوند (۲۱-۱۲). اصلِ بدون واترمارک هر تصویر آگهی هم کنار uploads
   * در uploads-originals می‌نشیند (روز ریبرند). URLهای سند File فقط وقتی
   * بایت‌ها واقعاً روی دیسک‌اند به مسیر عمومی <BASE>/uploads/<key>
   * بازنویسی می‌شوند. قطعی اینترنت وسط دانلود: با net-watch صبر و تلاش
   * مجددِ همان فایل.
   *
   * (۲۲-۱۲ — بهینه‌سازی سرعت) فایل‌ها با کارگرهای موازیِ محدود
   * (TRANSFER_IMAGE_CONCURRENCY، پیش‌فرض ۴) پردازش می‌شوند: هر کارگر
   * دانلود→پاک‌کردن واترمارک→ریسایز→واترمارک→نوشتن یک تصویر را کامل می‌کند
   * (پایپ‌لاین CPU و شبکه روی هم می‌افتند) و همهٔ کارگرها از «دروازهٔ نرخ»
   * مشترک می‌گذرند (pacing + خموش ۴۲۹) تا رفتار تک‌کارگر با سریعی قبلی
   * (۲۵۰-۵۰۰ms خواب بین دانلودها + ۴۲۹های رگباری) هیچ فرقی نکند.
   * اختصاص فایل به کارگرها به‌ترتیب لیست است و تا بسته شدن «همه» منتظر
   * می‌مانیم — خطای شبکه‌ای هر کارگر به بیرون می‌رود و کل کاربر (همان
   * سیاست قبلی: مکث و بازتلاش کل کاربر) توسط netRetry بالا گرفته می‌شود.
   */
  private async transferUserImages(
      sdb: Db,
      user: Document,
      ddb?: Db,
      job?: AtlasTransferJob,
      prevFails: Map<string, { tries: number; reason?: string }> = new Map(),
      preloaded?: Document[],
  ): Promise<TransferImagesResult> {
    const uid = user._id;
    // ریشهٔ آپلود همیشه از ریشهٔ ریپو حل می‌شود (UPLOAD_PATH می‌تواند مطلق
    // یا نسبی باشد) — نه از cwd پروسه که روی سرور dist است و تصاویر وسط
    // build پاک می‌شوند (خواستهٔ مالک ۲۰-۱۲: «به هیچ عنوان نه در dist»).
    const uploadRoot = resolveUploadRoot();
    const userName = String(user.user_name ?? '');

    // (۲۲-۱۲) فایل‌ها یک‌بار خوانده می‌شوند: transferUserDocs همین کوئری‌ها
    // را زده و لیست را پاس می‌دهد — دو سری رفت‌وبرگشت به مبدأ حذف شد.
    let files: Document[];
    if (preloaded?.length || preloaded) {
      files = preloaded;
    } else {
      const productIds = await sdb
          .collection('Product')
          .find({ user_id: uid }, { projection: { _id: 1 } })
          .map((p) => String(p._id))
          .toArray();
      // مدارک احرز: File.related_id = ObjectId رشتهٔ VerificationOrder
      const vOrderIds = await sdb
          .collection('VerificationOrder')
          .find({ user_id: uid }, { projection: { _id: 1 } })
          .map((v) => String(v._id))
          .toArray()
          .catch(() => [] as string[]);
      files = await sdb
          .collection('File')
          .find({
            $or: [{ owner_id: uid }, { related_id: { $in: [String(uid), ...productIds, ...vOrderIds] } }],
          })
          .toArray();
    }
    if (job && files.length) {
      this.pushLog(job, logLine(`در حال دانلود ${files.length} تصویر «${userName}»…`, 'info'));
    }
    // (۲۱-۱۲ — جاب‌های بزرگ) خطِ «⬇» برای تک‌تک تصاویر حذف می‌شود تا گزارشِ
    // زنده فقط خطوط معنادار (شروع/پایان/خطا) داشته باشد و سبک بماند
    const quiet = !!job && job.limit >= 50;

    const results: ImageOutcome[] = [];

    // ─── کارگرِ یک تصویر — عین بدنهٔ حلقهٔ سریالی قبلی، بی‌خواب‌های ثابت ───
    const processFile = async (f: Document): Promise<ImageOutcome> => {
      if (this.stopRequested) throw new Error('JOB_STOPPED');
      await this.waitWhilePaused();
      const key = f.storage_key as string | null;
      const thumbKey = (f.thumb_storage_key as string | null) ?? null;
      const originalUrl = (f.metadata as { originalUrl?: string } | null)?.originalUrl;
      const relId = String(f.related_id ?? '');
      const isProduct = f.related_model === 'Product';
      if (!key || !originalUrl) {
        return { kind: 'noSource', key: key ?? '(no-key)' }; // فایل قدیمی بدون کلید/سرچشمه — بازسازی‌ناپذیر
      }
      const fileLabel = key.split('/').pop() ?? key;
      const abs = join(uploadRoot, key);
      const thumbAbs = thumbKey ? join(uploadRoot, thumbKey) : null;
      // موجود روی دیسک = همان کافی است (فقط URL بازنویسی شود) — حتی اگر
      // قبلاً در فهرست شکست‌ها بوده؛ اولویت با دیسک است.
      if (existsSync(abs) && (!thumbAbs || existsSync(thumbAbs))) {
        await this.rewriteFileUrls(ddb, f, key, thumbKey, thumbAbs).catch((e) => {
          if (this.isNetWait(e)) throw e; // قطعی مقصد = مکث، نه URL بازنویسی‌نشده
        });
        return { kind: 'skipped', key };
      }
      // پیش‌تر «مرده» اعلام شده — دیگر دانلودش تلاش نمی‌شود
      const prev = prevFails.get(key);
      if (prev && prev.tries >= 3) {
        return { kind: 'dead', key, relId, reason: prev.reason, tries: prev.tries, url: originalUrl };
      }
      if (job && !quiet) {
        if (isProduct) this.pushLog(job, logLine(`⬇ دانلود تصویر آگهی #${relId} — ${fileLabel}`, 'info'));
        else if (f.related_model === 'User')
          this.pushLog(job, logLine(`⬇ دانلود تصویر کاربری «${userName}» — ${fileLabel}`, 'info'));
        else this.pushLog(job, logLine(`⬇ دانلود تصویر ${String(f.related_model ?? '')} — ${fileLabel}`, 'info'));
      }
      try {
        // دروازهٔ نرخ مشترک — شروع دانلود فاصله می‌گیرد؛ ۴۲۹ فعال = صبر
        // (جایگزین sleep ثابت ۲۵۰-۵۰۰ms؛ با کارگرهای موازی هم رفتار
        // مؤدبانه با سرچشمه حفظ می‌شود)
        await this.rateGate.acquire();
        const res = await this.fetchImageNet(originalUrl);
        if ('dead' in res) {
          if (res.soft) {
            // محدودیت نرخ/خطای گذرای سرچشمه — به سهمیهٔ «مرگ» نمی‌خورد
            // (خواستهٔ مالک ۲۱-۱۲: تلاش بعدی باید بتواند بگیرد)؛ این تصویر
            // «ناکامِ گذرا» می‌ماند و جاب/sweep بعدی دوباره می‌گیرد.
            // (۲۲-۱۲ — اصلاح ناسازگاری هارنس/کد ۲۱-۱۲) softها هم «شمارش‌دار»
            // شدند: هر جابِ بازتلاش، triesِ قبلی را یک می‌شمارد و پس از ۳ جابِ
            // ناکام، تصویرِ گذرا-به-ظاهر هم مرده اعلام می‌شود — وگرنه یک 403
            // همیشگی (بلاک باسکول) هر جاب را می‌بلعید و کاربر هیچ‌وقت done
            // نمی‌شد؛ این همان چیزی است که جاب۳ هارنس از ابتدا انتظارش را
            // داشت. تلاش‌های «داخل جاب» (بک‌آفهای ۸۷ثانیه‌ای fetchImage) به
            // سهمیه نمی‌خورند — فقط تلاش‌های «جاب‌به‌جاب».
            const tries = (prev?.tries ?? 0) + 1;
            if (tries >= 3) {
              return { kind: 'dead', key, relId, reason: res.dead, tries, url: originalUrl };
            }
            return { kind: 'soft', key, relId, reason: `${res.dead} (گذرا)`, tries, url: originalUrl };
          }
          // ۴۰۴/۴۱۰ «مردهٔ قطعی» است؛ بقیهٔ شکست‌ها تا ۳ جاب تلاش می‌شوند
          const tries = res.final ? 3 : (prev?.tries ?? 0) + 1;
          if (tries >= 3) {
            return { kind: 'dead', key, relId, reason: res.dead, tries, url: originalUrl };
          }
          return { kind: 'failed', key, relId, reason: res.dead, tries, url: originalUrl };
        }
        // حذف واترمارک باسکول — فقط تصاویر آگهیِ سرچشمهٔ باسکول
        const importedFrom = (f.metadata as { importedFrom?: string } | null)?.importedFrom;
        const isBuskool = importedFrom === 'buskool' || /buskool/i.test(originalUrl);
        let out = res.buf;
        let wmFailed = false;
        if (isProduct && isBuskool) {
          const wm = await cleanPascalWatermark(res.buf);
          if (wm.status === 'removed') out = wm.buf;
          else if (wm.status === 'failed') {
            // (۰۱-۰۱ — قانون سخت v6): واترمارک پاک نشد → تصویر نوشته نمی‌شود؛
            // آیتم failed می‌ماند تا دفعهٔ بعد (با تمپلیت بهتر) دوباره ساخته شود.
            wmFailed = true;
          }
        }
        if (wmFailed) {
          return { kind: 'failed', key, relId, reason: 'WM_NOT_REMOVABLE', tries: (prev?.tries ?? 0) + 1, url: originalUrl };
        }
        // واترمارک آیمچ (خواستهٔ مالک ۲۰-۱۲): عکس باسکول بعد از پاک‌شدن
        // نشان پاسکال، نشانِ خودمان را می‌گیرد — عین آپلود عادی سایت.
        // TRANSFER_WATERMARK_ENABLED پیش‌فرض روشن؛ فقط تصاویر آگهی
        // (آواتار/مدارک نه).
        const wmOn = String(process.env.TRANSFER_WATERMARK_ENABLED ?? 'true').toLowerCase() !== 'false';
        const applyWm = wmOn && isProduct;
        // ریسایز عین پایپ‌لاین بازسازی: اصلی + تامبنیل — اگر تامبنیل کلیدش
        // موجود است وگرنه از همان اصلی کوچک می‌شود (جدول‌های قدیمی)
        const built = await this.buildImageVariants(out, thumbAbs !== null, applyWm);
        await mkdir(dirname(abs), { recursive: true });
        await this.atomicWrite(abs, built.main);
        if (thumbAbs && built.thumb) {
          await mkdir(dirname(thumbAbs), { recursive: true });
          await this.atomicWrite(thumbAbs, built.thumb);
        }
        // اصلِ بدون واترمارک (خواستهٔ مالک ۲۱-۱۲ — روز ریبرند): نسخهٔ تمیزِ
        // همان تصویر با همان کلید در uploads-originals کنار uploads می‌نشیند
        // (بیرون از مسیر سرو عمومی) و سند File هم metadata.originalKey می‌گیرد.
        // فقط تصاویر آگهیِ واترمارک‌خورده — آواتار/مدارک واترمارک نمی‌گیرند و
        // اصلِ خودشان همان فایل اصلی است.
        if (isProduct && built.clean) {
          const origAbs = join(resolveOriginalsRoot(uploadRoot), key);
          await mkdir(dirname(origAbs), { recursive: true });
          await this.atomicWrite(origAbs, built.clean).catch(() => {});
          if (ddb) {
            await ddb
                .collection('File')
                .updateOne({ _id: f._id as never }, { $set: { 'metadata.originalKey': key } })
                .catch((e) => {
                  if (this.isNetWait(e)) throw e; // قطعی مقصد = مکث، نه کلید اریجینال گم‌شده
                });
          }
        }
        // بایت‌ها نشستند — URL سند File به مسیر عمومی سرور بازنویسی می‌شود
        await this.rewriteFileUrls(ddb, f, key, thumbKey, thumbAbs).catch((e) => {
          if (this.isNetWait(e)) throw e; // قطعی مقصد = مکث کاربر، نه آدرسِ نشسته‌نشده
        });
        return { kind: 'done', key };
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        if (this.isNetWait(err)) throw err; // خطای شبکه = مکث و بازتلاشِ کاربر، نه «تصویر ناکام»
        return {
          kind: 'failed',
          key,
          relId,
          reason: String((err as Error).message ?? err).slice(0, 80),
          tries: (prev?.tries ?? 0) + 1,
          url: originalUrl,
        };
      }
    };

    // ─── تخصیص کارگرها — فایل i به کارگر i%N؛ تا همه بسته شوند ─────────
    if (files.length) {
      const workers: Promise<void>[] = [];
      let next = 0;
      const take = (): number => next++;
      const runWorker = async (): Promise<void> => {
        for (;;) {
          const i = take();
          if (i >= files.length) return;
          const out = await processFile(files[i]);
          if (out.kind !== 'skipped' && out.kind !== 'noSource' && out.kind !== 'done') {
            // خطای تصویر لاگ می‌شود — عین پیام‌های حلقهٔ سریالی قبلی
            const isProduct = files[i].related_model === 'Product';
            const relId = String(files[i].related_id ?? '');
            if (out.kind === 'soft' && job) {
              this.pushLog(job, logLine(`✗ تصویر ${isProduct ? `آگهی #${relId}` : String(files[i].related_model ?? '')} فعلاً از سرچشمه نیامد (${out.reason}) — گذرا؛ بعداً دوباره تلاش می‌شود`, 'warn'));
            } else if (out.kind === 'dead' && job) {
              this.pushLog(job, logLine(`☠ تصویر ${isProduct ? `آگهی #${relId}` : String(files[i].related_model ?? '')} پس از ${out.tries ?? 3} تلاش رها شد (${out.reason}) — سرچشمه جواب نمی‌دهد؛ آگهی بدون تصویر می‌ماند`, 'warn'));
            } else if (out.kind === 'failed' && job) {
              this.pushLog(job, logLine(`✗ تصویر ${isProduct ? `آگهی #${relId}` : String(files[i].related_model ?? '')} از سرچشمه نیامد (${out.reason}) — تلاش ${out.tries ?? 1} از ۳؛ جاب بعدی دوباره می‌گیرد`, 'warn'));
            }
          }
          results.push(out);
        }
      };
      // کارگرها فقط برای فایل‌هایی که واقعاً کار دارند معنی‌دارند — cap روی
      // min(تعداد فایل, concurrency)
      const n = Math.min(IMAGE_CONCURRENCY, files.length);
      for (let w = 0; w < n; w++) workers.push(runWorker());
      await Promise.all(workers);
    }

    // ─── جمع‌کردن نتیجه — عین شمارش سریالی قبلی ───────────────────────────
    let done = 0;
    let failed = 0;
    let skipped = 0;
    let dead = 0;
    let noSource = 0;
    const failedImages: FailedImageInfo[] = [];
    for (const r of results) {
      if (r.kind === 'done') done++;
      else if (r.kind === 'skipped') skipped++;
      else if (r.kind === 'noSource') {
        skipped++;
        noSource++;
      } else if (r.kind === 'soft') {
        failed++;
        failedImages.push({ key: r.key, relId: r.relId, reason: r.reason, tries: r.tries ?? 0, url: r.url });
      } else if (r.kind === 'dead') {
        dead++;
        failedImages.push({ key: r.key, relId: r.relId, reason: r.reason, tries: r.tries ?? 3, url: r.url });
      } else if (r.kind === 'failed') {
        failed++;
        failedImages.push({ key: r.key, relId: r.relId, reason: r.reason, tries: r.tries ?? 1, url: r.url });
      }
    }
    if (job && noSource) {
      this.pushLog(job, logLine(`${noSource} فایل بدون کلید/سرچشمه — بازسازی‌ناپذیر، رد شد`, 'info'));
    }
    return { done, failed, skipped, dead, failedImages };
  }

  /**
   * ریسایز اصلی/تامبنیل — عین encodeMain/encodeThumb اسکریپت بازسازی.
   * watermark=true: نشانِ آیمچ عین آپلود عادی روی خروجی نهایی می‌نشیند
   * (حذف پاسکول → ریسایز → واترمارک آیمچ). applyImachWatermark خودش
   * تصاویر کوچک را رد می‌کند و best-effort است — هرگز خطا نمی‌دهد.
   */
  private async buildImageVariants(
      buf: Buffer,
      withThumb: boolean,
      watermark = false,
  ): Promise<{ main: Buffer; thumb: Buffer | null; clean: Buffer | null }> {
    try {
      const sharp = (await import('sharp')).default;
      const main = await sharp(buf)
          .rotate()
          .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
          .toFormat('jpeg', { quality: 84, mozjpeg: true })
          .toBuffer();
      let thumb: Buffer | null = null;
      if (withThumb) {
        thumb = await sharp(buf)
            .rotate()
            .resize(500, 500, { fit: 'inside', withoutEnlargement: true })
            .toFormat('jpeg', { quality: 78, mozjpeg: true })
            .toBuffer();
      }
      if (!watermark) return { main, thumb, clean: null };
      const mainOut = await applyImachWatermark(main);
      const thumbOut = thumb ? await applyImachWatermark(thumb) : null;
      // clean = اصلِ بدون نشان آیمچ (حذف نشان پاسکال هم قبلاً انجام شده) —
      // فقط وقتی نشان واقعاً نشسته؛ تصویر کوچکی که واترمارک نگرفته، اصلِ
      // خودش همان main است و نسخهٔ موازی نمی‌خواهد.
      const clean = Buffer.compare(mainOut, main) === 0 ? null : main;
      return { main: mainOut, thumb: thumbOut, clean };
    } catch {
      // sharp روی این تصویر خطا داد (فرمت عجیب؟) — عین خودش بنشیند
      return { main: buf, thumb: null, clean: null };
    }
  }

  /** نوشتن اتمیک — فایل نیمه‌کاره هرگز «موجود» دیده نمی‌شود (resume سالم) */
  private async atomicWrite(abs: string, data: Buffer): Promise<void> {
    const part = `${abs}.part`;
    await writeFile(part, data);
    await rename(part, abs);
  }

  /**
   * دانلود تصویر با تحمل قطعی شبکه — خطای شبکه‌ای یعنی صبر تا وصل شدن و
   * تلاش دوبارهٔ همان فایل؛ پاسخ «مرده» (۴۰۴/محتوای غیرتصویر/…) شکستِ
   * همان فایل است و جاب ادامه می‌یابد.
   * (۲۲-۱۲) نتیجهٔ هر تلاش به دروازهٔ نرخ گزارش می‌شود تا خموش ۴۲۹ و
   * گشایش فاصلهٔ هدف، تصمیمِ «یک‌جا» کل جاب باشد نه هر تلاش جدا.
   */
  private async fetchImageNet(url: string): Promise<{ buf: Buffer } | { dead: string; final?: boolean; soft?: boolean }> {
    let hardFails = 0;
    for (;;) {
      try {
        const out = await this.fetchImage(url);
        if (this.current) this.clearNetWaiting(this.current);
        return out;
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        if (this.isNetWait(err)) {
          const job = this.current; // در فراخوانی تست/تکی می‌تواند نباشد
          if (job) {
            this.markNetWaiting(job, err);
            await this.waitOnline(job);
          } else {
            await new Promise((r) => setTimeout(r, 5_000));
          }
          await new Promise((r) => setTimeout(r, 1_500));
          continue;
        }
        // خطای غیرشبکه‌ایِ عجیب — چند تلاش با فاصلهٔ نمایی، بعد مرده
        const waits = [2_000, 8_000, 20_000];
        if (hardFails >= waits.length) return { dead: String((err as Error).message ?? err).slice(0, 60) };
        await new Promise((r) => setTimeout(r, waits[hardFails]));
        hardFails++;
      }
    }
  }

  /**
   * دانلود یک تصویر با هدر مرورگر. Content-Type آروان برای عکس‌های باسکول
   * «binary/octet-stream» است — اعتماد به آن هدر همهٔ دانلودها را می‌کشت
   * (بگ ۲۰-۱۲: هر تصویر «از سرچشمه نیامد»!)؛ به‌جایش با بویای جادویی خود
   * بافر تشخیص می‌دهیم. ۴۰۴/۴۱۰ = مردهٔ قطعی؛ ۴۰۳/۴۲۹/۵xx سه تلاش سبک و
   * بعد «مردهٔ این نوبت» (جاب‌های بعدی تا سقف ۳ بازتلاش می‌کنند). خطای
   * شبکه‌ای پرتاب می‌شود تا net-watch منتظر بازگشت اینترنت بماند.
   * (۲۲-۱۲) هر نتیجه به دروازهٔ نرخ مشترک گزارش می‌شود — دیدن ۴۲۹ همهٔ
   * کارگران را موقتاً خفه می‌کند و موفقیت‌ها فاصلهٔ هدف را آرام می‌کنند.
   */
  private async fetchImage(url: string): Promise<{ buf: Buffer } | { dead: string; final?: boolean; soft?: boolean }> {
    let transientFails = 0;
    for (;;) {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
        headers: BROWSER_HEADERS,
        redirect: 'follow',
      });
      const status = res.status;
      this.rateGate.report(status === 429 ? 429 : 'ok');
      if (status === 404 || status === 410) return { dead: String(status), final: true };
      if (status === 403 || status === 429 || status === 408 || status >= 500) {
        // (۲۱-۱۲ — «تعداد آگهی‌هایی که عکسهایشون دانلود نمیشه زیاد میشه»)
        // علت اصلی: بلاک/محدودیت نرخ باسکول که با دانلودِ پی‌درپیِ جاب‌های
        // پیاپی جدی‌تر می‌شود؛ فاصلهٔ ثابت ۲-۳ثانیه‌ایِ قبلی برای سپری‌شدنش
        // کافی نبود و هر سه تلاشِ همان جاب می‌سوخت. حالا: بک‌آف نمایی داخل
        // همان جاب (تا ۴ بار) و شکستِ نهاییِ این نوبت «گذرا/soft» — به سهمیهٔ
        // «مرگِ ۳ جابی» نمی‌خورد تا با بازگشتِ آرامِ سرچشمه، تلاش بعدی بگیرد.
        const waits = [3_000, 9_000, 25_000, 50_000];
        if (transientFails >= waits.length) return { dead: String(status), soft: true };
        await new Promise((r) =>
          setTimeout(r, status === 429 ? Math.round(waits[transientFails] * 1.5) : waits[transientFails]),
        );
        transientFails++;
        continue;
      }
      if (!res.ok) return { dead: String(status) }; // ۴۰۰/۴۰۱/… — سرچشمه نمی‌دهد
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > 8 * 1024 * 1024) {
        return { dead: buf.length ? 'too-large' : 'empty' };
      }
      if (!this.looksLikeImage(buf)) {
        return { dead: 'not-image' }; // صفحهٔ HTML خطا / محتوای غیرتصویر
      }
      return { buf };
    }
  }

  /** بویای جادویی فرمت‌های تصویری رایج — JPEG/PNG/WebP/GIF/BMP/HEIC/TIFF */
  private looksLikeImage(buf: Buffer): boolean {
    if (buf.length < 12) return false;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // PNG
    const head4 = buf.subarray(0, 4).toString('latin1');
    if (head4 === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return true;
    if (buf.subarray(0, 3).toString('latin1') === 'GIF') return true;
    if (buf[0] === 0x42 && buf[1] === 0x4d) return true; // BMP
    if (buf.subarray(4, 8).toString('latin1') === 'ftyp') return true; // HEIC/AVIF
    if (head4 === 'II*\u0000' || head4 === 'MM\u0000*') return true; // TIFF
    return false;
  }

  private async waitWhilePaused(): Promise<void> {
    while (this.paused) await new Promise((r) => setTimeout(r, 500));
  }

  /** اتصال مونگو با بازتلاشِ قطعی — سهمِ مسیر دیمت (۲۴-۱۲) */
  private async connectWithRetryFor(job: AtlasTransferJob, url: string, ms: number): Promise<MongoClient> {
    for (;;) {
      try {
        const c = new MongoClient(url, { serverSelectionTimeoutMS: ms, maxPoolSize: 20 });
        await c.connect();
        await c.db('admin').command({ ping: 1 });
        return c;
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        if (!this.isNetWait(err)) throw err;
        this.markNetWaiting(job, err);
        await this.waitOnline(job);
      }
    }
  }

  // ═══════════════════════ مهاجرت دیمت (۲۴-۱۲) ═══════════════════════
  //
  // خواستهٔ مالک: «یه سری کاربرا هم از دیمت کپی شدن. بعضی‌ها آگهی هم دارن اما
  // تصاویرشون برای همیشه از دست رفته (دیمت دیگه بالا نیست). این‌ها رو هم خودشون
  // و آگهی‌هاشون رو بدون تصویر عیناً کپی کن تا خودشون بیان و تصاویر رو یه بار
  // دیگه آپلود کنن.»
  //
  // منبع: daymat_online_db روی همان کلاستر مبدأ (اطلس) — با DAYMAT_DB_NAME
  // قابل تغییر. مقصد: همان مونگوی پارس‌پک. نگاشت‌ها عین daymat.service.ts
  // (تسک ۳۵) اما «خام مونگو» — هم‌شکل با مسیر انتقال اطلس، idempotent با
  // upsert و قابل اجرای مکرر. تصاویر دانلود نمی‌شوند: سرچشمهٔ آروان دیمت
  // مرده است؛ File هم کپی نمی‌شود (فایل بدون بایتِ روی دیسک فقط کادرِ خطا
  // می‌سازد) — کاربر بعداً خودش عکس آپلود می‌کند.

  /** شماره‌هایی که مالک صریحاً از مهاجرت دیمت خارج کرد (خودش + ادمین دیمت) */
  private static readonly DAYMAT_EXCLUDED = new Set(['09120000000', '09196421264']);

  private daymatDbName(): string {
    return process.env.DAYMAT_DB_NAME || 'daymat_online_db';
  }

  /** وضعیت دیمت در getInfo — شمارش کاربران/آگهی‌های قابل انتقال */
  async getDaymatInfo() {
    const srcUrl = atlasSourceUrl();
    if (!srcUrl) return { ok: false, error: 'آدرس مبدأ در دسترس نیست.', users: 0, ads: 0, migratedUsers: 0, migratedProducts: 0 };
    const src = await this.connect(srcUrl, 8000);
    if (!src.client) return { ok: false, error: src.error, users: 0, ads: 0, migratedUsers: 0, migratedProducts: 0 };
    try {
      const ddb = src.client.db(this.daymatDbName());
      const [users, ads] = await Promise.all([
        ddb.collection('User').countDocuments({}).catch(() => 0),
        ddb.collection('Ad').countDocuments({ status: 'active' }).catch(() => 0),
      ]);
      // واقعیِ مستثنی‌ها را بشمار (نه عدد ثابت) — شمارش «قابل انتقال»
      const excluded = await ddb
          .collection('User')
          .countDocuments({ phone: { $in: [...AtlasTransferService.DAYMAT_EXCLUDED] } } as never)
          .catch(() => 0);
      // مقصد: چند کاربر/آگهی دیمیتی از قبل آمده‌اند
      const dst = await this.connect(parsMongoUrl(), 5000);
      let migratedUsers = 0;
      let migratedProducts = 0;
      if (dst.client) {
        try {
          const dstDb = dst.client.db(parsMongoDb());
          migratedUsers = await dstDb.collection('User').countDocuments({ 'd.source': 'daymat' }).catch(() => 0);
          migratedProducts = await dstDb.collection('Product').countDocuments({ 'd.source': 'daymat' }).catch(() => 0);
        } finally {
          await dst.client.close().catch(() => {});
        }
      }
      return { ok: true, users: Math.max(0, users - excluded), ads, migratedUsers, migratedProducts };
    } finally {
      await src.client.close().catch(() => {});
    }
  }

  /** اجرای مهاجرت دیمت — خروجی همان شکل جاب اطلس برای UI مشترک */
  startDaymat(): { jobId: string } {
    if (this.current?.status === 'running') {
      throw AppError.conflict('یک جاب در حال اجراست — منتظر بمانید یا متوقفش کنید.', 'ATLAS_BUSY');
    }
    const job: AtlasTransferJob = {
      id: randomUUID(),
      status: 'running',
      startedAt: new Date().toISOString(),
      limit: 1, // واحد جاب = «کل مهاجرت دیمت»
      offset: 0,
      usersDone: 0,
      usersFailed: 0,
      usersSkipped: 0,
      docsCopied: 0,
      productsDone: 0,
      imagesDone: 0,
      imagesFailed: 0,
      imagesSkipped: 0,
      imagesDead: 0,
      retriedUsers: 0,
      waitingForNet: false,
      netWaitSince: null,
      log: [logLine('مهاجرت دیمت شروع شد — کاربران و آگهی‌ها بدون تصویر (سرچشمهٔ عکس مرده است)')],
    };
    this.current = job;
    this.stopRequested = false;
    this.pauseRequested = false;
    this.paused = false;

    void (async () => {
      await this.persistJobState(job, false);
      this.startPersistLoop(job, false);
      try {
        await this.runWithNetGuard(job, atlasSourceUrl(), parsMongoUrl(), false, true);
        job.status = 'done';
        job.finishedAt = new Date().toISOString();
        this.pushLog(
            job,
            logLine(
                `مهاجرت دیمت به پایان رسید ✓ — ${job.usersDone} کاربر، ${job.productsDone} آگهی بدون تصویر`,
                'success',
            ),
        );
        await this.persistJobState(job, false);
        await this.clearJobStateIfOwner(job.id);
      } catch (err: unknown) {
        job.status = 'failed';
        job.error = friendlyError(err);
        job.finishedAt = new Date().toISOString();
        this.pushLog(job, logLine(`خطای کشنده: ${job.error}`, 'error'));
      } finally {
        this.stopPersistLoop();
      }
    })();

    return { jobId: job.id };
  }

  /**
   * هستهٔ مهاجرت دیمت — نگاشت فیلدها عین daymat.service.ts (تسک ۳۵) ولی
   * خام مونگو. idempotency: شماره تلفن (کاربر) و d.daymatAdId (آگهی).
   */
  private async runDaymat(job: AtlasTransferJob, srcRoot: MongoClient, dstRoot: MongoClient): Promise<void> {
    const ddb = srcRoot.db(this.daymatDbName());
    const dstdb = dstRoot.db(parsMongoDb());

    // ── کاربران دیمت → User آیمچ (عین ساختار اسکیمای User) ──
    type DmUser = { _id: unknown; phone: string; fullName?: string; gender?: string; status?: string; membershipTier?: string; isPhoneVerified?: boolean; bio?: string; email?: string; createdAt?: Date; provinceCode?: string; cityCode?: string };
    const dmUsers = (await ddb.collection('User').find({}).toArray()) as unknown as DmUser[];
    type DmBusiness = { _id: unknown; ownerUserId: unknown; name: string; shortDescription?: string; description?: string; type?: string; phone?: string };
    const dmBusinesses = (await ddb.collection('Business').find({}).toArray()) as unknown as DmBusiness[];
    const bizByOwner = new Map<string, DmBusiness>();
    for (const b of dmBusinesses) {
      const k = String(b.ownerUserId);
      if (!bizByOwner.has(k)) bizByOwner.set(k, b);
    }

    // شهر دیمت → id شهر آیمچ (همدان=427 پیش‌فرض — عین daymat.service)
    const dmCities = await ddb
        .collection('Location')
        .find({ type: 'city' })
        .project({ cityCode: 1, title: 1 })
        .toArray()
        .catch(() => [] as Document[]);
    const dmCityByCode = new Map<string, string>();
    for (const l of dmCities) {
      if (l.cityCode) dmCityByCode.set(String(l.cityCode), String(l.title ?? ''));
    }
    const imachCities = await dstdb
        .collection('Location')
        .find({ type: 'city' }, { projection: { name: 1, buskool_id: 1 } })
        .toArray()
        .catch(() => [] as Document[]);
    const imachCityByName = new Map<string, number>();
    for (const l of imachCities) {
      imachCityByName.set(String(l.name ?? '').trim(), Number(l.buskol_id));
    }

    // Counter محصول مقصد — idهای تازهٔ آگهی
    const counterRow = await dstdb.collection('Counter').findOne({ _id: 'product' as never });
    let nextId = Math.max(Number(counterRow?.seq ?? 0), 0);
    if (!counterRow) {
      const max = await dstdb
          .collection('Product')
          .find({}, { projection: { _id: 1 } })
          .sort({ _id: -1 })
          .limit(1)
          .next()
          .catch(() => null);
      nextId = (max ? Number(max._id) : 0) + 1000;
    }

    const jobs: { dmUser: DmUser; biz?: DmBusiness }[] = [];
    for (const u of dmUsers) {
      if (AtlasTransferService.DAYMAT_EXCLUDED.has(u.phone)) continue;
      jobs.push({ dmUser: u, biz: bizByOwner.get(String(u._id)) });
    }
    this.pushLog(job, logLine(`${jobs.length} کاربر دیمت قابل انتقال (شماره‌های مستثنی کنار)`));

    // نگاشت id دیمت → سند User مقصد
    const imachByDmId = new Map<string, { _id: unknown; isNew: boolean }>();
    const usedUserNames = new Set<string>();
    for (const { dmUser: u, biz } of jobs) {
      if (this.stopRequested) throw new Error('JOB_STOPPED');
      await this.waitWhilePaused();
      const dmId = String(u._id);
      try {
        // idempotent — قبلاً مهاجرت‌شده؟
        const existing = await dstdb.collection('User').findOne({ 'd.daymatUserId': dmId } as never, { projection: { _id: 1 } });
        if (existing) {
          imachByDmId.set(dmId, { _id: existing._id, isNew: false });
          job.usersSkipped++;
          continue;
        }
        // شمارهٔ تکراری؟ (مثلاً قبلاً باسکولی/خودی آمده) — کالاها به همان حساب می‌چسبند
        const byPhone = await dstdb.collection('User').findOne({ phone: u.phone } as never);
        if (byPhone) {
          // d و import_source فقط اگر خالی‌اند پر می‌شوند — منبع قبلی دست نمی‌خورد
          const patch: Document = { d: this.dmUserData(u, dmId, biz) };
          if (!byPhone.import_source) patch.import_source = 'daymat';
          await dstdb.collection('User').updateOne({ _id: byPhone._id as never }, { $set: patch });
          imachByDmId.set(dmId, { _id: byPhone._id, isNew: false });
          job.usersDone++;
          job.docsCopied++;
          this.pushLog(job, logLine(`↷ ${u.phone} از قبل در آیمچ بود — آگهی‌هایش به همین حساب می‌چسبند`));
          continue;
        }
        // کاربر تازه — عین فیلدهای اسکیمای User (raw keys)
        const tokens = (u.fullName ?? '').trim().split(/\s+/).filter(Boolean);
        let userName = '';
        while (!userName || usedUserNames.has(userName)) userName = this.genUserName();
        usedUserNames.add(userName);
        const doc: Document = {
          _id: new ObjectId(),
          phone: u.phone,
          user_name: userName,
          first_name: tokens.length > 1 ? tokens[0] : (tokens[0] ?? ''),
          last_name: tokens.length > 1 ? tokens.slice(1).join(' ') : '',
          ...(u.gender === 'male' || u.gender === 'female' ? { sex: u.gender === 'male' ? 'آقا' : 'خانم' } : {}),
          role: 'USER',
          is_buyer: true,
          is_seller: true,
          is_active: true,
          is_verified: false,
          wallet_balance: 0,
          province_id: 30,
          import_source: 'daymat',
          d: this.dmUserData(u, dmId, biz),
          ...(biz?.description?.trim() || biz?.shortDescription?.trim()
              ? { business_desc: (biz.description ?? biz.shortDescription ?? '').trim() }
              : {}),
          profile: {
            isCompany: !!biz,
            ...(biz?.name ? { companyName: biz.name } : {}),
            ...(biz?.type ? { activityDomain: biz.type } : {}),
          },
          created_at: u.createdAt instanceof Date ? u.createdAt : new Date(),
          updated_at: new Date(),
        };
        await dstdb.collection('User').insertOne(doc as never);
        imachByDmId.set(dmId, { _id: doc._id, isNew: true });
        job.usersDone++;
        job.docsCopied++;
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        job.usersFailed++;
        this.pushLog(job, logLine(`✖ کاربر دیمت ${u.phone}: ${friendlyError(err).slice(0, 120)}`, 'error'));
      }
    }
    this.pushLog(job, logLine(`کاربران دیمت: ${job.usersDone} آمده (${job.usersSkipped} از قبل، ${job.usersFailed} خطا)`, 'success'));

    // ── آگهی‌های فعال دیمت → Product آیمچ ──
    type DmAd = { _id: unknown; businessId?: unknown; createdByUserId?: unknown; categoryId?: string; title: string; productType?: string; description?: string; unitId?: unknown; unitBaseTitle?: string; unitQty?: number; unitPrice?: number; singleUnitPrice?: number; consumerPrice?: number; minQuantity?: number; availableQuantity?: number; provinceCode?: string; cityCode?: string; createdAt?: Date; updatedAt?: Date };
    const dmAds = (await ddb.collection('Ad').find({ status: 'active' }).toArray()) as unknown as DmAd[];
    const dmUnits = new Map<string, string>();
    for (const unit of await ddb.collection('Unit').find({}).project({ title: 1 }).toArray().catch(() => [] as Document[])) {
      dmUnits.set(String(unit._id), String(unit.title ?? ''));
    }
    // دسته‌های مقصد برای نگاشت برگ/پدر
    const dstCats = await dstdb
        .collection('Category')
        .find({}, { projection: { _id: 1, parent_id: 1, category_name: 1 } })
        .toArray()
        .catch(() => [] as Document[]);
    const catById = new Map<number, { parentId: number | null; name: string }>();
    for (const c of dstCats) {
      catById.set(Number(c._id), { parentId: c.parent_id == null ? null : Number(c.parent_id), name: String(c.category_name ?? '') });
    }
    const catByName = new Map<string, number>();
    for (const c of dstCats) catByName.set(String(c.category_name ?? ''), Number(c._id));

    let adsDone = 0;
    for (const ad of dmAds) {
      if (this.stopRequested) throw new Error('JOB_STOPPED');
      await this.waitWhilePaused();
      const adId = String(ad._id);
      try {
        const existing = await dstdb.collection('Product').findOne({ 'd.daymatAdId': adId } as never, { projection: { _id: 1 } });
        if (existing) continue; // idempotent
        // مالک: صاحب بیزینس → سازنده؛ غایب/مستثنی → رد
        const biz = dmBusinesses.find((b) => String(b._id) === String(ad.businessId ?? ''));
        const bizOwner = biz ? jobs.find((j) => String(j.dmUser._id) === String(biz.ownerUserId))?.dmUser : undefined;
        const creator = jobs.find((j) => String(j.dmUser._id) === String(ad.createdByUserId ?? ''))?.dmUser;
        const owner = bizOwner ?? creator;
        if (!owner) {
          this.pushLog(job, logLine(`↷ آگهی «${(ad.title ?? '').slice(0, 40)}» رد شد — مالک در دسترس نیست`, 'warn'));
          continue;
        }
        const imach = imachByDmId.get(String(owner._id));
        if (!imach) continue;
        nextId += 1;
        const name = ((ad.productType ?? '').trim() || (ad.title ?? '').trim()).slice(0, 180);
        // نگاشت دسته — جدول دیمت روی درخت مقصد
        const leaf = this.mapDaymatCategory(ad, name, catByName);
        const parent = catById.get(leaf)?.parentId ?? 77;
        const city = imachCityByName.get((dmCityByCode.get(String(ad.cityCode ?? '')) ?? '').trim()) ?? 427;
        const unit = dmUnits.get(String(ad.unitId ?? '')) ?? ((ad.unitBaseTitle ?? '').trim() || 'عدد');
        const features: { key: string; value: string }[] = [];
        if (ad.singleUnitPrice && ad.singleUnitPrice > 0) features.push({ key: 'قیمت تک‌فروشی', value: `${ad.singleUnitPrice.toLocaleString('fa-IR')} تومان` });
        if (ad.consumerPrice && ad.consumerPrice > 0) features.push({ key: 'قیمت مصرف‌کننده', value: `${ad.consumerPrice.toLocaleString('fa-IR')} تومان` });
        if (ad.unitQty && ad.unitQty > 0) features.push({ key: 'تعداد در بسته', value: String(ad.unitQty) });
        const doc: Document = {
          _id: nextId,
          product_name: name || 'کالای دیمت',
          slug: `فروش-عمده-${name || 'کالا'}-${nextId}`.slice(0, 190),
          description: (ad.description ?? '').trim(),
          category_id: parent,
          sub_category_id: leaf,
          unit,
          province_id: 30,
          city_id: city,
          stock: ad.availableQuantity ?? 0,
          min_sale_amount: ad.minQuantity ?? 0,
          min_sale_price: ad.unitPrice ?? 0,
          // (۲۴-۱۲ خواستهٔ مالک) ۱۵ روز پیش‌فرض — نه ۱۰ سال؛ کهنه = برچسب «ممکن است به روز نباشد»
          price_validity_days: 15,
          price_updated_at: ad.updatedAt instanceof Date ? ad.updatedAt : new Date(),
          status: 'confirmed',
          is_ladder: false,
          is_elevated: false,
          has_video: false,
          is_old: false,
          view_count: 0,
          user_id: imach._id,
          ...(features.length ? { features } : {}),
          d: {
            source: 'daymat',
            daymatAdId: adId,
            daymatBusinessId: ad.businessId ? String(ad.businessId) : null,
            daymatUserId: ad.createdByUserId ? String(ad.createdByUserId) : null,
            title: (ad.title ?? '').slice(0, 200),
          },
          created_at: ad.createdAt instanceof Date ? ad.createdAt : new Date(),
          updated_at: ad.updatedAt instanceof Date ? ad.updatedAt : new Date(),
        };
        await dstdb.collection('Product').insertOne(doc as never);
        adsDone++;
        job.productsDone++;
        job.docsCopied++;
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        this.pushLog(job, logLine(`✖ آگهی «${(ad.title ?? '').slice(0, 40)}»: ${friendlyError(err).slice(0, 120)}`, 'error'));
      }
    }
    // Counter مقصد را به آخرین id ببریم (آگهی‌های بعدی سایت از همان ادامه می‌دهند)
    if (nextId > 0) {
      await dstdb
          .collection('Counter')
          .updateOne({ _id: 'product' as never }, { $set: { seq: nextId } }, { upsert: true })
          .catch(() => {});
    }
    this.pushLog(job, logLine(`آگهی‌های دیمت: ${adsDone} عدد بدون تصویر منتقل شد — کاربران بعداً خودشان عکس می‌گذارند`, 'success'));
  }

  /** دادهٔ d کاربر دیمت — عین daymat.service.ts */
  private dmUserData(u: { _id: unknown; phone: string; membershipTier?: string; isPhoneVerified?: boolean; bio?: string; email?: string; createdAt?: Date }, dmId: string, biz?: { _id: unknown; name: string; type?: string }): Document {
    return {
      source: 'daymat',
      daymatUserId: dmId,
      businessId: biz ? String(biz._id) : null,
      businessName: biz?.name ?? null,
      membershipTier: u.membershipTier ?? null,
      isPhoneVerified: u.isPhoneVerified === true,
      bio: u.bio ?? null,
      email: u.email ?? null,
      daymatCreatedAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : null,
      importedAt: new Date().toISOString(),
    };
  }

  /** یوزرنیم تصادفی آیمچ — الفبای uniqueUserName (بدون Prisma؛ یکتایی با used set) */
  private genUserName(): string {
    const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
    const bytes = randomBytes(8);
    return Array.from(bytes, (b: number) => alphabet[b % alphabet.length]).join('');
  }

  /** نگاشت دستهٔ دیمت → id برگ آیمچ — جدول عین daymat.service.ts (تسک ۳۵) */
  private mapDaymatCategory(ad: { categoryId?: string; productType?: string; title?: string }, name: string, catByName: Map<string, number>): number {
    const CATEGORY_MAP: Record<string, { leaf: string; keyword?: Record<string, string> }> = {
      cat_2012: { leaf: 'آبمیوه' },
      cat_2013: { leaf: 'شربت' },
      cat_2044: { leaf: 'نوشابه' },
      cat_2049: { leaf: 'نوشابه' },
      cat_2019: { leaf: 'نوشیدنی بدون گاز' },
      cat_1054: { leaf: 'قهوه' },
      cat_6011: { leaf: 'تن ماهی' },
      cat_6012: { leaf: 'کنسرو حبوبات و سبزیجات' },
      cat_6015: { leaf: 'کنسرو حبوبات و سبزیجات' },
      cat_8012: { leaf: 'شوریجات' },
      cat_6013: { leaf: 'رب' },
      cat_109: { leaf: 'رب' },
      cat_1500: { leaf: 'چای', keyword: { چای: 'چای', مربا: 'مربا', سویا: 'سویا', اسپری: 'مواد شوینده', حشره: 'مواد شوینده' } },
      cat_1011: { leaf: 'پاستا و لازانیا' },
      cat_1013: { leaf: 'پاستا و لازانیا' },
      cat_1019: { leaf: 'پاستا و لازانیا' },
      cat_1031: { leaf: 'روغن جامد' },
      cat_1032: { leaf: 'روغن جامد' },
      cat_1041: { leaf: 'برنج خارجی' },
      cat_3099: { leaf: 'اسنک و چیپس' },
      cat_3092: { leaf: 'پفک' },
      cat_3109: { leaf: 'بیسکویت و ویفر' },
      cat_1409: { leaf: 'بیسکویت و ویفر' },
      cat_3019: { leaf: 'پاستیل و ژله' },
      cat_3041: { leaf: 'شکلات' },
      cat_3051: { leaf: 'کیک و کلوچه' },
      cat_3062: { leaf: 'لواشک' },
      cat_11012: { leaf: 'غلات صبحانه' },
      cat_5021: { leaf: 'بهداشت دهان و دندان' },
      cat_5022: { leaf: 'محصولات مو' },
      cat_5029: { leaf: 'بهداشت شخصی' },
      cat_5025: { leaf: 'مواد شوینده' },
      cat_7012: { leaf: 'مواد شوینده' },
      cat_7014: { leaf: 'مواد شوینده' },
      cat_7022: { leaf: 'مواد شوینده' },
      cat_7029: { leaf: 'مواد شوینده' },
      cat_7033: { leaf: 'مواد شوینده' },
      cat_10013: { leaf: 'بازی سرگرمی' },
      '6a78d22172aee4631016918e': { leaf: 'بلوک' },
      '6a78d22172aee46310169186': { leaf: 'آجر' },
      '6a7ece2b4aa09a5768b7fb89': { leaf: 'زیورآلات' },
      '6a78d21572aee4631016899d': { leaf: 'خیارشور' },
      '6a78d21572aee46310168987': { leaf: 'تن ماهی' },
      '6a78d21572aee46310168981': { leaf: 'رب' },
    };
    const entry = CATEGORY_MAP[String(ad.categoryId ?? '')];
    let leafName = entry?.leaf ?? 'سایر';
    if (entry?.keyword) {
      for (const [kw, n] of Object.entries(entry.keyword)) {
        if (name.includes(kw)) {
          leafName = n;
          break;
        }
      }
    }
    return catByName.get(leafName) ?? catByName.get('سایر') ?? 40;
  }
}