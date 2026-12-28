import { Injectable, Logger } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { BSON, MongoClient } from 'mongodb';
import { AppError } from '../../common/errors/app-error';
import { TarGzWriter } from './tar-writer';

/**
 * ─── همگام‌سازی افزایشی دیتابیس به سیستم مالک (خواستهٔ مالک ۲۸-۱۲ عصر) ────────
 *
 * مشکل «انتقال کامل» (تسک ۳۳): هر بار کل دیتابیس کپی می‌شود و «لوکال» آن هم
 * مونگوی همان ماشینی است که بک‌اند رویش اجرا می‌شود (روی سرور یعنی خود VPS،
 * نه سیستم مالک). مالک می‌خواهد با «یه دکمه» فقط تغییرات (ثبت‌نام‌های جدید،
 * آگهی‌ها و…) به مونگوی لوکالِ سیستم خودش برسد و آنجا دقیقاً معادل آنلاین
 * شود — بدون دانلود روزانهٔ ده‌ها گیگ.
 *
 * معماری (سه‌لایه):
 *  ۱) سرور باندلِ افزایشی می‌سازد: برای هر کالکشن
 *     • ids/<C>.txt  — فهرست کامل «_id|updatedAt|createdAt» (کل ابعاد کوچک؛
 *       مبنای حذفِ اسنادِ مرده در لوکال + مقایسهٔ دقیق برای خودترمیمی)
 *     • docs/<C>.jsonl — فقط اسنادِ تغییر یافته از «since» (EJSON — انواع
 *       BSON دقیق دورهم می‌پیچند). کالکشن بدون updatedAt که کوچک است هر
 *       بار کامل می‌آید تا به‌روزرسانی بی‌مهرِ زمانی هم گم نشود؛ بار اول
 *       (since=null) همه‌چیز کامل است.
 *     • indexes/<C>.json — ایندکس‌ها برای بازسازی محلی
 *  ۲) دانلود از پنل ادمین (blob) یا اسکریپت backup-pull (توکن بک‌آپ).
 *  ۳) اسکریپت backup-restore روی سیستم مالک: upsert دلتا ← حذفِ idهای مرده ←
 *     دانلود تصاویر جدید/تغییریافته از URLهای عمومی (فایل‌ها در باندل نیستند
 *     تا حجمش با تصاویر باد نکند) ← گزارش راستی‌آزمایی شمار اسناد. حالت
 *     «--api» اختلاف‌های مهرِ زمانی را با fetchDocs خودش التیام می‌دهد ⇒
 *     لوکال دقیقاً معادل آنلاین.
 *
 * تصاویر: منبع حقیقت جدول File است (storageKey + url + size)؛ جدولش خودش
 * با همان دلتا سینک می‌شود و اسکریپت بایت‌ها را از CDN می‌گیرد — سرور در
 * ساخت باندل هیچ فایلی نمی‌خواند (سریع).
 *
 * وضعیت: چک‌پوینت سرور (checkpoint.json در پوشهٔ بک‌آپ) فقط برای دکمهٔ پنل
 * است (باندل بعدی از همان لحظه). اسکریپت pull وضعیت خودش را لوکال نگه
 * می‌دارد و since خودش را می‌فرستد — دو مسیر مستقل، هر دو بی‌ضرر (upsert
 * ایدمپوتنت است و مقایسهٔ ids خودش را التیام می‌کند).
 */

const SYSTEM_COLLECTION_RE = /^system\./;
const SAFE_COLLECTION = /^[A-Za-z0-9_.-]{1,120}$/;
/** کالکشن بی‌updatedAt که کوچک‌تر از این است هر بار کامل منتقل می‌شود */
const SMALL_COLLECTION_FULL_LIMIT = 5000;
/** سقف باندل‌های نگه‌داشته روی سرور (۲۹-۱۲ — خواستهٔ مالک: با هر بک‌آپ
 *  جدید، قبلی‌ها پاک شوند تا دیسک سرور پر نشود؛ ۲ = جدید‌ترین + یکی قبل
 *  برای اطمینان. با BACKUP_KEEP_BUNDLES در .env قابل تغییر.) */
const KEEP_BUNDLES = Math.max(1, Number(process.env.BACKUP_KEEP_BUNDLES) || 2);
/** سقف اسناد هر فراخوانی fetchDocs */
const FETCH_DOCS_LIMIT = 1000;

/** مسیر پوشهٔ بک‌آپ — از فایل کامپایل‌شده (dist/admin/admin-backup → سه بالاتر
 *  = ریشهٔ ریپو) مثل الگوی uploadsRoot؛ BACKUP_DIR مطلق هم قبول است. */
function backupDir(): string {
  return resolve(__dirname, '..', '..', '..', process.env.BACKUP_DIR || 'backups');
}

function friendlyError(err: unknown): string {
  const e = err as { message?: string };
  return String(e?.message ?? err ?? '').slice(0, 300) || 'خطای ناشناخته';
}

// ─── شکل‌های عمومی (UI پنل + اسکریپت pull) ───────────────────────────────────

export interface SyncCollectionInfo {
  name: string;
  type: 'collection' | 'view';
  count: number | null;
  hasUpdatedAt: boolean | null;
}

export interface SyncInfoDto {
  server: { platform: string; node: string; backupDir: string };
  source: { database: string; ok: boolean; error: string | null; dataBytes: number; objects: number };
  collections: SyncCollectionInfo[];
  files: { count: number; totalBytes: number; error: string | null };
  checkpoint: { at: string; bundleId: string; docs: number } | null;
  runningJobId: string | null;
}

export interface PrepareJobDto {
  id: string;
  status: 'running' | 'done' | 'error';
  phase: 'connecting' | 'scanning' | 'collecting' | 'packaging' | 'done';
  since: string | null;
  snapshotAt: string | null;
  startedAt: string;
  finishedAt: string | null;
  collectionsTotal: number;
  collectionsDone: number;
  currentCollection: string | null;
  docsFound: number;
  bundleId: string | null;
  bundleBytes: number | null;
  error: string | null;
}

export interface BundleRowDto {
  id: string;
  file: string;
  bytes: number;
  since: string | null;
  snapshotAt: string;
  docs: number;
  createdAt: string;
}

interface PrepareJob extends PrepareJobDto {}

interface BundleIndex {
  items: BundleRowDto[];
}

@Injectable()
export class AdminBackupSyncService {
  private readonly logger = new Logger(AdminBackupSyncService.name);
  private readonly jobs = new Map<string, PrepareJob>();
  private current: PrepareJob | null = null;

  // ─── اطلاعات (getSyncInfo) ────────────────────────────────────────────────

  async getSyncInfo(): Promise<SyncInfoDto> {
    const url = process.env.DATABASE_URL || '';
    if (!url) throw AppError.badRequest('DATABASE_URL تنظیم نشده است.', 'BACKUP_NO_SOURCE');
    const client = new MongoClient(url, { serverSelectionTimeoutMS: 8000, maxPoolSize: 5 });
    try {
      await client.connect();
      const db = client.db();
      const [stats, colls, fileAgg] = await Promise.all([
        db.command({ dbStats: 1, scale: 1 }).catch(() => null),
        db.listCollections().toArray().catch(() => [] as { name: string; type?: string }[]),
        db
          .collection('File')
          .aggregate([{ $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: '$size' } } }])
          .toArray()
          .catch(() => [] as { n: number; bytes: number }[]),
      ]);
      const usable = (colls as { name: string; type?: string }[]).filter(
        (c) => !SYSTEM_COLLECTION_RE.test(c.name),
      );
      const collections: SyncCollectionInfo[] = [];
      for (const c of usable) {
        const isView = c.type === 'view';
        const sample = isView
          ? null
          : await db.collection(c.name).findOne({}, { projection: { updatedAt: 1, createdAt: 1 } }).catch(() => null);
        collections.push({
          name: c.name,
          type: isView ? 'view' : 'collection',
          count: isView
            ? null
            : await db.collection(c.name).estimatedDocumentCount().catch(() => null),
          hasUpdatedAt: isView ? null : !!sample && 'updatedAt' in (sample ?? {}),
        });
      }
      const fa = (fileAgg as { n: number; bytes: number }[])[0];
      const checkpoint = await this.readCheckpoint();
      return {
        server: { platform: process.platform, node: process.version, backupDir: backupDir() },
        source: {
          database: db.databaseName,
          ok: true,
          error: null,
          dataBytes: Number(stats?.dataSize ?? 0),
          objects: Number(stats?.objects ?? 0),
        },
        collections: collections.sort((a, b) => (b.count ?? 0) - (a.count ?? 0)),
        files: { count: fa?.n ?? 0, totalBytes: fa?.bytes ?? 0, error: null },
        checkpoint,
        runningJobId: this.current?.status === 'running' ? this.current.id : null,
      };
    } catch (e) {
      return {
        server: { platform: process.platform, node: process.version, backupDir: backupDir() },
        source: { database: '', ok: false, error: friendlyError(e), dataBytes: 0, objects: 0 },
        collections: [],
        files: { count: 0, totalBytes: 0, error: 'بدون اتصال به دیتابیس' },
        checkpoint: await this.readCheckpoint(),
        runningJobId: this.current?.status === 'running' ? this.current.id : null,
      };
    } finally {
      await client.close().catch(() => {});
    }
  }

  // ─── ساخت باندل (prepare / getPrepareJob) ────────────────────────────────

  /** POST /admin/backup/prepare — شروع ساخت باندل در پس‌زمینه.
   *  since=null ⇒ باندل کامل (بار اول). خطای 409 اگر جاب دیگری در جریان است. */
  async prepare(dto: { since?: string | null }): Promise<{ jobId: string }> {
    if (this.current?.status === 'running') {
      throw AppError.conflict(
        `ساخت باندل قبلی هنوز در جریان است (${this.current.currentCollection ?? this.current.phase}).`,
        'BACKUP_BUSY',
      );
    }
    let since: Date | null = null;
    if (dto.since) {
      since = new Date(dto.since);
      if (Number.isNaN(since.getTime())) {
        throw AppError.badRequest('زمان «since» معتبر نیست.', 'BACKUP_BAD_SINCE');
      }
    }
    const job: PrepareJob = {
      id: randomUUID(),
      status: 'running',
      phase: 'connecting',
      since: since ? since.toISOString() : null,
      snapshotAt: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      collectionsTotal: 0,
      collectionsDone: 0,
      currentCollection: null,
      docsFound: 0,
      bundleId: null,
      bundleBytes: null,
      error: null,
    };
    this.jobs.set(job.id, job);
    this.pruneJobs();
    this.current = job;
    void this.runBundle(job, since).catch((err: unknown) => {
      job.status = 'error';
      job.error = friendlyError(err);
      job.finishedAt = new Date().toISOString();
      this.logger.error(`backup-prepare: شکست — ${job.error}`);
    });
    return { jobId: job.id };
  }

  async getPrepareJob(jobId: string): Promise<PrepareJobDto> {
    const job = this.jobs.get(jobId);
    if (!job) throw AppError.notFound('چنین عملیات بک‌آپی یافت نشد.');
    return job;
  }

  // ─── باندل‌ها (list / download) ───────────────────────────────────────────

  async listBundles(): Promise<{ items: BundleRowDto[] }> {
    const idx = await this.readBundleIndex();
    const out: BundleRowDto[] = [];
    for (const row of idx.items) {
      const st = await stat(join(backupDir(), row.file)).catch(() => null);
      if (!st) continue; // فایل پاک شده — از فهرست هم می‌افتد
      out.push({ ...row, bytes: st.size });
    }
    return { items: out.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
  }

  /** ثبت باندلِ خارج از چرخهٔ prepare (آپلود پنل لوکال یا دانلودِ pull) در
 *  bundles.json تا در فهرست صفحه بیاید — بدون هرس: آرشیوِ لوکالِ مالک
 *  دست‌نخورده می‌ماند؛ هرس فقط بعد از prepare روی سرور انجام می‌شود. */
  async registerBundle(row: BundleRowDto): Promise<void> {
    await this.appendBundleRow(row);
  }

  /** مسیر فایل باندل برای دانلود — کنترلر استریم می‌کند */
  async bundleFile(id: string): Promise<{ path: string; name: string; size: number }> {
    if (!/^[A-Za-z0-9._-]{1,120}$/.test(id)) {
      throw AppError.badRequest('شناسهٔ باندل معتبر نیست.', 'BACKUP_BAD_BUNDLE');
    }
    const idx = await this.readBundleIndex();
    const row = idx.items.find((b) => b.id === id);
    if (!row) throw AppError.notFound('باندل یافت نشد.');
    const path = join(backupDir(), row.file);
    const st = await stat(path).catch(() => null);
    if (!st) throw AppError.notFound('فایل باندل روی سرور نیست (پاک شده؟).');
    return { path, name: row.file, size: st.size };
  }

  // ─── خودترمیمی (fetchDocs) ────────────────────────────────────────────────

  /** POST /admin/backup/fetchDocs — اسنادِ مشخص با _id (EJSON)؛ اسکریپت restore
   *  برای التیام اختلاف‌های مهرِ زمانی (بین since لوکال و باندل) می‌خواند. */
  async fetchDocs(dto: { collection: string; ids: string[] }): Promise<{ docs: string[] }> {
    const name = (dto.collection ?? '').trim();
    if (!SAFE_COLLECTION.test(name) || SYSTEM_COLLECTION_RE.test(name)) {
      throw AppError.badRequest('نام کالکشن معتبر نیست.', 'BACKUP_BAD_COLLECTION');
    }
    const raw = Array.isArray(dto.ids) ? dto.ids : [];
    if (raw.length === 0) return { docs: [] };
    if (raw.length > FETCH_DOCS_LIMIT) {
      throw AppError.badRequest(`حداکثر ${FETCH_DOCS_LIMIT} شناسه در هر فراخوانی.`, 'BACKUP_TOO_MANY_IDS');
    }
    const ids = raw.map((s) => BSON.EJSON.parse(String(s)));
    const client = new MongoClient(process.env.DATABASE_URL || '', {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 5,
    });
    try {
      await client.connect();
      const docs = await client
        .db()
        .collection(name)
        .find({ _id: { $in: ids as never } })
        .toArray();
      return { docs: docs.map((d) => BSON.EJSON.stringify(d)) };
    } finally {
      await client.close().catch(() => {});
    }
  }

  // ─── توکن بک‌آپ (اسکریپت pull بدون لاگین ادمین) ──────────────────────────

  async getBackupToken(): Promise<{ token: string | null; createdAt: string | null }> {
    const meta = await this.readTokenMeta();
    return { token: meta?.token ?? null, createdAt: meta?.createdAt ?? null };
  }

  async rotateBackupToken(): Promise<{ token: string; createdAt: string }> {
    const token = randomBytes(24).toString('base64url');
    const createdAt = new Date().toISOString();
    await this.writeTokenMeta({ token, createdAt });
    return { token, createdAt };
  }

  async isValidBackupToken(token: string | undefined): Promise<boolean> {
    if (!token) return false;
    const meta = await this.readTokenMeta();
    return !!meta?.token && meta.token === token;
  }

  // ─── مغز ساخت باندل ─────────────────────────────────────────────────────

  private async runBundle(job: PrepareJob, since: Date | null): Promise<void> {
    const dir = backupDir();
    await mkdir(dir, { recursive: true });
    const tmpDir = join(dir, `tmp-${job.id.slice(0, 8)}`);
    await rm(tmpDir, { recursive: true, force: true });
    await mkdir(tmpDir, { recursive: true });

    // snapshotAt = «الان» — پنجرهٔ دلتا از since تا همین لحظه؛ دلتای بعدی
    // از همین نقطه شروع می‌شود
    const snapshotAt = new Date();
    job.snapshotAt = snapshotAt.toISOString();

    const client = new MongoClient(process.env.DATABASE_URL || '', {
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 10,
    });
    let tar: TarGzWriter | null = null;
    try {
      job.phase = 'connecting';
      await client.connect();
      const db = client.db();
      const database = db.databaseName;

      const all = (await db.listCollections().toArray()) as { name: string; type?: string }[];
      const colls = all.filter((c) => !SYSTEM_COLLECTION_RE.test(c.name) && c.type !== 'view');
      const views = all.filter((c) => !SYSTEM_COLLECTION_RE.test(c.name) && c.type === 'view');
      job.collectionsTotal = colls.length;
      job.phase = 'collecting';

      const manifest = {
        format: 'imch-backup',
        version: 1,
        database,
        since: since ? since.toISOString() : null,
        snapshotAt: snapshotAt.toISOString(),
        server: { node: process.version, platform: process.platform },
        collections: [] as Array<{
          name: string;
          type: 'collection' | 'view';
          total: number;
          delta: number;
          hasUpdatedAt: boolean;
        }>,
      };

      // فایل‌های موقت — بعد از موفقیت داخل tar می‌روند و پاک می‌شوند
      for (const info of colls) {
        job.currentCollection = info.name;
        const coll = db.collection(info.name);

        // مهرِ زمانی کالکشن از نمونهٔ اول (Prisma همه‌جا updatedAt دارد؛
        // کالکشن‌های لاگی فقط createdAt)
        const sample = await coll.findOne({}, { projection: { updatedAt: 1, createdAt: 1 } });
        const hasUpdatedAt = !!sample && 'updatedAt' in sample;

        // ۱) فهرست کامل id|u|c — مبنای حذف مرده‌ها + مقایسهٔ دقیق
        const idsPath = join(tmpDir, `ids-${safeFile(info.name)}.txt`);
        let total = 0;
        await this.writeLines(idsPath, async (push) => {
          const cursor = coll.find(
            {},
            { projection: { _id: 1, updatedAt: 1, createdAt: 1 }, batchSize: 2000 } as never,
          );
          for await (const doc of cursor) {
            const d = doc as { _id?: unknown; updatedAt?: unknown; createdAt?: unknown };
            // جداساز TAB — در EJSON هرگز escape نشده نمی‌آید ⇒ تجزیه یک‌دست
            push(`${BSON.EJSON.stringify(d._id)}\t${msOf(d.updatedAt)}\t${msOf(d.createdAt)}\n`);
            total++;
          }
        });

        // ۲) دلتا — از since (یا کامل). $or اسنادِ تازه‌ای که فقط یکی از دو
        // مهر را دارند هم می‌گیرد؛ کوچکِ بی‌updatedAt هر بار کامل
        let delta = 0;
        const docsPath = join(tmpDir, `docs-${safeFile(info.name)}.jsonl`);
        const fullDump =
          since == null ||
          (!hasUpdatedAt && total <= SMALL_COLLECTION_FULL_LIMIT);
        const filter = fullDump
          ? {}
          : hasUpdatedAt
            ? { $or: [{ updatedAt: { $gte: since } }, { createdAt: { $gte: since } }] }
            : { createdAt: { $gte: since } };
        await this.writeLines(docsPath, async (push) => {
          const cursor = coll.find(filter as never, { batchSize: 1000 });
          for await (const doc of cursor) {
            push(`${BSON.EJSON.stringify(doc)}\n`);
            delta++;
          }
        });
        job.docsFound += delta;

        // ۳) ایندکس‌ها — بازسازی محلی (unique‌ها مهم‌اند)
        const indexes = await coll.indexes().catch(() => []);
        const idxPath = join(tmpDir, `indexes-${safeFile(info.name)}.json`);
        await writeFile(idxPath, JSON.stringify(indexes), 'utf8');

        manifest.collections.push({ name: info.name, type: 'collection', total, delta, hasUpdatedAt });
        job.collectionsDone++;
        this.logger.log(
          `backup-prepare: ${info.name} — ${total} سند، ${delta} دلتا${fullDump ? ' (کامل)' : ''}`,
        );
      }
      for (const v of views) {
        manifest.collections.push({ name: v.name, type: 'view', total: 0, delta: 0, hasUpdatedAt: false });
      }

      // ۴) بسته‌بندی — manifest اول (restore قبل از apply می‌خواندش)
      job.phase = 'packaging';
      job.currentCollection = null;
      const stamp = snapshotAt.toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const bundleFile = `imch-backup-${stamp}-${job.id.slice(0, 6)}.tar.gz`;
      tar = new TarGzWriter(join(dir, bundleFile));
      await tar.addBuffer('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
      for (const c of manifest.collections) {
        if (c.type !== 'collection') continue;
        const f = safeFile(c.name);
        await tar.addFile(`docs/${f}.jsonl`, join(tmpDir, `docs-${f}.jsonl`));
        await tar.addFile(`ids/${f}.txt`, join(tmpDir, `ids-${f}.txt`));
        const idxPath = join(tmpDir, `indexes-${f}.json`);
        const st = await stat(idxPath).catch(() => null);
        if (st && st.size > 2) await tar.addFile(`indexes/${f}.json`, idxPath);
      }
      await tar.finish();
      tar = null;

      const st = await stat(join(dir, bundleFile));
      job.bundleBytes = st.size;
      job.bundleId = bundleFile.replace(/^imch-backup-|\.tar\.gz$/g, '');
      job.status = 'done';
      job.phase = 'done';
      job.finishedAt = new Date().toISOString();

      // چک‌پوینت + فهرست باندل‌ها + هرم فایل‌های کهنه
      const docs = manifest.collections.reduce((s, c) => s + c.delta, 0);
      await this.writeCheckpoint({
        at: snapshotAt.toISOString(),
        bundleId: job.bundleId,
        docs,
      });
      await this.appendBundleRow({
        id: job.bundleId,
        file: bundleFile,
        bytes: st.size,
        since: since ? since.toISOString() : null,
        snapshotAt: snapshotAt.toISOString(),
        docs,
        createdAt: new Date().toISOString(),
      });
      await this.pruneOldBundles();
      this.logger.log(
        `backup-prepare: باندل ${bundleFile} آماده است — ${docs} سند دلتا، ${(
          st.size / 1024 / 1024
        ).toFixed(1)}MB`,
      );
    } finally {
      await client.close().catch(() => {});
      await tar?.finish().catch(() => {});
      await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      if (job.status === 'running') {
        // خطای وسط راه — runBundle با throw تموم شد و catch بیرونی پرش می‌کند
        job.finishedAt = new Date().toISOString();
      }
    }
  }

  /** نوشتن خط‌به‌خط در فایل با حافظهٔ ثابت — push(cb) خط می‌پذیرد */
  private async writeLines(
    path: string,
    fill: (push: (line: string) => void) => Promise<void>,
  ): Promise<void> {
    const { createWriteStream } = await import('node:fs');
    const ws = createWriteStream(path);
    const push = (line: string) => ws.write(line);
    try {
      await fill(push);
      await new Promise<void>((resolve, reject) => ws.end((err?: Error | null) => (err ? reject(err) : resolve())));
    } catch (e) {
      ws.destroy();
      throw e;
    }
  }

  // ─── فایل‌های وضعیت در backupDir ─────────────────────────────────────────

  private async readCheckpoint(): Promise<{ at: string; bundleId: string; docs: number } | null> {
    try {
      return JSON.parse(await readFile(join(backupDir(), 'checkpoint.json'), 'utf8'));
    } catch {
      return null;
    }
  }

  private async writeCheckpoint(data: { at: string; bundleId: string; docs: number }): Promise<void> {
    await mkdir(backupDir(), { recursive: true });
    await writeFile(join(backupDir(), 'checkpoint.json'), JSON.stringify(data, null, 2), 'utf8');
  }

  private async readBundleIndex(): Promise<BundleIndex> {
    try {
      const idx = JSON.parse(await readFile(join(backupDir(), 'bundles.json'), 'utf8'));
      return { items: Array.isArray(idx.items) ? idx.items : [] };
    } catch {
      return { items: [] };
    }
  }

  private async appendBundleRow(row: BundleRowDto): Promise<void> {
    const idx = await this.readBundleIndex();
    idx.items.push(row);
    await writeFile(
      join(backupDir(), 'bundles.json'),
      JSON.stringify({ items: idx.items.slice(-50) }, null, 2),
      'utf8',
    );
  }

  /** فقط KEEP_BUNDLES باندل آخر روی دیسک می‌ماند */
  private async pruneOldBundles(): Promise<void> {
    const idx = await this.readBundleIndex();
    const sorted = [...idx.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const keep = sorted.slice(0, KEEP_BUNDLES);
    const drop = sorted.slice(KEEP_BUNDLES);
    for (const row of drop) {
      await unlink(join(backupDir(), row.file)).catch(() => {});
    }
    if (drop.length) {
      await writeFile(join(backupDir(), 'bundles.json'), JSON.stringify({ items: keep }, null, 2), 'utf8');
    }
  }

  private async readTokenMeta(): Promise<{ token: string; createdAt: string } | null> {
    try {
      return JSON.parse(await readFile(join(backupDir(), 'meta.json'), 'utf8'));
    } catch {
      return null;
    }
  }

  private async writeTokenMeta(meta: { token: string; createdAt: string }): Promise<void> {
    await mkdir(backupDir(), { recursive: true });
    await writeFile(join(backupDir(), 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  }

  private pruneJobs(): void {
    if (this.jobs.size <= 20) return;
    const oldest = [...this.jobs.entries()].sort((a, b) => a[1].startedAt.localeCompare(b[1].startedAt));
    while (this.jobs.size > 20 && oldest.length) {
      const [id, j] = oldest.shift()!;
      if (j.status === 'running') continue;
      this.jobs.delete(id);
    }
  }
}

/** نام کالکشن → پیشوند امن نام فایل */
function safeFile(name: string): string {
  return name.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 100);
}

/** مهرِ زمانی → میلی‌ثانیه؛ غایب = - */
function msOf(v: unknown): string {
  if (v instanceof Date) return String(v.getTime());
  return '-';
}
