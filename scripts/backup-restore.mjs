#!/usr/bin/env node
/**
 * ─── اعمال باندل بک‌آپ آیمچ روی دیتابیس/فایل‌های لوکال (۲۸-۱۲ عصر) ───────────
 *
 * ورودی: باندل tar.gz ساختهٔ admin/backup/prepare (از پنل ادمین دانلود شده
 * یا با scripts/backup-pull.mjs گرفته شده).
 *
 * آنچه انجام می‌دهد — تا مونگوی لوکال «دقیقاً» معادل آنلاین شود:
 *  ۱) docs/<C>.jsonl — upsert اسناد دلتا (replaceOne upsert، ایدمپوتنت)
 *  ۲) indexes/<C>.json — بازسازی ایندکس‌ها (unique‌ها مهم‌اند)
 *  ۳) ids/<C>.txt — حذف اسنادِ مردهٔ لوکال (هایی که روی سرور نیستند)
 *  ۴) (--api/--token) خودترمیمی: مقایسهٔ مهر زمانی هر سند با manifest و
 *     کشیدن اختلاف‌ها با fetchDocs ⇒ حتی اگر بین دو بک‌آپ فاصله افتاده
 *     باشد، لوکال با سرور همسان می‌شود
 *  ۵) تصاویر: از جدول Fileِ تازه‌سینک‌شده، فایل‌های غایب لوکال از URLهای
 *     عمومی (CDN آروان) دانلود می‌شوند — با ۸ دانلود موازی
 *  ۶) گزارش فارسی: شمار اسناد هر کالکشن لوکال در برابر سرور + ✅/⚠️
 *
 *  ۷) (۲۹-۱۲) حالت‌های پنل لوکال — admin/backup-restore:
 *     • --wipe: پیش از اعمالِ باندلِ کامل، همهٔ کالکشن‌های غیر سیستمی مقصد
 *       دراپ می‌شوند ⇒ «فول ری‌استور» واقعی (دیتای قبلی کاملاً می‌رود)
 *     • --files-only (بدون باندل): فقط همگام‌سازی تصاویر از جدول File
 *     • opts.onEvent(ev): رویدادهای ساخت‌یافتهٔ پیشرفت برای UI پنل —
 *       {ev:'manifest'|'phase'|'coll'|'files'|'log'|'done', …}
 *
 * اجرا (از ریشهٔ ریپوی بک‌اند — Node 18+):
 *   node scripts/backup-restore.mjs <bundle.tar.gz> \
 *        [--mongo mongodb://127.0.0.1:27017] [--db imach] [--uploads ./uploads] \
 *        [--api https://imach.ir/api] [--token <توکن>] [--prune-files] [--skip-files] \
 *        [--wipe] [--files-only] [--refresh-size]
 *
 * متغیرهای محیطی هم پشتیبانی می‌شوند (فایل .env ریشهٔ ریپو خودکار خوانده می‌شود):
 * LOCAL_MONGO_URL، LOCAL_DB، LOCAL_UPLOADS_DIR، IMCH_API_URL، IMCH_BACKUP_TOKEN
 */

import 'dotenv/config'; // .env ریشهٔ ریپو — env موجود شل تقدم دارد
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile, unlink } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { MongoClient, BSON } from 'mongodb';

const BLOCK = 512;
const EJSON = BSON.EJSON;

// ─── تجزیهٔ tar.gz (فقط خواندن — استریمی، حافظهٔ ثابت) ───────────────────────

/**
 * هر ورودی: onStart(name,size) → sink (async (chunk)=>void) یا null برای رد؛
 * بعد از اتمام داده‌های ورودی، onEnd(name) صدا می‌شود (برای فلش خط ناقص).
 * ctx.stop() ورودهای بعدی را نمی‌خواند (برای manifest-only).
 */
export async function walkTar(filePath, { onStart, onEnd }, ctx = { stop: false }) {
  const stream = createReadStream(filePath).pipe(createGunzip());
  let buf = Buffer.alloc(0);
  let cur = null; // { remaining, pad, sink, name }
  let ended = false;
  const take = (n) => {
    const out = buf.subarray(0, n);
    buf = buf.subarray(n);
    return out;
  };

  for await (const chunk of stream) {
    if (ctx.stop) break;
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    for (;;) {
      if (ctx.stop || ended) break;
      if (cur) {
        if (cur.remaining > 0) {
          if (buf.length === 0) break;
          const n = Math.min(cur.remaining, buf.length);
          const data = take(n);
          cur.remaining -= n;
          if (cur.sink) await cur.sink(data);
          continue;
        }
        if (cur.pad > 0) {
          if (buf.length < cur.pad) break;
          take(cur.pad);
        }
        const entry = cur;
        cur = null;
        // sink می‌تواند finalize داشته باشد (مثل بافر ایندکس‌ها)
        if (entry.sink?.finalize) await entry.sink.finalize();
        if (onEnd) await onEnd(entry.name);
        continue;
      }
      if (buf.length < BLOCK) break;
      const header = take(BLOCK);
      const name = header.toString('utf8', 0, 100).replace(/\0[\s\S]*$/, '');
      if (!name) {
        ended = true; // دو بلاک صفر = پایان آرشیو
        break;
      }
      const sizeField = header.toString('ascii', 124, 136).replace(/[\0 ].*$/, '').trim();
      const size = parseInt(sizeField || '0', 8) || 0;
      const pad = (BLOCK - (size % BLOCK)) % BLOCK;
      const sink = (await onStart(name, size)) || null;
      cur = { name, remaining: size, pad, sink };
    }
  }
  if (cur) {
    // آرشیو ناقص — به‌هرحال فلش کن
    if (cur.sink?.finalize) await cur.sink.finalize();
    if (onEnd) await onEnd(cur.name);
  }
}

// ─── ابزارهای کوچک ──────────────────────────────────────────────────────────

const fa = (n) => new Intl.NumberFormat('fa-IR').format(n);
const mb = (b) => `${(b / 1024 / 1024).toFixed(1)}MB`;
const safeFile = (name) => name.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 100);

/** خط‌گیر استریمی — تابع callable با finalize (خط ناقص آخر) */
function makeLineSink(onLine) {
  let tail = '';
  const fn = async (chunk) => {
    tail += chunk.toString('utf8');
    let i;
    while ((i = tail.indexOf('\n')) >= 0) {
      const line = tail.slice(0, i);
      tail = tail.slice(i + 1);
      if (line) await onLine(line);
    }
  };
  fn.finalize = async () => {
    if (tail) {
      await onLine(tail);
      tail = '';
    }
  };
  return fn;
}

// ─── هستهٔ restore ───────────────────────────────────────────────────────────

/** رویداد پیشرفت — opts.onEvent سرویس پنل لوکال آن را به job تبدیل می‌کند */

/** (۳۰-۱۲) مبدأ سایت از آدرس API — https://imach.ir/api → https://imach.ir
 *  (export برای تست واحد پنل — استفادهٔ اصلی درون همین فایل است) */
export function originOf(api) {
  if (!api) return '';
  try {
    return new URL(api).origin;
  } catch {
    return String(api).replace(/\/+$/, '');
  }
}

/** (۳۰-۱۲) قرارداد جدید جدول File: URLهای تازهٔ آپلودِ دوگانه «نسبی»‌اند
 *  (/uploads/… — ذخیرهٔ دیسک+آروان در storage.ts)؛ برای دانلود باید با
 *  مبدأ سایت مطلق شوند. URLهای مطلق (قدیمی/CDN خارجی) دست‌نخورده می‌مانند.
 *  (export برای تست واحد پنل) */
export function absoluteFileUrl(u, origin) {
  if (!u) return u;
  const s = String(u);
  if (/^(https?:)?\/\//i.test(s) || /^data:|^blob:/i.test(s)) return u;
  if (s.startsWith('/uploads/')) {
    if (!origin) return u; // مبدأ نامعلوم — fetch خطا می‌دهد و در شمار خطاها دیده می‌شود
    return `${origin.replace(/\/+$/, '')}${s}`;
  }
  return u;
}

/** تسک‌های دانلود از ردیف‌های جدول File — نام فیلدها در مونگو snake_case است
 *  (Prisma @map: storage_key/thumb_storage_key/thumb_url)؛ املای camelCase
 *  فقط بیمه است. ردیفِ بدون کلید ذخیره‌سازی (URL خارجی) کنار گذاشته می‌شود.
 *  (۳۰-۱۲) url/thumb نسبت به origin مطلق می‌شوند (قرارداد نسبی جدید).
 *  (export برای تست واحد پنل) */
export function collectFileTasks(rows, liveKeys, origin = '') {
  const tasks = [];
  for (const r of rows) {
    const key = r.storage_key ?? r.storageKey;
    const thumbKey = r.thumb_storage_key ?? r.thumbStorageKey;
    const thumbUrl = r.thumb_url ?? r.thumbUrl;
    if (key && r.url) {
      liveKeys.add(key);
      tasks.push({ key, url: absoluteFileUrl(r.url, origin), size: r.size });
    }
    if (thumbKey && thumbUrl) {
      liveKeys.add(thumbKey);
      tasks.push({ key: thumbKey, url: absoluteFileUrl(thumbUrl, origin), size: null });
    }
  }
  return tasks;
}

export async function restoreBundle(bundlePath, opts = {}) {
  const emit = opts.onEvent || (() => {});
  const log = opts.log || ((m) => console.log(m));
  const logged = (m) => {
    log(m);
    emit({ ev: 'log', msg: m });
  };
  const o = {
    mongoUrl: opts.mongoUrl || process.env.LOCAL_MONGO_URL || 'mongodb://127.0.0.1:27017',
    dbName: opts.dbName || process.env.LOCAL_DB || null,
    uploadsDir: opts.uploadsDir || process.env.LOCAL_UPLOADS_DIR || './uploads',
    api: opts.api || process.env.IMCH_API_URL || null,
    token: opts.token || process.env.IMCH_BACKUP_TOKEN || null,
    pruneFiles: !!opts.pruneFiles,
    skipFiles: !!opts.skipFiles,
    wipe: !!opts.wipe,
    refreshSize: !!opts.refreshSize,
    statePath: opts.statePath || join(dirname(bundlePath), '.imch-sync-state.json'),
  };

  const st = await stat(bundlePath);
  logged(`▪ باندل: ${bundlePath} (${mb(st.size)})`);

  // ── ۱) manifest (اولین ورودی آرشیو) ──
  const manifest = await readManifest(bundlePath);
  if (!manifest || manifest.format !== 'imch-backup') {
    throw new Error('این فایل باندل بک‌آپ آیمچ نیست (manifest پیدا نشد).');
  }
  const dbName = o.dbName || manifest.database;
  const collByName = new Map();
  for (const c of manifest.collections) collByName.set(safeFile(c.name), c);
  const collByFile = new Map(manifest.collections.map((c) => [safeFile(c.name), c.name]));
  const collTotal = manifest.collections.filter((c) => c.type === 'collection').length;
  emit({
    ev: 'manifest',
    manifest: {
      database: manifest.database,
      since: manifest.since,
      snapshotAt: manifest.snapshotAt,
      full: manifest.since == null,
      collections: collTotal,
      docs: manifest.collections.reduce((s, c) => s + c.delta, 0),
    },
  });
  logged(
    `▪ دیتابیس مقصد: ${dbName} — باندل ${manifest.since ? 'افزایشی از ' + manifest.since.slice(0, 16).replace('T', ' ') : 'کامل (بار اول)'} — لحظهٔ اسنپ‌شات: ${manifest.snapshotAt.slice(0, 16).replace('T', ' ')}`,
  );

  const client = new MongoClient(o.mongoUrl, { serverSelectionTimeoutMS: 8000, maxPoolSize: 10 });
  await client.connect();
  const db = client.db(dbName);

  // وضعیت هر کالکشن برای گزارش + حذف مرده‌ها
  const idSets = new Map(); // collection → Map<idEJSON, {u,c}>
  const report = [];
  let upsertedTotal = 0;

  try {
    // ── ۱/۵) پاک‌سازی کامل (--wipe) — «فول ری‌استور»: دیتای قبلی حذف کامل ──
    if (o.wipe) {
      emit({ ev: 'phase', phase: 'wipe' });
      const all = await db.listCollections().toArray();
      const victims = all.filter((c) => !/^system\./.test(c.name) && c.type !== 'view');
      for (const c of victims) {
        await db.collection(c.name).drop().catch(() => {});
      }
      if (victims.length) logged(`  ${fa(victims.length)} کالکشن قدیمی دراپ شد (پاک‌سازی کامل)`);
    }

    // ── ۲) اعمال دلتا + جمع‌آوری ids + ایندکس‌ها ──
    const pendingBulk = new Map(); // collection → ops[]
    const BULK = 500;

    const flushBulk = async (coll) => {
      const ops = pendingBulk.get(coll);
      if (!ops || !ops.length) return;
      pendingBulk.set(coll, []);
      await db.collection(coll).bulkWrite(ops, { ordered: false });
      upsertedTotal += ops.length;
    };

    await walkTar(bundlePath, {
      async onStart(name) {
        // manifest دوباره نخوانده می‌شود
        if (name === 'manifest.json') return null;

        if (name.startsWith('docs/')) {
          const coll = collByFile.get(name.slice(5, -6));
          if (!coll) return null;
          return makeLineSink(async (line) => {
            const doc = EJSON.parse(line);
            const ops = pendingBulk.get(coll) ?? [];
            ops.push({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } });
            pendingBulk.set(coll, ops);
            if (ops.length >= BULK) await flushBulk(coll);
          });
        }

        if (name.startsWith('ids/')) {
          const coll = collByFile.get(name.slice(4, -4));
          if (!coll) return null;
          const set = idSets.get(coll) ?? new Map();
          idSets.set(coll, set);
          return makeLineSink(async (line) => {
            const tab1 = line.indexOf('\t');
            const tab2 = line.indexOf('\t', tab1 + 1);
            if (tab1 < 0) return;
            set.set(line.slice(0, tab1), {
              u: tab2 > 0 ? line.slice(tab1 + 1, tab2) : '-',
              c: tab2 > 0 ? line.slice(tab2 + 1) : '-',
            });
          });
        }

        // ایندکس‌ها در پیمایش دوم (applyIndexes) اعمال می‌شوند
        return null;
      },
      async onEnd(name) {
        if (name.startsWith('docs/')) {
          const coll = collByFile.get(name.slice(5, -6));
          if (coll) await flushBulk(coll);
        }
      },
    });
    await applyIndexes(bundlePath, db, collByFile);
    emit({ ev: 'phase', phase: 'prune' });

    // ── ۳) حذف اسناد مرده (هایی که روی سرور نیستند) ──
    logged('▪ حذف اسنادِ حذف‌شده روی سرور…');
    let collDone = 0;
    for (const [coll, set] of idSets) {
      const dead = [];
      const cursor = db.collection(coll).find({}, { projection: { _id: 1 }, batchSize: 2000 });
      for await (const d of cursor) {
        if (!set.has(EJSON.stringify(d._id))) dead.push(d._id);
      }
      for (let i = 0; i < dead.length; i += 1000) {
        await db.collection(coll).deleteMany({ _id: { $in: dead.slice(i, i + 1000) } });
      }
      const info = collByName.get(safeFile(coll));
      report.push({
        coll,
        server: info ? info.total : set.size,
        local: await db.collection(coll).countDocuments({}),
        upsert: set.size,
        dead: dead.length,
      });
      collDone++;
      emit({ ev: 'coll', name: coll, done: collDone, total: idSets.size, dead: dead.length, row: report[report.length - 1] });
      if (dead.length) logged(`  ${coll}: ${fa(dead.length)} سند مرده حذف شد`);
    }

    // ── ۴) خودترمیمی با سرور (اختیاری — دقیق‌ترین حالت) ──
    let healed = 0;
    if (o.api && o.token) {
      emit({ ev: 'phase', phase: 'heal' });
      logged('▪ خودترمیمی — مقایسهٔ مهر زمانی با سرور…');
      for (const [coll, set] of idSets) {
        const need = [];
        const cursor = db
          .collection(coll)
          .find({}, { projection: { _id: 1, updatedAt: 1, createdAt: 1 }, batchSize: 2000 });
        for await (const d of cursor) {
          const id = EJSON.stringify(d._id);
          const remote = set.get(id);
          if (!remote) continue; // مرده — مرحلهٔ ۳ حذفش کرد
          const lu = d.updatedAt instanceof Date ? String(d.updatedAt.getTime()) : '-';
          const lc = d.createdAt instanceof Date ? String(d.createdAt.getTime()) : '-';
          if (lu !== remote.u || lc !== remote.c) need.push(id);
        }
        for (let i = 0; i < need.length; i += 500) {
          const docs = await apiPost(o, '/admin/backup/fetchDocs', {
            collection: coll,
            ids: need.slice(i, i + 500),
          });
          if (!docs?.docs?.length) continue;
          const ops = docs.docs.map((s) => {
            const doc = EJSON.parse(s);
            return { replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } };
          });
          await db.collection(coll).bulkWrite(ops, { ordered: false });
          healed += ops.length;
        }
        if (need.length) logged(`  ${coll}: ${fa(need.length)} سند تازه گرفته شد`);
      }
    }

    // ── ۵) تصاویر — فایل‌های غایب از CDN دانلود می‌شوند ──
    let filesDone = 0;
    let filesErr = 0;
    const liveKeys = new Set();
    if (!o.skipFiles) {
      emit({ ev: 'phase', phase: 'files' });
      logged('▪ همگام‌سازی تصاویر/فایل‌ها از جدول File…');
      const rows = await db
        .collection('File')
        .find(
          {},
          {
            // نام‌های واقعی در مونگو snake_case است (Prisma @map) — املای
            // camelCase قبلی هیچ فیلدی برنمی‌گرداند ⇒ صفر تسک، «0 فایل».
            projection: {
              storage_key: 1,
              thumb_storage_key: 1,
              url: 1,
              thumb_url: 1,
              size: 1,
              // بیمه: اگر روزی املای camelCase هم پیدا شد برداشته شود
              storageKey: 1,
              thumbStorageKey: 1,
              thumbUrl: 1,
            },
          },
        )
        .toArray();
      const tasks = collectFileTasks(rows, liveKeys, originOf(o.api));
      emit({ ev: 'files', done: 0, total: tasks.length, errors: 0 });
      const queue = [...tasks];
      const worker = async () => {
        for (;;) {
          const t = queue.shift();
          if (!t) return;
          const local = join(o.uploadsDir, t.key);
          try {
            const st2 = await stat(local).catch(() => null);
            if (st2 && (!o.refreshSize || t.size == null || st2.size === t.size)) {
              filesDone++;
              continue;
            }
            const res = await fetchWithRetry(t.url);
            await mkdir(dirname(local), { recursive: true });
            await writeFile(local, Buffer.from(await res.arrayBuffer()));
            filesDone++;
          } catch (e) {
            filesErr++;
          }
          if ((filesDone + filesErr) % 25 === 0) emit({ ev: 'files', done: filesDone, total: tasks.length, errors: filesErr });
        }
      };
      await Promise.all(Array.from({ length: 8 }, worker));
      emit({ ev: 'files', done: filesDone, total: tasks.length, errors: filesErr });
      logged(`  ${fa(filesDone)} از ${fa(tasks.length)} فایل آماده است${filesErr ? ` — ${fa(filesErr)} خطا` : ''}`);

      // فایل‌های یتیم (ربط به File زنده ندارند) — فقط با --prune-files
      if (o.pruneFiles) {
        let orphans = 0;
        const walk = async (d) => {
          for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
            const p = join(d, e.name);
            if (e.isDirectory()) await walk(p);
            else if (!liveKeys.has(relative(o.uploadsDir, p).split('\\').join('/'))) {
              await unlink(p).catch(() => {});
              orphans++;
            }
          }
        };
        await walk(o.uploadsDir);
        if (orphans) logged(`  ${fa(orphans)} فایل یتیم حذف شد`);
      }
    }

    // ── ۶) گزارش راستی‌آزمایی ──
    emit({ ev: 'phase', phase: 'report' });
    log('\n▪ راستی‌آزمایی (اسناد لوکال در برابر سرور):');
    let allOk = true;
    for (const r of report) {
      const ok = r.local === r.server;
      if (!ok) allOk = false;
      logged(`  ${ok ? '✅' : '⚠️ '} ${r.coll}: لوکال ${fa(r.local)} / سرور ${fa(r.server)} — دلتا ${fa(r.upsert)}${r.dead ? ` — مرده ${fa(r.dead)}` : ''}`);
    }

    // ── ۷) وضعیت برای باندل بعدی ──
    await mkdir(dirname(o.statePath), { recursive: true });
    await writeFile(
      o.statePath,
      JSON.stringify(
        {
          snapshotAt: manifest.snapshotAt,
          appliedAt: new Date().toISOString(),
          db: dbName,
          upserted: upsertedTotal,
          healed,
        },
        null,
        2,
      ),
      'utf8',
    );

    logged(
      `\n✅ اعمال باندل تمام شد — ${fa(upsertedTotal)} سند upsert${healed ? `، ${fa(healed)} التیام از سرور` : ''}${o.skipFiles ? '' : `، ${fa(filesDone)} فایل`}. وضعیت برای باندل بعدی: ${o.statePath}`,
    );
    const result = { ok: allOk, upserted: upsertedTotal, healed, filesDone, filesErr, report, wiped: o.wipe };
    emit({ ev: 'done', result });
    return result;
  } finally {
    await client.close().catch(() => {});
  }
}

// ─── فقط همگام‌سازی تصاویر (پنل لوکال — بدون باندل) ─────────────────────────

/** دکمهٔ «همگام‌سازی تصاویر» پنل لوکال: از جدول Fileِ موجود، فایل‌های غایب
 *  لوکال از URLهای عمومی دانلود می‌شوند (۸ موازی) + حذف یتیم‌ها با pruneFiles.
 *  بعد از اعمالِ هر باندلی هم قابل اجراست — فقط تصاویر را کامل می‌کند. */
export async function syncFilesOnly(opts = {}) {
  const emit = opts.onEvent || (() => {});
  const log = opts.log || ((m) => console.log(m));
  const logged = (m) => {
    log(m);
    emit({ ev: 'log', msg: m });
  };
  const o = {
    mongoUrl: opts.mongoUrl || process.env.LOCAL_MONGO_URL || 'mongodb://127.0.0.1:27017',
    dbName: opts.dbName || process.env.LOCAL_DB || null,
    uploadsDir: opts.uploadsDir || process.env.LOCAL_UPLOADS_DIR || './uploads',
    // (۳۰-۱۲) مبدأ دانلود URLهای نسبی — همان آدرس API سرور
    api: opts.api || process.env.IMCH_API_URL || null,
    pruneFiles: !!opts.pruneFiles,
    refreshSize: !!opts.refreshSize,
  };
  if (!o.dbName) throw new Error('نام دیتابیس مقصد لازم است (--db یا LOCAL_DB).');
  const client = new MongoClient(o.mongoUrl, { serverSelectionTimeoutMS: 8000, maxPoolSize: 10 });
  await client.connect();
  const db = client.db(o.dbName);
  try {
    emit({ ev: 'phase', phase: 'files' });
    logged('▪ همگام‌سازی تصاویر/فایل‌ها از جدول File…');
    const rows = await db
      .collection('File')
      .find(
        {},
        {
          // نام‌های واقعی در مونگو snake_case است (Prisma @map) — املای
          // camelCase قبلی هیچ فیلدی برنمی‌گرداند ⇒ صفر تسک، «0 فایل».
          projection: {
            storage_key: 1,
            thumb_storage_key: 1,
            url: 1,
            thumb_url: 1,
            size: 1,
            storageKey: 1,
            thumbStorageKey: 1,
            thumbUrl: 1,
          },
        },
      )
      .toArray();
    const liveKeys = new Set();
    const tasks = collectFileTasks(rows, liveKeys, originOf(o.api));
    let filesDone = 0;
    let filesErr = 0;
    emit({ ev: 'files', done: 0, total: tasks.length, errors: 0 });
    const queue = [...tasks];
    const worker = async () => {
      for (;;) {
        const t = queue.shift();
        if (!t) return;
        const local = join(o.uploadsDir, t.key);
        try {
          const st2 = await stat(local).catch(() => null);
          if (st2 && (!o.refreshSize || t.size == null || st2.size === t.size)) {
            filesDone++;
            continue;
          }
          const res = await fetchWithRetry(t.url);
          await mkdir(dirname(local), { recursive: true });
          await writeFile(local, Buffer.from(await res.arrayBuffer()));
          filesDone++;
        } catch (e) {
          filesErr++;
        }
        if ((filesDone + filesErr) % 25 === 0) emit({ ev: 'files', done: filesDone, total: tasks.length, errors: filesErr });
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    emit({ ev: 'files', done: filesDone, total: tasks.length, errors: filesErr });
    logged(`  ${fa(filesDone)} از ${fa(tasks.length)} فایل آماده است${filesErr ? ` — ${fa(filesErr)} خطا` : ''}`);
    let orphans = 0;
    if (o.pruneFiles) {
      const walk = async (d) => {
        for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
          const p = join(d, e.name);
          if (e.isDirectory()) await walk(p);
          else if (!liveKeys.has(relative(o.uploadsDir, p).split('\\').join('/'))) {
            await unlink(p).catch(() => {});
            orphans++;
          }
        }
      };
      await walk(o.uploadsDir);
      if (orphans) logged(`  ${fa(orphans)} فایل یتیم حذف شد`);
    }
    const result = { ok: filesErr === 0, upserted: 0, healed: 0, filesDone, filesErr, orphans, report: [] };
    logged(`\n✅ همگام‌سازی تصاویر تمام شد — ${fa(filesDone)} فایل${orphans ? `، ${fa(orphans)} یتیم حذف شد` : ''}`);
    emit({ ev: 'done', result });
    return result;
  } finally {
    await client.close().catch(() => {});
  }
}

// ─── manifest (ورودی اول آرشیو) ──────────────────────────────────────────────

/** خواندن manifest باندل — فقط ورودی اول آرشیو را می‌خواند (سبک و سریع).
 *  پنل لوکال بعد از آپلود برای نمایش خلاصهٔ باندل (کامل/افزایشی) صدا می‌زند. */
export async function readManifest(bundlePath) {
  let data = null;
  const ctx = { stop: false };
  const sink = (chunk) => {
    data = data ? Buffer.concat([data, chunk]) : chunk;
  };
  await walkTar(
    bundlePath,
    {
      async onStart(name) {
        if (name === 'manifest.json') return sink;
        ctx.stop = true; // فقط manifest لازم است
        return null;
      },
    },
    ctx,
  );
  if (!data) return null;
  try {
    return JSON.parse(data.toString('utf8'));
  } catch {
    return null;
  }
}

// ─── ایندکس‌ها (پیمایش دوم آرشیو) ────────────────────────────────────────────

async function applyIndexes(bundlePath, db, collByFile) {
  await walkTar(bundlePath, {
    async onStart(name) {
      if (!name.startsWith('indexes/')) return null;
      const coll = collByFile.get(name.slice(8, -5));
      if (!coll) return null;
      let bufC = Buffer.alloc(0);
      const sink = (chunk) => {
        bufC = Buffer.concat([bufC, chunk]);
      };
      sink.finalize = async () => {
        try {
          const indexes = JSON.parse(bufC.toString('utf8'));
          for (const ix of indexes) {
            if (!ix || ix.name === '_id_' || !ix.key) continue;
            const opts = { name: ix.name };
            if (ix.unique) opts.unique = true;
            if (ix.sparse) opts.sparse = true;
            if (ix.expireAfterSeconds != null) opts.expireAfterSeconds = ix.expireAfterSeconds;
            if (ix.partialFilterExpression) opts.partialFilterExpression = ix.partialFilterExpression;
            try {
              await db.collection(coll).createIndex(ix.key, opts);
            } catch {
              /* موجود/ناسازگار */
            }
          }
        } catch {
          /* skip */
        }
      };
      return sink;
    },
    async onEnd() {
      /* داده‌ها با sink.finalize خودشان اعمال می‌شوند */
    },
  });
}

// ─── fetch با retry + POST API ──────────────────────────────────────────────

async function fetchWithRetry(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}

async function apiPost(o, path, body) {
  const res = await fetch(`${o.api.replace(/\/$/, '')}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-backup-token': o.token },
    body: JSON.stringify(body ?? {}),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j?.status) {
    throw new Error(j?.message || `خطای سرور (${res.status}) — ${path}`);
  }
  return j.data;
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const out = { positional: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        out.flags[key] = next;
        i++;
      } else out.flags[key] = true;
    } else out.positional.push(a);
  }
  return out;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const filesOnly = !!args.flags['files-only'];
  const bundle = args.positional[0] || process.env.IMCH_BUNDLE;
  if (!bundle && !filesOnly) {
    console.error('استفاده: node scripts/backup-restore.mjs <bundle.tar.gz> [گزینه‌ها]');
    console.error('گزینه‌ها: --mongo --db --uploads --api --token --prune-files --skip-files --wipe --files-only --refresh-size');
    process.exit(1);
  }
  const common = {
    mongoUrl: typeof args.flags.mongo === 'string' ? args.flags.mongo : undefined,
    dbName: typeof args.flags.db === 'string' ? args.flags.db : undefined,
    uploadsDir: typeof args.flags.uploads === 'string' ? args.flags.uploads : undefined,
    pruneFiles: !!args.flags['prune-files'],
    refreshSize: !!args.flags['refresh-size'],
  };
  const run = filesOnly
    ? syncFilesOnly(common)
    : restoreBundle(bundle, {
        ...common,
        api: typeof args.flags.api === 'string' ? args.flags.api : undefined,
        token: typeof args.flags.token === 'string' ? args.flags.token : undefined,
        skipFiles: !!args.flags['skip-files'],
        wipe: !!args.flags.wipe,
      });
  run.catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
}
