import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyRequest } from 'fastify';
import { MongoClient } from 'mongodb';
import { AppError } from '../../common/errors/app-error';
import { uploadsRoot } from '../../uploads/storage';
// توجه: import حتماً value (نه import type) — @Injectable به design:paramtypes
// تزریق وابستگی نیاز دارد؛ import type در خروجی پاک می‌شود و بوت با
// «Nest can't resolve dependencies» می‌شکند (درس دیپلوی ۲۹-۱۲).
import { AdminBackupSyncService } from './admin-backup-sync.service';
import type { BundleRowDto } from './admin-backup-sync.service';

/**
 * ─── ری‌استور دکمه‌ای روی سیستم مالک (۲۹-۱۲ — خواستهٔ مالک) ────────────────────
 *
 * «بک‌آپ‌ها از پنل سایت (imach.ir/admin/backup)، ری‌استورها از پنل لوکال
 *  (localhost/admin/backup-restore) — با یکی دو دکمه، بدون ترمینال.»
 *
 * همین کد بک‌اند روی سرور و لوکال اجرا می‌شود؛ روی سرور ری‌استور با
 * IMCH_RESTORE_ENABLED=1 روشن می‌شود (پیش‌فرض خاموش) تا هرگز نتوان از
 * پنل آنلاین دیتای زندهٔ سرور را «پاک‌سازی کامل» کرد. روی سیستم مالک:
 *
 *   APP_PROFILE=local            ← بک‌اند لوکال به مونگوی لوکال وصل است
 *   IMCH_RESTORE_ENABLED=1       ← همین سرویس فعال
 *   IMCH_API_URL=https://imach.ir/api   + IMCH_BACKUP_TOKEN=<توکن پنل>
 *                                     ↑ خودترمیمی + «همگام‌سازی یک‌کلیکی»
 *
 * عملیات (همه به‌صورت جاب پس‌زمینه با رویداد پیشرفت برای UI):
 *  • restore  — اعمال باندل آپلودشده/موجود: upsert دلتا + ایندکس‌ها + حذف
 *    مرده‌ها + خودترمیمی fetchDocs + دانلود تصاویر غایب. wipe=true ⇒
 *    «فول ری‌استور»: همهٔ کالکشن‌های غیرسیستمی دراپ و بعد باندل کامل اعمال
 *    می‌شود (دیتای قبلی کاملاً جایگزین می‌شود).
 *  • files    — فقط همگام‌سازی تصاویر از جدول File (بدون باندل)
 *  • pull     — همگام‌سازی یک‌کلیکی با سرور: prepare افزایشی (since = آخرین
 *    اسنپ‌شات همین سیستم) → دانلود → اعمال — همان scripts/backup-pull.mjs
 *    اما داخل همین پروسه (runPull).
 *
 * منطق اعمال ۱:۱ همان scripts/backup-restore.mjs است — سرویس آن را با
 * import پویا (فقط وقتی ری‌استور فعال است؛ روی ورسل هرگز لود نمی‌شود)
 * صدا می‌زند تا یک پیاده‌سازی تست‌شده بماند و CLI همیشه کار کند.
 */

const LOG_TAIL = 400;
/** نام فایل آپلودی — بدون مسیر، حروف امن، tar.gz/tgz/gz */
const SAFE_BUNDLE_NAME = /^[\w.-]{1,120}\.(tar\.gz|tgz|gz)$/;

export interface RestoreProgressDto {
  collectionsDone: number;
  collectionsTotal: number;
  currentCollection: string | null;
  filesDone: number;
  filesTotal: number;
  filesErrors: number;
  remote: {
    phase: string;
    currentCollection: string | null;
    collectionsDone: number;
    collectionsTotal: number;
    docsFound: number;
  } | null;
  report: Array<{ coll: string; server: number; local: number; upsert: number; dead: number }>;
}

export interface RestoreJobDto {
  id: string;
  kind: 'restore' | 'files' | 'pull';
  status: 'running' | 'done' | 'error';
  phase: string;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  bundle: { id: string; file: string; full: boolean; snapshotAt: string | null; since: string | null } | null;
  options: { wipe: boolean; skipFiles: boolean; pruneFiles: boolean; fullPull: boolean } | null;
  progress: RestoreProgressDto;
  log: string[];
  result: { ok: boolean; upserted: number; healed: number; filesDone: number; filesErr: number; wiped: boolean } | null;
}

export interface RestoreStatusDto {
  enabled: boolean;
  message: string | null;
  api: { url: string | null; tokenConfigured: boolean };
}

export interface RestoreInfoDto extends RestoreStatusDto {
  local: {
    database: string;
    ok: boolean;
    error: string | null;
    objects: number;
    dataBytes: number;
    files: { count: number; totalBytes: number };
    uploadsDir: string;
  };
  lastSync: { snapshotAt: string; appliedAt: string; upserted: number; healed: number } | null;
  bundles: BundleRowDto[];
  bootstrap: boolean;
}

interface RestoreJob extends RestoreJobDto {}

interface RestoreEvent {
  ev: 'manifest' | 'phase' | 'coll' | 'files' | 'log' | 'done' | 'remote-job' | 'since';
  [key: string]: unknown;
}

@Injectable()
export class AdminBackupRestoreService {
  private readonly logger = new Logger(AdminBackupRestoreService.name);
  private readonly jobs = new Map<string, RestoreJob>();
  private current: RestoreJob | null = null;

  constructor(private readonly sync: AdminBackupSyncService) {}

  // ─── وضعیت (سبک — بدون دیتابیس؛ صفحه قبل از لاگین هم می‌خواند) ────────────

  isRestoreEnabled(): boolean {
    const v = (process.env.IMCH_RESTORE_ENABLED || '').trim().toLowerCase();
    return v === '1' || v === 'true';
  }

  getStatus(): RestoreStatusDto {
    const enabled = this.isRestoreEnabled();
    return {
      enabled,
      message: enabled
        ? null
        : 'ری‌استور روی این سرور فعال نیست — این صفحه فقط روی «سیستم لوکال» کار می‌کند. در .env بک‌اند لوکال خط IMCH_RESTORE_ENABLED=1 را بگذارید و ری‌استارت کنید.',
      api: {
        url: process.env.IMCH_API_URL?.replace(/\/$/, '') || null,
        tokenConfigured: !!(process.env.IMCH_API_URL && process.env.IMCH_BACKUP_TOKEN),
      },
    };
  }

  /** وضعیت کامل صفحهٔ ری‌استور — گارد شده؛ فقط وقتی فعال است معنا دارد */
  async getInfo(): Promise<RestoreInfoDto> {
    const base = this.getStatus();
    const [syncInfo, lastSync, bundles] = await Promise.all([
      this.sync.getSyncInfo(),
      this.readLastSync(),
      this.sync.listBundles(),
    ]);
    return {
      ...base,
      local: {
        database: syncInfo.source.database,
        ok: syncInfo.source.ok,
        error: syncInfo.source.error,
        objects: syncInfo.source.objects,
        dataBytes: syncInfo.source.dataBytes,
        files: syncInfo.files,
        uploadsDir: uploadsRoot(),
      },
      lastSync,
      bundles: bundles.items,
      bootstrap: await this.isBootstrapAllowed(),
    };
  }

  /** راه‌اندازی اولیه: دیتابیس کاملاً خالی است (هیچ کاربر/ادمینی نیست) ⇒
   *  اولین فول ری‌استور بدون لاگین/توکن هم ممکن باشد؛ بعد از اعمال باندل،
   *  کاربران از سرور می‌آیند و این مسیر خودش بسته می‌شود. */
  async isBootstrapAllowed(): Promise<boolean> {
    if (!this.isRestoreEnabled()) return false;
    const url = process.env.DATABASE_URL || '';
    if (!url) return false;
    const client = new MongoClient(url, { serverSelectionTimeoutMS: 4000, maxPoolSize: 2 });
    try {
      await client.connect();
      const db = client.db();
      const [users, admins] = await Promise.all([
        db.collection('User').countDocuments({}).catch(() => 0),
        db.collection('AdminUser').countDocuments({}).catch(() => 0),
      ]);
      return users + admins === 0;
    } catch {
      return false; // دیتابیس پایین است — بوت‌استرپ معنا ندارد
    } finally {
      await client.close().catch(() => {});
    }
  }

  // ─── آپلود باندل (بادی خام application/gzip — استریم روی دیسک) ────────────

  /** POST /admin/backup/restore/uploadBundle?name=<file>.tar.gz
   *  بدنهٔ خام (پارسر content-type در main.ts) استریم می‌شود — حافظهٔ ثابت.
   *  بعد از ذخیره، manifest خوانده می‌شود (خلاصهٔ کامل/افزایشی) و ردیف در
   *  bundles.json لوکال ثبت می‌شود تا در فهرست صفحه بیاید. */
  async uploadBundle(req: FastifyRequest): Promise<{ bundle: BundleRowDto; manifest: unknown }> {
    this.assertEnabled();
    const query = (req.query ?? {}) as { name?: string };
    const given = typeof query.name === 'string' ? query.name : '';
    let file = given.replace(/\s+/g, '-');
    if (!SAFE_BUNDLE_NAME.test(file)) {
      file = `imch-backup-uploaded-${Date.now().toString(36)}.tar.gz`;
    }
    const dir = this.backupDir();
    await mkdir(dir, { recursive: true });
    const path = join(dir, file);
    const body = req.body;
    if (!body || typeof (body as Readable).pipe !== 'function') {
      throw AppError.badRequest(
        'بدنهٔ درخواست فایل نیست — Content-Type باید application/gzip باشد.',
        'RESTORE_NO_BODY',
      );
    }
    await pipeline(body as Readable, createWriteStream(path));
    const st = await stat(path);
    if (st.size < 64) {
      throw AppError.badRequest('فایل خیلی کوچک است — باندل سالم نیست.', 'RESTORE_BAD_BUNDLE');
    }
    const restoreMod = await this.loadRestoreModule();
    const manifest = (await restoreMod.readManifest(path)) as
      | { format?: string; since?: string | null; snapshotAt?: string; collections?: Array<{ delta?: number }> }
      | null;
    if (!manifest || manifest.format !== 'imch-backup') {
      throw AppError.badRequest('این فایل باندل بک‌آپ آیمچ نیست (manifest پیدا نشد).', 'RESTORE_BAD_BUNDLE');
    }
    const row: BundleRowDto = {
      id: file.replace(/^imch-backup-|\.tar\.gz$/g, ''),
      file,
      bytes: st.size,
      since: manifest.since ?? null,
      snapshotAt: manifest.snapshotAt ?? new Date().toISOString(),
      docs: (manifest.collections ?? []).reduce((s, c) => s + (c.delta ?? 0), 0),
      createdAt: new Date().toISOString(),
    };
    await this.sync.registerBundle(row);
    this.logger.log(`restore-upload: ${file} (${(st.size / 1024 / 1024).toFixed(1)}MB) — ${row.docs} سند`);
    return { bundle: row, manifest };
  }

  // ─── جاب‌ها ────────────────────────────────────────────────────────────────

  /** اعمال باندل موجود در فهرست لوکال — wipe=true یعنی «فول ری‌استور» */
  async startRestore(dto: { id: string; wipe?: boolean; skipFiles?: boolean; pruneFiles?: boolean }): Promise<{ jobId: string }> {
    this.assertEnabled();
    const row = (await this.sync.listBundles()).items.find((b) => b.id === dto.id);
    if (!row) throw AppError.notFound('چنین باندلی روی این سیستم نیست.');
    const path = join(this.backupDir(), row.file);
    if (!(await stat(path).catch(() => null))) {
      throw AppError.notFound('فایل باندل روی دیسک نیست (پاک شده؟).');
    }
    const job = this.newJob('restore', {
      bundle: { id: row.id, file: row.file, full: row.since == null, snapshotAt: row.snapshotAt, since: row.since },
      options: {
        wipe: !!dto.wipe,
        skipFiles: !!dto.skipFiles,
        pruneFiles: !!dto.pruneFiles,
        fullPull: false,
      },
    });
    void this.runJob(job, async (emit) => {
      const mod = await this.loadRestoreModule();
      return mod.restoreBundle(path, {
        mongoUrl: process.env.DATABASE_URL,
        dbName: this.localDbName(),
        uploadsDir: uploadsRoot(),
        api: process.env.IMCH_API_URL,
        token: process.env.IMCH_BACKUP_TOKEN,
        pruneFiles: !!dto.pruneFiles,
        skipFiles: !!dto.skipFiles,
        wipe: !!dto.wipe,
        onEvent: emit,
      });
    });
    return { jobId: job.id };
  }

  /** فقط همگام‌سازی تصاویر (جدول File موجود → دانلود غایب‌ها) */
  async startFilesSync(dto: { pruneFiles?: boolean }): Promise<{ jobId: string }> {
    this.assertEnabled();
    const job = this.newJob('files', {
      options: { wipe: false, skipFiles: false, pruneFiles: !!dto.pruneFiles, fullPull: false },
    });
    void this.runJob(job, async (emit) => {
      const mod = await this.loadRestoreModule();
      return mod.syncFilesOnly({
        mongoUrl: process.env.DATABASE_URL,
        dbName: this.localDbName(),
        uploadsDir: uploadsRoot(),
        pruneFiles: !!dto.pruneFiles,
        onEvent: emit,
      });
    });
    return { jobId: job.id };
  }

  /** همگام‌سازی یک‌کلیکی با سرور — prepare افزایشی + دانلود + اعمال */
  async startPull(dto: { full?: boolean }): Promise<{ jobId: string }> {
    this.assertEnabled();
    const status = this.getStatus();
    if (!status.api.url || !status.api.tokenConfigured) {
      throw AppError.badRequest(
        'برای همگام‌سازی با سرور، IMCH_API_URL و IMCH_BACKUP_TOKEN باید در .env بک‌اند لوکال ست شده باشند (توکن از پنل ادمین سایت).',
        'RESTORE_NO_REMOTE',
      );
    }
    const job = this.newJob('pull', {
      options: { wipe: false, skipFiles: false, pruneFiles: false, fullPull: !!dto.full },
    });
    void this.runJob(job, async (emit) => {
      const mod = await this.loadPullModule();
      const out = (await mod.runPull(
        {
          api: status.api.url!,
          token: process.env.IMCH_BACKUP_TOKEN,
          mongoUrl: process.env.DATABASE_URL,
          dbName: this.localDbName(),
          uploadsDir: uploadsRoot(),
          backupDir: this.backupDir(),
          full: !!dto.full,
          skipFiles: false,
          pruneFiles: false,
        },
        emit,
      )) as { bundlePath: string; since: string | null; result: RestoreJobDto['result'] };
      // باندل دانلودشده را در فهرست لوکال ثبت کن تا دوباره قابل اعمال باشد
      try {
        const file = out.bundlePath.split(/[\\/]/).pop() || '';
        const st2 = await stat(out.bundlePath);
        await this.sync.registerBundle({
          id: file.replace(/^imch-backup-|\.tar\.gz$/g, ''),
          file,
          bytes: st2.size,
          since: out.since,
          snapshotAt: new Date().toISOString(),
          docs: out.result?.upserted ?? 0,
          createdAt: new Date().toISOString(),
        });
      } catch {
        /* فهرست اختیاری است */
      }
      return out.result;
    });
    return { jobId: job.id };
  }

  async getJob(jobId: string): Promise<RestoreJobDto> {
    const job = this.jobs.get(jobId);
    if (!job) throw AppError.notFound('چنین عملیات ری‌استوری یافت نشد.');
    return job;
  }

  get runningJobId(): string | null {
    return this.current?.status === 'running' ? this.current.id : null;
  }

  // ─── پیاده‌سازی ───────────────────────────────────────────────────────────

  private assertEnabled(): void {
    if (!this.isRestoreEnabled()) {
      throw AppError.forbidden(
        'ری‌استور روی این سرور فعال نیست — فقط روی سیستم لوکال (IMCH_RESTORE_ENABLED=1 در .env).',
        'RESTORE_DISABLED',
      );
    }
  }

  private newJob(kind: RestoreJobDto['kind'], extra: Partial<RestoreJob>): RestoreJob {
    if (this.current?.status === 'running') {
      throw AppError.conflict(
        `عملیات قبلی (${this.current.kind}) هنوز در جریان است — تا پایانش صبر کنید.`,
        'RESTORE_BUSY',
      );
    }
    const job: RestoreJob = {
      id: randomUUID(),
      kind,
      status: 'running',
      phase: 'starting',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: null,
      bundle: null,
      options: null,
      progress: {
        collectionsDone: 0,
        collectionsTotal: 0,
        currentCollection: null,
        filesDone: 0,
        filesTotal: 0,
        filesErrors: 0,
        remote: null,
        report: [],
      },
      log: [],
      result: null,
      ...extra,
    };
    this.jobs.set(job.id, job);
    this.pruneJobs();
    this.current = job;
    return job;
  }

  private async runJob(
    job: RestoreJob,
    work: (emit: (ev: RestoreEvent) => void) => Promise<unknown>,
  ): Promise<void> {
    const emit = (ev: RestoreEvent) => this.applyEvent(job, ev);
    try {
      const result = (await work(emit)) as RestoreJobDto['result'];
      job.result = (result as RestoreJobDto['result']) ?? null;
      job.status = 'done';
      job.phase = 'done';
      job.finishedAt = new Date().toISOString();
      this.logger.log(`restore-job(${job.kind}): تمام شد`);
    } catch (err) {
      job.status = 'error';
      job.error = String((err as { message?: string })?.message ?? err ?? '').slice(0, 300) || 'خطای ناشناخته';
      job.finishedAt = new Date().toISOString();
      this.pushLog(job, `✗ ${job.error}`);
      this.logger.error(`restore-job(${job.kind}): شکست — ${job.error}`);
    }
  }

  private applyEvent(job: RestoreJob, ev: RestoreEvent): void {
    switch (ev.ev) {
      case 'manifest': {
        const m = ev.manifest as { since?: string | null; snapshotAt?: string; full?: boolean };
        if (job.kind === 'pull') {
          job.bundle = {
            id: '',
            file: '',
            full: !!m.full,
            snapshotAt: m.snapshotAt ?? null,
            since: m.since ?? null,
          };
        }
        break;
      }
      case 'phase':
        job.phase = String(ev.phase);
        break;
      case 'coll': {
        const done = Number(ev.done ?? 0);
        const total = Number(ev.total ?? 0);
        job.progress.collectionsDone = done;
        job.progress.collectionsTotal = job.progress.collectionsTotal || total;
        job.progress.currentCollection = String(ev.name ?? '');
        const row = ev.row as RestoreProgressDto['report'][number];
        if (row) {
          const i = job.progress.report.findIndex((r) => r.coll === row.coll);
          if (i >= 0) job.progress.report[i] = row;
          else job.progress.report.push(row);
        }
        break;
      }
      case 'files':
        job.progress.filesDone = Number(ev.done ?? 0);
        job.progress.filesTotal = Number(ev.total ?? 0);
        job.progress.filesErrors = Number(ev.errors ?? 0);
        break;
      case 'log':
        this.pushLog(job, String(ev.msg ?? ''));
        break;
      case 'remote-job': {
        const rj = ev.job as {
          phase?: string;
          currentCollection?: string | null;
          collectionsDone?: number;
          collectionsTotal?: number;
          docsFound?: number;
        };
        job.progress.remote = {
          phase: rj.phase ?? '',
          currentCollection: rj.currentCollection ?? null,
          collectionsDone: rj.collectionsDone ?? 0,
          collectionsTotal: rj.collectionsTotal ?? 0,
          docsFound: rj.docsFound ?? 0,
        };
        break;
      }
      case 'since': {
        const full = !!ev.full;
        if (job.options) job.options.fullPull = full;
        if (job.bundle) job.bundle.full = full;
        break;
      }
      default:
        break;
    }
  }

  private pushLog(job: RestoreJob, msg: string): void {
    job.log.push(msg);
    if (job.log.length > LOG_TAIL) job.log.splice(0, job.log.length - LOG_TAIL);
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

  /** نام دیتابیس مقصد = همان دیتابیسی که خودِ بک‌اند لوکال به آن وصل است
   *  (از DATABASE_URL پروفایل‌resolved) — نه نام داخل manifest (نام سرور).
   *  بدون این، ری‌استور بی‌سروصدا روی یک دیتابیس هم‌نامِ سرور می‌رفت. */
  private localDbName(): string | null {
    const url = process.env.DATABASE_URL || '';
    try {
      const u = new URL(url);
      const name = decodeURIComponent(u.pathname.replace(/^\//, '')).trim();
      return name || null;
    } catch {
      return null;
    }
  }

  private backupDir(): string {
    // همان قرارداد admin-backup-sync: dist/admin/admin-backup → سه بالا = ریشهٔ ریپو
    return resolve(__dirname, '..', '..', '..', process.env.BACKUP_DIR || 'backups');
  }

  /** وضعیت آخرین همگام‌سازی همین سیستم — backups/.imch-sync-state.json */
  private async readLastSync(): Promise<RestoreInfoDto['lastSync']> {
    try {
      const raw = JSON.parse(await readFile(join(this.backupDir(), '.imch-sync-state.json'), 'utf8'));
      return {
        snapshotAt: raw.snapshotAt,
        appliedAt: raw.appliedAt,
        upserted: Number(raw.upserted ?? 0),
        healed: Number(raw.healed ?? 0),
      };
    } catch {
      return null;
    }
  }

  /** import پویا (نه top-level!) — روی ورسل/سرورِ خاموش هرگز لود نمی‌شود.
 *  new Function چون tsc در خروجیِ CommonJS عبارت import() را به require()
 *  تبدیل می‌کند و require نمی‌تواند ماژول .mjs (ESM) را بار کند. */
  private nativeImport(specifier: string): Promise<unknown> {
    const imp = new Function('s', 'return import(s)') as (s: string) => Promise<unknown>;
    return imp(specifier);
  }

  private async loadRestoreModule(): Promise<RestoreModule> {
    const p = resolve(__dirname, '..', '..', '..', 'scripts', 'backup-restore.mjs');
    return (await this.nativeImport(pathToFileURL(p).href)) as RestoreModule;
  }

  private async loadPullModule(): Promise<PullModule> {
    const p = resolve(__dirname, '..', '..', '..', 'scripts', 'backup-pull.mjs');
    return (await this.nativeImport(pathToFileURL(p).href)) as PullModule;
  }
}

interface RestoreModule {
  readManifest(path: string): Promise<unknown>;
  restoreBundle(path: string, opts: Record<string, unknown>): Promise<unknown>;
  syncFilesOnly(opts: Record<string, unknown>): Promise<unknown>;
}

interface PullModule {
  runPull(cfg: Record<string, unknown>, onEvent: (ev: RestoreEvent) => void): Promise<unknown>;
}
