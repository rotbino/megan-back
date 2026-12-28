#!/usr/bin/env node
/**
 * ─── بک‌آپ یک‌فرمانی آیمچ (۲۸-۱۲ عصر) — scripts/backup-pull.mjs ───────────────
 *
 * روی «سیستم خودتان» اجرا می‌شود (از ریشهٔ ریپوی بک‌اند، Node 18+):
 *
 *   node scripts/backup-pull.mjs            ← فقط تغییرات از آخرین بک‌آپ
 *   node scripts/backup-pull.mjs --full     ← باندل کامل (بار اول)
 *
 * چرخه: getSyncInfo → prepare(since=آخرین اسنپ‌شات لوکال) → نظرسنجی پیشرفت →
 * دانلود باندل tar.gz → اعمال با backup-restore.mjs (upsert + حذف مرده‌ها +
 * خودترمیمی با fetchDocs + دانلود تصاویر جدید از CDN) ⇒ مونگوی لوکال و
 * پوشهٔ uploads لوکال دقیقاً معادل سرور می‌شوند — بدون دانلود کل ۱۰ گیگ.
 *
 * پیکربندی (env یا آرگومان):
 *   فایل .env ریشهٔ ریپو به‌طور خودکار خوانده می‌شود (متغیرهای واقعی/env شل تقدم دارند).
 *   IMCH_API_URL       پیش‌فرض https://imach.ir/api
 *   IMCH_BACKUP_TOKEN  توکن بک‌آپ — از پنل ادمین ← بک‌آپ و همگام‌سازی
 *   LOCAL_MONGO_URL    پیش‌فرض mongodb://127.0.0.1:27017
 *   LOCAL_DB           پیش‌فرض همان نام دیتابیس باندل
 *   LOCAL_UPLOADS_DIR  پیش‌فرض ./uploads
 *   IMCH_BACKUP_DIR    محل دانلود باندل‌ها — پیش‌فرض ./backups
 *
 * گزینه‌ها: --full --api <url> --token <t> --mongo <url> --db <name>
 *           --uploads <dir> --dir <backupDir> --skip-files --prune-files
 *
 * (۲۹-۱۲) runPull(cfg, onEvent) صادر می‌شود تا سرویس پنل لوکال
 * (admin/backup-restore — دکمهٔ «همگام‌سازی یک‌کلیکی با سرور») همان چرخه را
 * بدون ترمینال اجرا کند؛ CLI فقط پوششی روی همین تابع است. رویدادها:
 *   {ev:'phase', phase:'remote-info'|'remote-prepare'|'download'|…}
 *   {ev:'remote-job', job}  {ev:'since', since, full}  {ev:'log', msg}
 *   + رویدادهای ساخت‌یافتهٔ restoreBundle (manifest/coll/files/done)
 */

import 'dotenv/config'; // .env ریشهٔ ریپو — مطابق راهنمای پنل ادمین؛ env موجود شل را بازنویسی نمی‌کند
import { createWriteStream } from 'node:fs';
import { mkdir, stat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { restoreBundle } from './backup-restore.mjs';

const fa = (n) => new Intl.NumberFormat('fa-IR').format(n);
const mb = (b) => `${(b / 1024 / 1024).toFixed(1)}MB`;

function parseArgs(argv) {
  const out = { flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        out.flags[key] = next;
        i++;
      } else out.flags[key] = true;
    }
  }
  return out;
}

// ─── هستهٔ pull — قابل فراخوانی از سرویس پنل لوکال ───────────────────────────

/** چرخهٔ کامل یک‌فرمانی: getSyncInfo → prepare(since=آخرین اسنپ‌شات) →
 *  نظرسنجی → دانلود → restoreBundle (upsert + حذف مرده + خودترمیمی + تصاویر).
 *  cfg: { api, token, mongoUrl, dbName, uploadsDir, backupDir, full,
 *         skipFiles, pruneFiles, log? }  — onEvent(ev) برای پیشرفت UI. */
export async function runPull(cfg, onEvent = () => {}) {
  const emit = onEvent;
  const log = cfg.log || ((m) => console.log(m));
  const logged = (m) => {
    log(m);
    emit({ ev: 'log', msg: m });
  };
  if (!cfg.token) {
    throw new Error(
      'IMCH_BACKUP_TOKEN تنظیم نشده. از پنل ادمین ← «بک‌آپ و همگام‌سازی» توکن را کپی و در .env بگذارید.',
    );
  }
  await mkdir(cfg.backupDir, { recursive: true });
  const statePath = join(cfg.backupDir, '.imch-sync-state.json');
  const state = JSON.parse(await readFile(statePath, 'utf8').catch(() => 'null'));

  const apiPost = async (path, body) => {
    const res = await fetch(`${cfg.api.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-token': cfg.token },
      body: JSON.stringify(body ?? {}),
    });
    const j = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) {
      throw new Error('توکن بک‌آپ رد شد — از پنل ادمین ← «بک‌آپ و همگام‌سازی» توکن تازه بگیرید.');
    }
    if (!res.ok || !j?.status) throw new Error(j?.message || `خطای سرور (${res.status}) — ${path}`);
    return j.data;
  };

  // ۱) سلامت اتصال + نمای کلی سرور
  emit({ ev: 'phase', phase: 'remote-info' });
  const info = await apiPost('/admin/backup/getSyncInfo', {});
  logged(
    `▪ سرور: دیتابیس «${info.source.database}» — ${fa(info.source.objects ?? 0)} سند، ${fa(
      info.collections.length,
    )} کالکشن، ${fa(info.files.count)} فایل (${mb(info.files.totalBytes)})`,
  );

  // ۲) since = آخرین اسنپ‌شاتِ اعمال‌شده روی همین سیستم
  let since = state?.snapshotAt ?? null;
  if (cfg.full) since = null;
  emit({ ev: 'since', since, full: since == null });
  if (since) {
    logged(`▪ بک‌آپ افزایشی از ${since.slice(0, 16).replace('T', ' ')} (آخرین همگام‌سازی همین سیستم)`);
  } else {
    logged('▪ باندل «کامل» ساخته می‌شود (بار اول یا --full) — کمی طول می‌کشد…');
  }

  // ۳) ساخت باندل در پس‌زمینه + نظرسنجی
  emit({ ev: 'phase', phase: 'remote-prepare' });
  const { jobId } = await apiPost('/admin/backup/prepare', { since });
  let job;
  for (;;) {
    job = await apiPost('/admin/backup/getPrepareJob', { jobId });
    emit({ ev: 'remote-job', job });
    if (job.status !== 'running') break;
    const where = job.currentCollection ? `— ${job.currentCollection} (${job.collectionsDone}/${job.collectionsTotal})` : '';
    process.stdout.write(`\r  ${job.phase === 'collecting' ? 'جمع‌آوری' : job.phase === 'packaging' ? 'بسته‌بندی' : 'اتصال'}${where}   `);
    await new Promise((r) => setTimeout(r, 2000));
  }
  process.stdout.write('\r' + ' '.repeat(60) + '\r');
  if (job.status === 'error') throw new Error(`ساخت باندل شکست خورد: ${job.error}`);
  logged(`▪ باندل آماده شد — ${fa(job.docsFound)} سند دلتا، ${mb(job.bundleBytes ?? 0)}`);

  // ۴) دانلود استریمی
  emit({ ev: 'phase', phase: 'download' });
  const dl = await fetch(`${cfg.api.replace(/\/$/, '')}/admin/backup/downloadBundle`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-backup-token': cfg.token },
    body: JSON.stringify({ id: job.bundleId }),
  });
  if (!dl.ok) throw new Error(`دانلود باندل ناموفق بود (HTTP ${dl.status})`);
  const fileMatch = /filename="?([^";]+)"?/.exec(dl.headers.get('content-disposition') || '');
  const fileName =
    `imch-backup-${job.bundleId}.tar.gz`.replace(/imch-backup-imch-backup-/, 'imch-backup-') ||
    fileMatch?.[1] ||
    `bundle-${job.bundleId}.tar.gz`;
  const bundlePath = join(cfg.backupDir, fileName);
  await pipeline(Readable.fromWeb(dl.body), createWriteStream(bundlePath));
  const st = await stat(bundlePath);
  logged(`▪ دانلود شد: ${bundlePath} (${mb(st.size)})`);

  // ۵) اعمال روی مونگو + تصاویر لوکال (+ خودترمیمی با سرور)
  const result = await restoreBundle(bundlePath, {
    mongoUrl: cfg.mongoUrl,
    dbName: cfg.dbName,
    uploadsDir: cfg.uploadsDir,
    api: cfg.api,
    token: cfg.token,
    pruneFiles: cfg.pruneFiles,
    skipFiles: cfg.skipFiles,
    statePath,
    log,
    onEvent: emit,
  });

  if (!result.ok) {
    log('\n⚠️ برخی کالکشن‌ها هنوز هم‌شمار سرور نیستند — دوباره همین دستور را اجرا کنید (باندل بعدی اختلاف را می‌پوشاند).');
  }
  log('\n✅ همگام‌سازی کامل شد. باندل بعدی فقط تغییرات را می‌آورد.');
  return { result, bundlePath, since };
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const cfg = {
    api: typeof args.flags.api === 'string' ? args.flags.api : process.env.IMCH_API_URL || 'https://imach.ir/api',
    token: typeof args.flags.token === 'string' ? args.flags.token : process.env.IMCH_BACKUP_TOKEN || '',
    mongoUrl:
      typeof args.flags.mongo === 'string' ? args.flags.mongo : process.env.LOCAL_MONGO_URL || 'mongodb://127.0.0.1:27017',
    dbName: typeof args.flags.db === 'string' ? args.flags.db : process.env.LOCAL_DB || null,
    uploadsDir:
      typeof args.flags.uploads === 'string' ? args.flags.uploads : process.env.LOCAL_UPLOADS_DIR || './uploads',
    backupDir: typeof args.flags.dir === 'string' ? args.flags.dir : process.env.IMCH_BACKUP_DIR || './backups',
    full: !!args.flags.full,
    skipFiles: !!args.flags['skip-files'],
    pruneFiles: !!args.flags['prune-files'],
  };
  runPull(cfg).catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
}
