import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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
  imagesDone: number;
  imagesFailed: number;
  imagesSkipped: number;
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
export class AtlasTransferService {
  private readonly logger = new Logger(AtlasTransferService.name);
  private current: AtlasTransferJob | null = null;
  private stopRequested = false;
  private pauseRequested = false;
  private paused = false;

  // ─── POST /admin/atlas-transfer/getInfo ───────────────────────────────────

  async getInfo() {
    // مبدأ = اطلس: در پروفایل cloud همان DATABASE_URL؛ در پروفایل local
    // (که سایت از مونگوی پارس‌پک می‌خواند) آدرس اطلس در ATLAS_SOURCE_URL
    // حفظ شده است (env.ts موقع سوییچ منتقلش می‌کند).
    const srcUrl = atlasSourceUrl();
    const dstUrl = parsMongoUrl();
    const [src, dst] = await Promise.all([this.connect(srcUrl, 8000), this.connect(dstUrl, 5000)]);
    try {
      let srcUsers = 0;
      let transferred = 0;
      let failedUsers = 0;
      let partialUsers = 0;
      let imagesDone = 0;
      let imagesFailed = 0;
      let failedList: { userId: string; userName: string; error: string }[] = [];
      if (src.client) {
        srcUsers = await src.client.db().collection('User').countDocuments().catch(() => 0);
      }
      if (dst.client) {
        const db = dst.client.db(parsMongoDb());
        transferred = await db.collection(PROGRESS_COLL).countDocuments({ status: 'done' }).catch(() => 0);
        failedUsers = await db.collection(PROGRESS_COLL).countDocuments({ status: 'failed' }).catch(() => 0);
        // اسناد آمده ولی تصویری ناکام مانده — با جاب بعدی دوباره تلاش می‌شود
        partialUsers = await db.collection(PROGRESS_COLL).countDocuments({ status: 'partialImages' }).catch(() => 0);
        const agg = await db
            .collection(PROGRESS_COLL)
            .aggregate([{ $group: { _id: null, images: { $sum: '$imagesDone' }, imgFailed: { $sum: '$imagesFailed' } } }])
            .toArray()
            .catch(() => []);
        imagesDone = Number(agg[0]?.images ?? 0);
        imagesFailed = Number(agg[0]?.imgFailed ?? 0);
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
          imagesDone,
          imagesFailed,
        },
        failedList,
        currentJobId: this.current?.status === 'running' ? this.current.id : null,
      };
    } finally {
      await src.client?.close().catch(() => {});
      await dst.client?.close().catch(() => {});
    }
  }

  // ─── bookmark: آخرین _id دیده‌شده — resume دقیق مستقل از شمارش status ──

  /** سند bookmark مقصد را می‌خواند — _id آخرین کاربرِ دیده‌شدهٔ آخرین جاب */
  private async readBookmark(ddb: Db): Promise<ObjectId | null> {
    try {
      const row = await ddb
          .collection(PROGRESS_COLL)
          .findOne({ _id: '__bookmark__' as never });
      if (!row) return null;
      const id = (row as { lastSeenId?: unknown }).lastSeenId;
      if (typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id)) return new ObjectId(id);
      return null;
    } catch {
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
      limit: Math.max(1, Math.min(Number(dto.limit) || 10, 100000)),
      offset: Math.max(0, Number(dto.offset) || 0),
      usersDone: 0,
      usersFailed: 0,
      usersSkipped: 0,
      docsCopied: 0,
      imagesDone: 0,
      imagesFailed: 0,
      imagesSkipped: 0,
      waitingForNet: false,
      netWaitSince: null,
      log: [logLine('جاب انتقال اطلس شروع شد')],
    };
    this.current = job;
    this.stopRequested = false;
    this.pauseRequested = false;
    this.paused = false;

    void this.run(job, srcUrl, dstUrl, dto.images !== false).catch((err: unknown) => {
      job.status = 'failed';
      job.error = friendlyError(err);
      job.finishedAt = new Date().toISOString();
      job.log.push(logLine(`خطای کشنده: ${job.error}`, 'error'));
      this.logger.error(`atlas-transfer: ${job.error}`);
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
      return { stopped: true, status: this.current.status };
    }
    return { stopped: false, status: 'unknown' };
  }

  pause(jobId: string) {
    if (this.current?.id === jobId) {
      this.pauseRequested = true;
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
   * بایست تا شبکه برگردد (net-watch ایمپورتر) — با به‌روزرسانی زندهٔ جاب تا
   * پنل «در انتظار شبکه» را نشان دهد. قطعی اینترنت = توقف موقتِ جاب، نه شکست:
   * به محض وصل شدن، از همان کاربر ادامه می‌یابد.
   */
  private async waitOnline(job: AtlasTransferJob): Promise<void> {
    const probe = async (): Promise<boolean> => {
      try {
        await fetch('https://www.buskool.com/', {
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
    job.waitingForNet = true;
    job.netWaitSince = new Date().toISOString();
    job.log.push(logLine('⚠ اینترنت قطع شد — جاب موقتاً در انتظار است؛ با وصل شدن خودکار ادامه می‌یابد', 'warn'));
    for (;;) {
      if (this.stopRequested) throw new Error('JOB_STOPPED');
      await new Promise((r) => setTimeout(r, 5_000));
      if (await probe()) break;
    }
    job.waitingForNet = false;
    job.netWaitSince = null;
    job.log.push(logLine('✓ شبکه برگشت — ادامهٔ انتقال از همان‌جا', 'success'));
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

  private async run(job: AtlasTransferJob, srcUrl: string, dstUrl: string, images: boolean) {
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
          await this.waitOnline(job);
        }
      }
    };
    const src = await connectWithRetry(srcUrl, 10_000);
    const dst = await connectWithRetry(dstUrl, 8_000);
    try {
      const sdb = src.db();
      const ddb = dst.db(parsMongoDb());

      try {
        await this.syncGlobals(job, sdb, ddb);
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED' || !this.isNetWait(err)) throw err;
        await this.waitOnline(job);
        await this.syncGlobals(job, sdb, ddb);
      }

      // Bookmark واقعی: آخرین _id کاربرِ دیده‌شدهٔ جاب قبلی (ذخیره در مقصد).
      // شمارش done/failed به‌عنوان offset درست نبود: ترتیب skip در لیست با
      // ترتیب _id یکی نیست و ردیف جابه‌جا می‌شد — اینجا همیشه با فیلتر
      // _id > bookmark جلو می‌رویم؛ skipها هم دیده‌شده حساب می‌شوند.
      // همیشه خوانده می‌شود (نه فقط وقتی offset>0 — بگ ۲۰-۱۲): وگرنه هر
      // جاب جدید از ابتدای لیست شروع می‌کرد و چون skipها هم به limit
      // کسر می‌شدند، جاب دوم فقط همان کاربران اول را رد می‌کرد و هیچ
      // کاربر جدیدی منتقل نمی‌شد («هیچ کاربری ایمپورت نمی‌شود»).
      let lastSeenId: ObjectId | null = await this.readBookmark(ddb);
      if (job.offset > 0) {
        job.log.push(logLine(`offset=${job.offset} داده شده — bookmark نادیده گرفته شد`, 'warn'));
      } else if (!lastSeenId) {
        job.log.push(logLine('bookmark یافت نشد — از ابتدای لیست شروع می‌کنیم', 'info'));
      }
      let processed = 0; // فقط کاربران واقعاً تلاش‌شده — skip به limit نمی‌خورد
      let consecutiveFails = 0;
      const progColl = ddb.collection(PROGRESS_COLL);

      // Sweep ابتدای جاب: کاربران partialImages/failedِ «جاافتاده از
      // bookmark» (مثلاً وقتی جاب قبلی بعد از شکست تصویر bookmark را جلو
      // برده) — بدون این، جاب جدید فقط _id > bookmark می‌بیند و کاربرِ
      // ناقصِ پشتِ bookmark هرگز retry نمی‌شد (بگ آگهی‌های بی‌تصویر ۲۰-۱۲).
      const sweep = await progColl
          .find({ status: { $in: ['partialImages', 'failed'] } }, { projection: { _id: 1, userName: 1 } })
          .limit(1000)
          .toArray()
          .catch(() => []);
      if (sweep.length) {
        job.log.push(logLine(`جویای کاربران ناقص/شکست‌خورده: ${sweep.length} نفر — تلاش مجدد قبل از ادامه`, 'info'));
        const retryUsers = await sdb
            .collection('User')
            .find({ _id: { $in: sweep.map((r) => r._id as never) } })
            .toArray();
        for (const user of retryUsers) {
          if (processed >= job.limit || this.stopRequested) break;
          await this.waitWhilePaused();
          // همان مسیر عادیِ یک کاربر — docsCopy سریع (upsert)، فقط تصاویرِ
          // ناکام (روی دیسک نیستند) دوباره دانلود می‌شوند؛ bookmark جلو
          // نمی‌رود چون کاربر پشت bookmark است.
          await this.transferOneUser(job, user, sdb, ddb, progColl, images, ddb);
          processed++;
        }
        job.log.push(logLine('جویای ناقص‌ها تمام شد — ادامهٔ مسیر عادی', 'info'));
      }

      while (processed < job.limit) {
        if (this.stopRequested) throw new Error('JOB_STOPPED');
        await this.waitWhilePaused();

        // بچ بعد از bookmark — بزرگ‌تر از «باقی‌ماندهٔ limit + بافر skip»:
        // skipها به limit کسر نمی‌شوند، پس بافر ۲۰۰تایی سرگردانی ۵۰تایی
        // قدیمی را نمی‌سازد؛ سرِ بچ هر بار از bookmark واقعیِ همان لحظه
        // (آخرین کاربرِ دیدنشده) خوانده می‌شود.
        const batch = await sdb
            .collection('User')
            .find(lastSeenId ? { _id: { $gt: lastSeenId } } : {})
            .sort({ _id: 1 })
            .limit(Math.min(50, job.limit - processed + 200))
            .toArray();
        if (!batch.length) {
          job.log.push(logLine('به انتهای لیست کاربران اطلس رسیدیم ✓', 'success'));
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
          lastSeenId = uid;
          await this.saveBookmark(ddb, lastSeenId).catch(() => {});

          await this.transferOneUser(job, user, sdb, ddb, progColl, images, ddb);
          processed++;
        }
        if (this.stopRequested) throw new Error('JOB_STOPPED');
      }

      job.status = 'done';
      job.log.push(logLine('جاب انتقال به پایان رسید ✓', 'success'));
    } catch (err) {
      if ((err as Error).message === 'JOB_STOPPED') {
        job.status = 'stopped';
        job.log.push(logLine('جاب متوقف شد — ادامه با «شروع» بعدی از همان کاربر', 'warn'));
      } else {
        throw err;
      }
    } finally {
      job.finishedAt = new Date().toISOString();
      await src.close().catch(() => {});
      await dst.close().catch(() => {});
    }
  }

  /** شمارندهٔ شکست پیاپی بین کاربران — برای توقف خودکار جاب */
  private consecutiveFailsVal = 0;

  /**
   * انتقال کامل یک کاربر — مسیر مشترکِ حلقهٔ عادی و sweep ناقص‌ها:
   * skip نسخه‌های done، تلاش با تحمل قطعی شبکه، ثبت done/partialImages/
   * failed در کالکشن پیشرفت و لاگ زندهٔ هر مرحله.
   */
  private async transferOneUser(
      job: AtlasTransferJob,
      user: Document,
      sdb: Db,
      ddb: Db,
      progColl: ReturnType<Db['collection']>,
      images: boolean,
      ddbForBookmark: Db,
  ): Promise<void> {
    const uid = user._id;
    const userName = String(user.user_name ?? '');
    const bUserName = (user.b_user_name as string) ?? null;

    // قبلاً کامل انجام شده — رد؛ به limit کسر نمی‌شود (بگ ۲۰-۱۲:
    // جاب limit=10 با ۱۰ کاربر done فقط skip می‌کرد و می‌بُوخت).
    // partialImages = اسناد آمده ولی تصویری ناکام مانده — تلاش مجدد.
    const existing = await progColl.findOne({ _id: uid as never });
    if (existing?.status === 'done') {
      job.usersSkipped++;
      return;
    }
    if (existing?.status === 'partialImages') {
      job.log.push(logLine(`↻ ${userName}: تصاویر ناکام دارد — تلاش مجدد دانلود`, 'info'));
    } else {
      job.log.push(
          logLine(`⏳ در حال ایمپورت کاربر «${userName}»${bUserName ? ` (@${bUserName})` : ''}…`, 'info'),
      );
    }

    const base = {
      userName,
      bUserName,
      docs: 0,
      imagesDone: 0,
      imagesFailed: 0,
      imagesSkipped: 0,
      startedAt: new Date().toISOString(),
    };
    if (existing?.status === 'failed') {
      job.log.push(logLine(`↻ ${userName} قبلاً شکست خورده بود — تلاش مجدد`, 'info'));
    }

    const attemptUser = async (): Promise<void> => {
      for (;;) {
        try {
          const docs = await this.transferUserDocs(sdb, ddb, user);
          let img = { done: 0, failed: 0, skipped: 0 };
          if (images) {
            img = await this.transferUserImages(sdb, user, ddb, job);
          }
          // اسناد کامل منتقل شد؛ اگر تصویری ناکام ماند، کاربر «ناقص»
          // علامت می‌خورد (partialImages) نه done — جاب بعدی از نو
          // تلاش می‌کند: اسناد upsert سریع رد می‌شوند و فقط تصاویر
          // ناکام (روی دیسک نیستند) دوباره دانلود می‌شوند.
          const complete = img.failed === 0;
          await progColl.updateOne(
              { _id: uid as never },
              {
                $set: {
                  ...base,
                  status: complete ? 'done' : 'partialImages',
                  docs,
                  ...img,
                  finishedAt: new Date().toISOString(),
                },
              },
              { upsert: true },
          );
          job.usersDone++;
          job.docsCopied += docs;
          job.imagesDone += img.done;
          job.imagesFailed += img.failed;
          job.imagesSkipped += img.skipped;
          this.consecutiveFailsVal = 0;
          job.log.push(
              logLine(
                  `${complete ? '✔' : '⚠'} ${userName}${bUserName ? ` (@${bUserName})` : ''} — ${docs} سند` +
                  (images
                      ? `، ${img.done} تصویر${img.failed ? ` (${img.failed} ناکام — جاب بعدی دوباره تلاش می‌کند)` : ''}`
                      : ''),
                  complete ? 'success' : 'warn',
              ),
          );
          return;
        } catch (err) {
          if ((err as Error).message === 'JOB_STOPPED') throw err;
          if (this.isNetWait(err)) {
            await this.waitOnline(job);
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
      job.log.push(logLine(`✖ ${userName}: ${reason} — ذخیره شد، ادامه با کاربر بعدی`, 'error'));
      if (this.consecutiveFailsVal >= 10) {
        throw new Error(
            `${this.consecutiveFailsVal} شکست پیاپی — احتمالاً مشکل سیستمی؛ جاب متوقف شد. خطاها ذخیره‌اند؛ پس از رفع مشکل دوباره start کنید.`,
        );
      }
    }
  }

  /** مجموعه‌های سراسری — کپی کامل در ابتدای هر جاب (idempotent با upsert) */
  private async syncGlobals(job: AtlasTransferJob, sdb: Db, ddb: Db) {
    job.log.push(logLine('هم‌گام‌سازی مجموعه‌های سراسری (دسته‌ها، استان‌ها، شمارنده‌ها…)'));
    let total = 0;
    for (const name of GLOBAL_COLLECTIONS) {
      try {
        let docs: Document[] = [];
        try {
          docs = await sdb.collection(name).find({}).toArray();
        } catch {
          continue; // کالکشن در مبدأ نیست
        }
        if (!docs.length) continue;
        const ops = docs.map((doc) => ({
          replaceOne: { filter: { _id: doc._id as never }, replacement: doc as never, upsert: true },
        }));
        await ddb.collection(name).bulkWrite(ops as never, { ordered: false });
        total += docs.length;

        const indexes = await sdb.collection(name).indexes().catch(() => []);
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
        job.log.push(logLine(`⚠ ${name}: ${friendlyError(e)}`, 'warn'));
      }
    }
    job.log.push(logLine(`سراسری‌ها: ${total} سند هم‌گام شد`, 'success'));
  }

  /** انتقال همهٔ اسناد وابستهٔ یک کاربر — عین مبدأ با همان _id */
  private async transferUserDocs(sdb: Db, ddb: Db, user: Document): Promise<number> {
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

    return count;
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
   * ذخیره در «فولدر uploads واقعی پروژه» (resolve از ریشهٔ ریپو، نه dist) با
   * همان storage_key/thumb_storage_key. فایل موجود = رد. URLهای سند File هم
   * همان‌جا به مسیر عمومی <BASE>/uploads/<key> بازنویسی می‌شوند (فایل فقط
   * وقتی «روی دیسک هست» بازنویسی می‌شود). قطعی اینترنت وسط دانلود: با
   * net-watch صبر و تلاش مجددِ همان فایل.
   */
  private async transferUserImages(sdb: Db, user: Document, ddb?: Db, job?: AtlasTransferJob) {
    const uid = user._id;
    // ریشهٔ آپلود همیشه از ریشهٔ ریپو حل می‌شود ( UPLOAD_PATH می‌تواند
    // مطلق یا نسبی باشد) — نه از cwd پروسه که روی سرور dist است و تصاویر
    // وسط build پاک می‌شوند (خواستهٔ مالک ۲۰-۱۲: «به هیچ عنوان نه در dist»).
    const uploadRoot = resolveUploadRoot();
    const userName = String(user.user_name ?? '');

    const productIds = await sdb
        .collection('Product')
        .find({ user_id: uid }, { projection: { _id: 1 } })
        .map((p) => String(p._id))
        .toArray();
    if (job && productIds.length) {
      job.log.push(
          logLine(`در حال ایمپورت آگهی‌های «${userName}» — ${productIds.length} آگهی`, 'info'),
      );
    }
    // مدارک احراز: File.related_id = ObjectId رشتهٔ VerificationOrder
    const vOrderIds = await sdb
        .collection('VerificationOrder')
        .find({ user_id: uid }, { projection: { _id: 1 } })
        .map((v) => String(v._id))
        .toArray()
        .catch(() => [] as string[]);
    const files = await sdb
        .collection('File')
        .find({
          $or: [{ owner_id: uid }, { related_id: { $in: [String(uid), ...productIds, ...vOrderIds] } }],
        })
        .toArray();
    if (job && files.length) {
      job.log.push(
          logLine(`در حال دانلود ${files.length} تصویر ${userName}…`, 'info'),
      );
    }

    let done = 0;
    let failed = 0;
    let skipped = 0;

    for (const f of files) {
      if (this.stopRequested) throw new Error('JOB_STOPPED');
      await this.waitWhilePaused();
      const key = f.storage_key as string | null;
      const thumbKey = (f.thumb_storage_key as string | null) ?? null;
      const originalUrl = (f.metadata as { originalUrl?: string } | null)?.originalUrl;
      if (!key || !originalUrl) {
        skipped++;
        continue;
      }
      // لاگ زندهٔ هر تصویر — آگهی #<id> (related_id عددی آگهی است)
      const relId = String(f.related_id ?? '');
      if (job && f.related_model === 'Product') {
        job.log.push(logLine(`⬇ دانلود تصویر آگهی #${relId} — ${key.split('/').pop()}`, 'info'));
      }
      const abs = join(uploadRoot, key);
      const thumbAbs = thumbKey ? join(uploadRoot, thumbKey) : null;
      if (existsSync(abs) && (!thumbAbs || existsSync(thumbAbs))) {
        skipped++;
        // موجود است ولی URL قدیمی (آروان مرده) — بازنویسی به مسیر لوکال
        await this.rewriteFileUrls(ddb, f, key, thumbKey, thumbAbs).catch(() => {});
        continue;
      }
      try {
        // دانلود با تحمل قطعی شبکه — همان فایل پس از وصل شدن دوباره
        const buf = await this.fetchImageNet(originalUrl);
        if (!buf) {
          failed++;
          if (job && f.related_model === 'Product') {
            job.log.push(logLine(`✗ تصویر آگهی #${relId} از سرچشمه نیامد (${originalUrl})`, 'warn'));
          }
          continue;
        }
        // حذف واترمارک باسکول — فقط تصاویر آگهیِ سرچشمهٔ باسکول
        const isProduct = f.related_model === 'Product';
        const importedFrom = (f.metadata as { importedFrom?: string } | null)?.importedFrom;
        const isBuskool = importedFrom === 'buskool' || /buskool/i.test(originalUrl);
        let out = buf;
        if (isProduct && isBuskool) {
          const wm = await cleanPascalWatermark(buf);
          if (wm.status === 'removed') out = wm.buf;
        }
        // ریسایز عین پایپ‌لاین بازسازی: اصلی + تامبنیل — اگر تامبنیل کلیدش
        // موجود است وگرنه از همان اصلی کوچک می‌شود (جدول‌های قدیمی)
        // واترمارک ایمچ (خواستهٔ مالک ۲۰-۱۲): عکس باسکول بعد از پاک‌شدن
        // واترمارک پاسکال، نشانِ خودمان را می‌گیرد — عین آپلود عادی
        // (WATERMARK_ENABLED؛ فقط تصاویر Product، آواتار/مدارک نه).
        const wmOn = String(process.env.WATERMARK_ENABLED ?? '').toLowerCase() === 'true';
        const applyWm = wmOn && f.related_model === 'Product';
        const built = await this.buildImageVariants(out, thumbAbs !== null, applyWm);
        await mkdir(dirname(abs), { recursive: true });
        await this.atomicWrite(abs, built.main);
        if (thumbAbs && built.thumb) {
          await mkdir(dirname(thumbAbs), { recursive: true });
          await this.atomicWrite(thumbAbs, built.thumb);
        }
        // بایت‌ها نشستند — URL سند File به مسیر عمومی سرور بازنویسی می‌شود
        // (همان کاری که switch-restored-to-local.mjs می‌کرد؛ اینجا درجا)
        await this.rewriteFileUrls(ddb, f, key, thumbKey, thumbAbs).catch(() => {});
        done++;
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        failed++;
      }
    }
    return { done, failed, skipped };
  }

  /**
   * ریسایز اصلی/تامبنیل — عین encodeMain/encodeThumb اسکریپت بازسازی.
   * watermark=true: نشانِ ایمچ عین آپلود عادی روی خروجی نهایی می‌نشیند
   * (حذف پاسکول → ریسایز → واترمارک ایمچ). applyImachWatermark خودش
   * تصاویر کوچک را رد می‌کند و best-effort است — هرگز خطا نمی‌دهد.
   */
  private async buildImageVariants(
      buf: Buffer,
      withThumb: boolean,
      watermark = false,
  ): Promise<{ main: Buffer; thumb: Buffer | null }> {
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
      if (!watermark) return { main, thumb };
      const mainOut = await applyImachWatermark(main);
      const thumbOut = thumb ? await applyImachWatermark(thumb) : null;
      return { main: mainOut, thumb: thumbOut };
    } catch {
      // sharp روی این تصویر خطا داد (فرمت عجیب؟) — عین خودش بنشیند
      return { main: buf, thumb: null };
    }
  }

  /** نوشتن اتمیک — فایل نیمه‌کاره هرگز «موجود» دیده نمی‌شود (resume سالم) */
  private async atomicWrite(abs: string, data: Buffer): Promise<void> {
    const part = `${abs}.part`;
    await writeFile(part, data);
    await rename(part, abs);
  }

  /**
   * دانلود تصویر با هدر مرورگر — با net-watch: قطعی اینترنت یعنی صبر تا
   * وصل شدن و ادامهٔ همان دانلود؛ خطای محتوایی (۴۰۴/HTML/بزرگ‌تر از سقف) بعد
   * از تلاش سبک، شکست همان فایل است و جاب ادامه می‌یابد.
   */
  private async fetchImageNet(url: string): Promise<Buffer | null> {
    for (;;) {
      try {
        return await this.fetchImage(url);
      } catch (err) {
        if ((err as Error).message === 'JOB_STOPPED') throw err;
        if (!this.isNetWait(err)) throw err;
        await this.waitOnline(this.current as AtlasTransferJob);
      }
    }
  }

  /** دانلود تصویر با هدر مرورگر — تکرار سبک روی خطای شبکه */
  private async fetchImage(url: string): Promise<Buffer | null> {
    let contentFails = 0;
    for (;;) {
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(20_000),
          headers: BROWSER_HEADERS,
          redirect: 'follow',
        });
        if (!res.ok) {
          if (res.status === 429 || res.status === 403) {
            await new Promise((r) => setTimeout(r, 3_000));
            if (++contentFails >= 3) return null;
            continue;
          }
          return null;
        }
        const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        if (!mime.startsWith('image/')) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length === 0 || buf.length > 8 * 1024 * 1024) return null;
        return buf;
      } catch {
        if (++contentFails >= 3) return null;
        await new Promise((r) => setTimeout(r, 2_000));
      }
    }
  }

  private async waitWhilePaused(): Promise<void> {
    while (this.paused) await new Promise((r) => setTimeout(r, 500));
  }
}