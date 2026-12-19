import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { AppError } from '../../common/errors/app-error';
import { cleanPascalWatermark } from '../../importer/pascal-wm-clean';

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
  error?: string;
  log: TransferLogLine[];
}

const logLine = (msg: string, level: TransferLogLine['level'] = 'info'): TransferLogLine => ({
  t: Date.now(),
  msg,
  level,
});

function parsMongoUrl(): string {
  return process.env.PARS_MONGO_URL || 'mongodb://127.0.0.1:27017';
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
    const srcUrl = process.env.DATABASE_URL || '';
    const dstUrl = parsMongoUrl();
    const [src, dst] = await Promise.all([this.connect(srcUrl, 8000), this.connect(dstUrl, 5000)]);
    try {
      let srcUsers = 0;
      let transferred = 0;
      let failedUsers = 0;
      let imagesDone = 0;
      if (src.client) {
        srcUsers = await src.client.db().collection('User').countDocuments().catch(() => 0);
      }
      if (dst.client) {
        const db = dst.client.db(parsMongoDb());
        transferred = await db.collection(PROGRESS_COLL).countDocuments({ status: 'done' }).catch(() => 0);
        failedUsers = await db.collection(PROGRESS_COLL).countDocuments({ status: 'failed' }).catch(() => 0);
        const agg = await db
          .collection(PROGRESS_COLL)
          .aggregate([{ $group: { _id: null, images: { $sum: '$imagesDone' } } }])
          .toArray()
          .catch(() => []);
        imagesDone = Number(agg[0]?.images ?? 0);
      }
      return {
        server: {
          isVercel: !!process.env.VERCEL,
          platform: process.platform,
          node: process.version,
          profile: process.env.APP_PROFILE === 'local' ? 'local' : 'cloud',
          uploadPath: process.env.UPLOAD_PATH || './uploads',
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
          remaining: Math.max(0, srcUsers - transferred - failedUsers),
          imagesDone,
        },
        currentJobId: this.current?.status === 'running' ? this.current.id : null,
      };
    } finally {
      await src.client?.close().catch(() => {});
      await dst.client?.close().catch(() => {});
    }
  }

  // ─── POST /admin/atlas-transfer/start ────────────────────────────────────

  async start(dto: { limit?: number; offset?: number; images?: boolean }) {
    if (this.current?.status === 'running') {
      throw AppError.conflict('یک جاب انتقال در حال اجراست — منتظر بمانید یا متوقفش کنید.', 'ATLAS_BUSY');
    }
    const srcUrl = process.env.DATABASE_URL || '';
    const dstUrl = parsMongoUrl();
    if (!srcUrl) throw AppError.badRequest('DATABASE_URL تنظیم نشده است.', 'ATLAS_NO_SOURCE');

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
    const src = new MongoClient(srcUrl, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 20 });
    const dst = new MongoClient(dstUrl, { serverSelectionTimeoutMS: 8_000, maxPoolSize: 20 });
    try {
      await src.connect();
      await dst.connect();
      const sdb = src.db();
      const ddb = dst.db(parsMongoDb());

      await this.syncGlobals(job, sdb, ddb);

      let cursor = job.offset;
      let processed = 0;
      let consecutiveFails = 0;

      while (processed < job.limit) {
        if (this.stopRequested) throw new Error('JOB_STOPPED');
        await this.waitWhilePaused();

        const batch = await sdb
          .collection('User')
          .find({})
          .sort({ _id: 1 })
          .skip(cursor)
          .limit(Math.min(50, job.limit - processed))
          .toArray();
        if (!batch.length) {
          job.log.push(logLine('به انتهای لیست کاربران اطلس رسیدیم ✓', 'success'));
          break;
        }

        for (const user of batch) {
          if (this.stopRequested) break;
          await this.waitWhilePaused();
          const uid = user._id;
          const userName = String(user.user_name ?? '');
          const bUserName = (user.b_user_name as string) ?? null;
          const progColl = ddb.collection(PROGRESS_COLL);

          // قبلاً کامل انجام شده — رد
          const existing = await progColl.findOne({ _id: uid as never });
          if (existing?.status === 'done') {
            job.usersSkipped++;
            continue;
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
          try {
            const docs = await this.transferUserDocs(sdb, ddb, user);
            let img = { done: 0, failed: 0, skipped: 0 };
            if (images) {
              img = await this.transferUserImages(sdb, user);
            }
            await progColl.updateOne(
              { _id: uid as never },
              { $set: { ...base, status: 'done', docs, ...img, finishedAt: new Date().toISOString() } },
              { upsert: true },
            );
            job.usersDone++;
            job.docsCopied += docs;
            job.imagesDone += img.done;
            job.imagesFailed += img.failed;
            job.imagesSkipped += img.skipped;
            consecutiveFails = 0;
            job.log.push(
              logLine(
                `✔ ${userName}${bUserName ? ` (@${bUserName})` : ''} — ${docs} سند` +
                  (images ? `، ${img.done} تصویر${img.failed ? ` (${img.failed} خطا)` : ''}` : ''),
                'success',
              ),
            );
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
            consecutiveFails++;
            job.log.push(logLine(`✖ ${userName}: ${reason} — ذخیره شد، ادامه با کاربر بعدی`, 'error'));
            if (consecutiveFails >= 10) {
              throw new Error(
                `${consecutiveFails} شکست پیاپی — احتمالاً مشکل سیستمی؛ جاب متوقف شد. خطاها ذخیره‌اند؛ پس از رفع مشکل دوباره start کنید.`,
              );
            }
          }
          processed++;
          cursor++;
          job.offset = cursor;
        }
        if (this.stopRequested) throw new Error('JOB_STOPPED');
      }

      job.status = 'done';
      job.log.push(logLine('جاب انتقال به پایان رسید ✓', 'success'));
    } catch (err) {
      if ((err as Error).message === 'JOB_STOPPED') {
        job.status = 'stopped';
        job.log.push(logLine(`جاب متوقف شد — ادامه از ردیف ${job.offset}`, 'warn'));
      } else {
        throw err;
      }
    } finally {
      job.finishedAt = new Date().toISOString();
      await src.close().catch(() => {});
      await dst.close().catch(() => {});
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

    // خود User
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

    // File — owner_id=کاربر (آواتار/گالری) + related_id در {uid-رشته، idهای عددی آگهی‌ها}
    const relatedIds = [String(uid), ...productNumericIds.map(String)];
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
   * تصاویر کاربر — دانلود از سرچشمهٔ باسکول + حذف واترمارک پاسکال + ذخیره روی
   * دیسک سرور با همان storage_key (عین پایپ‌لاین بازسازی). فایل موجود = رد.
   */
  private async transferUserImages(sdb: Db, user: Document) {
    const uid = user._id;
    const uploadRoot = process.env.UPLOAD_PATH || './uploads';

    const productIds = await sdb
      .collection('Product')
      .find({ user_id: uid }, { projection: { _id: 1 } })
      .map((p) => String(p._id))
      .toArray();
    const files = await sdb
      .collection('File')
      .find({
        $or: [{ owner_id: uid }, { related_id: { $in: [String(uid), ...productIds] } }],
      })
      .toArray();

    let done = 0;
    let failed = 0;
    let skipped = 0;

    for (const f of files) {
      const key = f.storage_key as string | null;
      const originalUrl = (f.metadata as { originalUrl?: string } | null)?.originalUrl;
      if (!key || !originalUrl) {
        skipped++;
        continue;
      }
      const abs = join(process.cwd(), uploadRoot, key);
      if (existsSync(abs)) {
        skipped++;
        continue;
      }
      try {
        const buf = await this.fetchImage(originalUrl);
        if (!buf) {
          failed++;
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
        await mkdir(dirname(abs), { recursive: true });
        await writeFile(abs, out);
        done++;
      } catch {
        failed++;
      }
    }
    return { done, failed, skipped };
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
