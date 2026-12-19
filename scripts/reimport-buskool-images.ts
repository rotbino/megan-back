/**
 * بازسازی آرشیو تصاویرِ ایمپورت‌شده از باسکول — پس از حذف کامل بکت آروان
 * (بحران ۲۸-۰۹-۱۴۰۵ / ۱۹-۱۲-۲۰۲۶).
 *
 * چیزِ ازدست‌رفته فقط «بایت‌های آبجکت‌استوریج» بود؛ ردیف‌های جدول File زنده‌اند و
 * برای هر فایل، سرچشمهٔ تصویر (metadata.originalUrl = عکس باسکول/دیمت) ثبت
 * شده است. این اسکریپت همان ردیف‌ها را می‌خواند و تصویر را از سرچشمه دوباره
 * می‌سازد — عین همان پایپ‌لاین ایمپورت بک‌اند:
 *
 *   دانلود (هدر مرورگر، referer باسکول) → normalize
 *     → cleanPascalWatermark (همان موتور حذف واترمارک پاسکال — pascal-wm-clean)
 *     → انکود عین processFile بک‌اند:
 *          اصلی: rotate + ≤1200px + نشان ایمچ (فقط Product) + jpeg q84 پله‌ای تا ≤500KB
 *          تامبنیل: ≤500px + jpeg q78
 *     → ذخیرهٔ لوکال با «همان کلید آروان» (users/<uid>/products/<pid>/gallery/…)
 *
 * خروجی روی ماشین لوکال شما ذخیره می‌شود (فولدر image-restoration)؛ بعد از
 * اتمام، ZIP بزنید و به پارس‌پک بدهید — مرحلهٔ آخر (restore-images-to-arvan.mjs)
 * روی سرور همان کلیدها را دوباره در آبجکت‌استوریج می‌نویسد و بدون دست‌زدن به
 * دیتابیس، همهٔ URLهای مرده زنده می‌شوند.
 *
 * ── اجرا ──
 *   node scripts/reimport-buskool-images.mjs --dry     # فقط گزارش
 *   node scripts/reimport-buskool-images.mjs            # اجرای کامل (قطع شد؟ دوباره اجرا کن — ادامه می‌دهد)
 *   node scripts/reimport-buskool-images.mjs --selftest=/path/to/img.jpg   # تست موتور بدون دیتابیس
 *
 * ── پرچم‌ها ──
 *   --out=DIR          فولدر خروجی (پیش‌فرض: <ریپو>/image-restoration)
 *   --dry              بدون دانلود/نوشتن — فقط شمارش و گزارش
 *   --limit=N          حداکثر N گروه (آگهی/کاربر) در این اجرا
 *   --only=pid,pid     فقط این آگهی‌ها (id عددی باسکول/ایمچ)
 *   --concurrency=N    هم‌زمانی دانلود (پیش‌فرض ۴)
 *   --delay=MS         فاصلهٔ ادب بین شروع دو دانلود (پیش‌فرض ۵۰۰)
 *   --net-wait-min=M   حداکثر انتظار برای برگشت اینترنت، دقیقه (پیش‌فرض ۱۵)
 *   --no-wm            پاک‌سازی واترمارک باسکول خاموش
 *   --no-imach-wm      نشان ایمچ روی نسخهٔ بازسازی‌شده ننشین
 *   --selftest=PATH    تست پایپ‌لاین روی یک فایل تصویر لوکال (بدون DB)
 *
 * پیش‌نیاز: .env بک‌اند (DATABASE_URL آAtlas) + IP شما در Network Access آطلس
 * آزاد باشد. این اسکریپت فقط «می‌خواند» — هیچ ردیفی را تغییر نمی‌دهد.
 */

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';
import { cleanPascalWatermark } from '../src/importer/pascal-wm-clean';

// ── ثابت‌های پایپ‌لاین — عین src/uploads/uploads.service.ts ──────────────────
const MAIN_MAX_WIDTH = 1200;
const MAIN_MAX_BYTES = 500 * 1024;
const THUMB_MAX_WIDTH = 500;
const MAIN_QUALITY_STEPS = [78, 72, 66, 60, 54, 48];
const WM_TILE_W = 354;
const WM_TILE_H = 150;
const WM_OPACITY = 0.28;
const WM_ANGLE = -25;

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..');

// ── CLI ────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const hasFlag = (n: string) => argv.includes(`--${n}`);
const optVal = (n: string): string | undefined => {
  const hit = argv.find((a) => a.startsWith(`--${n}=`));
  return hit ? hit.split('=').slice(1).join('=') : undefined;
};

const DRY = hasFlag('dry');
const NO_BK_WM = hasFlag('no-wm');
const OUT_DIR = resolve(optVal('out') || join(ROOT, 'image-restoration'));
const LIMIT = Number(optVal('limit')) || 0;
const ONLY = (optVal('only') || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const CONC = Math.max(1, Number(optVal('concurrency')) || 4);
const DELAY_MS = Math.max(50, Number(optVal('delay')) || 500);
const NET_WAIT_MS = Math.max(1, Number(optVal('net-wait-min')) || 15) * 60_000;
const SELFTEST = optVal('selftest');

// ── .env (بدون وابستگی — همان منطق scripts/lib/profile.mjs) ────────────────
function readEnvFile(path: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!existsSync(path)) return map;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!(m[1] in map)) map[m[1]] = v;
  }
  return map;
}
const envMap = readEnvFile(join(ROOT, '.env'));
const DB_URL =
  envMap.APP_PROFILE === 'local'
    ? envMap.LOCAL_DATABASE_URL || 'mongodb://127.0.0.1:27017/megan_local'
    : envMap.DATABASE_URL || process.env.DATABASE_URL || '';
// نشان ایمچ — پیش‌فرض روشن مثل بک‌اند (WATERMARK_ENABLED)؛ فقط تصاویر Product
const IMACH_WM =
  !hasFlag('no-imach-wm') &&
  String(envMap.WATERMARK_ENABLED ?? process.env.WATERMARK_ENABLED ?? 'true').toLowerCase() !== 'false';

// ── ابزارها ────────────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const fmtMB = (b: number) => `${(b / 1024 / 1024).toFixed(1)}MB`;
const nowISO = () => new Date().toISOString();
const sharp0 = () => import('sharp').then((m) => m.default as any);

/** گیت نرخ سراسری — فاصلهٔ حداقلی بین «شروع» دو دانلود (عین کلاینت پاسکال) */
let lastStart = 0;
let gateQ: Promise<void> = Promise.resolve();
function rateGate(): Promise<void> {
  const prev = gateQ;
  let release!: () => void;
  gateQ = new Promise<void>((r) => (release = r));
  return prev.then(async () => {
    const wait = DELAY_MS - (Date.now() - lastStart);
    if (wait > 0) await sleep(wait);
    lastStart = Date.now();
    release();
  });
}

const BROWSER_HEADERS: Record<string, string> = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  referer: 'https://www.buskool.com/',
};

/** سنجش آنلاین‌بودن — با قطعی اینترنت صبر می‌کنیم تا وصل شود (تا NET_WAIT_MS) */
async function waitOnline(): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < NET_WAIT_MS) {
    try {
      const res = await fetch('https://www.buskool.com/robots.txt', {
        method: 'HEAD',
        signal: AbortSignal.timeout(8_000),
        headers: BROWSER_HEADERS,
      });
      if (res.ok || res.status < 500) return true;
    } catch {
      /* آفلاین — ادامهٔ انتظار */
    }
    process.stdout.write(`  ⏳ اینترنت قطع است — ${Math.round((Date.now() - t0) / 60_000)}/${NET_WAIT_MS / 60_000} دقیقه…\r`);
    await sleep(10_000);
  }
  return false;
}

/** دانلود یک تصویر — عین fetchImage ایمپورتر: هدر مرورگر، سقف ۸MB، صبر روی قطعی */
async function fetchImage(url: string): Promise<{ buf: Buffer; mime: string } | null> {
  let contentFails = 0;
  for (;;) {
    await rateGate();
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
        headers: BROWSER_HEADERS,
        redirect: 'follow',
      });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { content: res.status !== 429 && res.status !== 403 });
      const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!mime.startsWith('image/') && !mime.startsWith('binary/') && !mime.startsWith('application/octet-stream')) {
        throw Object.assign(new Error(`بدون عکس (mime=${mime || '?'})`), { content: true });
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > 8 * 1024 * 1024) {
        throw Object.assign(new Error('حجم نامعتبر'), { content: true });
      }
      return { buf, mime };
    } catch (err: any) {
      if (err?.content) {
        // مشکل خود فایل — دو تلاش کافی (عین ایمپورتر)
        if (++contentFails >= 2) return null;
        await sleep(700);
        continue;
      }
      // خطای شبکه — صبر تا وصل شدن اینترنت
      if (!(await waitOnline())) return null;
    }
  }
}

// ── لایهٔ نشان ایمچ — کپی watermarkLayer از uploads.service.ts ──────────────
let wmTileCache: Buffer | null = null;
async function watermarkTile(): Promise<Buffer> {
  wmTileCache ??= readFileSync(join(ROOT, 'assets', 'watermark-tile.png'));
  return wmTileCache;
}

async function watermarkLayer(w: number, h: number): Promise<Buffer | null> {
  if (w < 160 || h < 120) return null;
  try {
    const sharp = await sharp0();
    const tw = Math.max(140, Math.min(520, Math.round(w * 0.45)));
    const th = Math.round((tw * WM_TILE_H) / WM_TILE_W);
    const base = await sharp(await watermarkTile()).resize(tw, th).png().toBuffer();
    const fade = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}">` +
        `<rect width="100%" height="100%" fill="#000" fill-opacity="${WM_OPACITY}"/></svg>`,
    );
    const tile = await sharp(base).composite([{ input: fade, blend: 'dest-in' }]).png().toBuffer();
    const cx = Math.round(w / 2);
    const cy = Math.round(h / 2);
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
        `<image href="data:image/png;base64,${tile.toString('base64')}" x="${cx - Math.round(tw / 2)}" y="${cy - Math.round(th / 2)}" width="${tw}" height="${th}" transform="rotate(${WM_ANGLE} ${cx} ${cy})"/>` +
        `</svg>`,
    );
    return await sharp(svg).png().toBuffer();
  } catch {
    return null; // واترمارک بهترین‌حال است
  }
}

/** ابعاد خروجی resize «inside» بدون بزرگ‌سازی (احترام به EXIF orientation) */
function fittedSize(
  meta: { width?: number; height?: number; orientation?: number },
  maxW: number,
  maxH: number,
): { w: number; h: number } {
  const swap = (meta.orientation ?? 1) >= 5;
  const rw = (swap ? meta.height : meta.width) || maxW;
  const rh = (swap ? meta.width : meta.height) || maxH;
  const scale = Math.min(maxW / rw, maxH / rh, 1);
  return { w: Math.max(1, Math.round(rw * scale)), h: Math.max(1, Math.round(rh * scale)) };
}

// ── انکود عین processFile — فرمتِ خروجی را از پسوند خود کلید می‌گیریم ────────
type Fmt = 'jpeg' | 'png' | 'webp';
const fmtOfKey = (key: string): Fmt => {
  if (/\.png$/i.test(key)) return 'png';
  if (/\.webp$/i.test(key)) return 'webp';
  return 'jpeg';
};
const mimeOfFmt = (f: Fmt) => (f === 'png' ? 'image/png' : f === 'webp' ? 'image/webp' : 'image/jpeg');

async function encodeMain(buf: Buffer, fmt: Fmt, flatten: boolean, wm: Buffer | null): Promise<Buffer> {
  const sharp = await sharp0();
  const build = (quality: number | undefined) => {
    let p = sharp(buf).rotate().resize(MAIN_MAX_WIDTH, MAIN_MAX_WIDTH, { fit: 'inside', withoutEnlargement: true });
    if (flatten) p = p.flatten({ background: '#ffffff' });
    if (wm) p = p.composite([{ input: wm, left: 0, top: 0 }]);
    return p.toFormat(
      fmt,
      fmt === 'png'
        ? { compressionLevel: 9 }
        : fmt === 'webp'
          ? { quality: quality ?? 84 }
          : { quality: quality ?? 84, mozjpeg: true },
    );
  };
  let out = await build(undefined).toBuffer();
  if (fmt !== 'png' && out.length > MAIN_MAX_BYTES) {
    for (const q of MAIN_QUALITY_STEPS) {
      out = await build(q).toBuffer();
      if (out.length <= MAIN_MAX_BYTES) break;
    }
  }
  return out;
}

async function encodeThumb(buf: Buffer, flatten: boolean, wm: Buffer | null): Promise<Buffer> {
  const sharp = await sharp0();
  let p = sharp(buf)
    .rotate()
    .resize(THUMB_MAX_WIDTH, THUMB_MAX_WIDTH, { fit: 'inside', withoutEnlargement: true });
  if (flatten) p = p.flatten({ background: '#ffffff' });
  if (wm) p = p.composite([{ input: wm, left: 0, top: 0 }]);
  return p.toFormat('jpeg', { quality: 78, mozjpeg: true }).toBuffer(); // تامبنیل همیشه jpeg
}

/** نوشتن اتمیک — اول .part بعد rename؛ قطعی برق/اینترنت وسطِ نوشتن خراب نمی‌کند */
function atomicWrite(absPath: string, data: Buffer): void {
  mkdirSync(dirname(absPath), { recursive: true });
  const part = `${absPath}.part`;
  writeFileSync(part, data);
  renameSync(part, absPath);
}

// ── پایپ‌لاین کامل یک تصویر ─────────────────────────────────────────────────
interface BuiltImages {
  main: Buffer;
  thumb: Buffer | null;
  width: number;
  height: number;
  bkWm: 'removed' | 'not_found' | 'failed' | 'skipped';
  bkWmScore: number | null;
  imachWm: boolean;
}

async function buildImages(
  buf: Buffer,
  mimeIn: string,
  isBuskool: boolean,
  isProduct: boolean,
  keyExt: Fmt,
): Promise<BuiltImages> {
  const sharp = await sharp0();
  // normalize — عین ایمپورتر: فقط gif → png
  if (mimeIn === 'image/gif') {
    buf = await sharp(buf).png().toBuffer();
  }
  // پاک‌سازی واترمارک باسکول — فقط تصاویر آگهی، فقط سرچشمهٔ باسکول
  let bkWm: BuiltImages['bkWm'] = 'skipped';
  let bkWmScore: number | null = null;
  if (isBuskool && isProduct && !NO_BK_WM) {
    const wm = await cleanPascalWatermark(buf);
    bkWmScore = wm.score;
    bkWm = wm.status;
    if (wm.status === 'removed') buf = wm.buf;
  }
  const meta = await sharp(buf).metadata().catch(() => null);
  const w = meta?.width ?? 0;
  const h = meta?.height ?? 0;
  const hasAlpha = !!meta?.hasAlpha;
  const flatten = keyExt === 'jpeg' && hasAlpha;

  // نشان ایمچ — فقط Product (عین سیاست آپلود)
  const useImachWm = IMACH_WM && isProduct;
  const mainFit = fittedSize(meta ?? {}, MAIN_MAX_WIDTH, MAIN_MAX_WIDTH);
  const wmMain = useImachWm ? await watermarkLayer(mainFit.w, mainFit.h) : null;
  const thumbFit = fittedSize(meta ?? {}, THUMB_MAX_WIDTH, THUMB_MAX_WIDTH);
  const wmThumb = useImachWm ? await watermarkLayer(thumbFit.w, thumbFit.h) : null;

  const main = await encodeMain(buf, keyExt, flatten, wmMain);
  // تامبنیل همیشه jpeg — اسمش با .thumb.jpg در کلید ردیف مشخص است
  const thumb = await encodeThumb(buf, flatten, wmThumb);
  return { main, thumb, width: w, height: h, bkWm, bkWmScore, imachWm: !!wmMain };
}

// ── گزارش و پیشرفت ─────────────────────────────────────────────────────────
const PROGRESS_PATH = join(OUT_DIR, '_progress.json');
const FAILED_PATH = join(OUT_DIR, '_failed.jsonl');
const progress: any = { startedAt: nowISO(), updatedAt: nowISO(), groups: {}, stats: { done: 0, skipped: 0, failed: 0, bytes: 0 } };
let lastProgressWrite = 0;

function loadExistingProgress(): void {
  if (!existsSync(PROGRESS_PATH)) return;
  try {
    const old = JSON.parse(readFileSync(PROGRESS_PATH, 'utf8'));
    progress.groups = old.groups ?? {};
  } catch {
    /* گزارش قبلی خراب — از صفر */
  }
}

function writeProgress(force = false): void {
  if (!force && Date.now() - lastProgressWrite < 10_000) return;
  lastProgressWrite = Date.now();
  progress.updatedAt = nowISO();
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(PROGRESS_PATH, JSON.stringify(progress, null, 1));
}

function recordFailure(doc: any, reason: string): void {
  mkdirSync(OUT_DIR, { recursive: true });
  appendFileSync(
    FAILED_PATH,
    JSON.stringify({ at: nowISO(), id: doc._id, related: `${doc.related_model}:${doc.related_id}`, key: doc.storage_key, url: doc.metadata?.originalUrl, reason }) + '\n',
  );
}

// ── سلف‌تست: پایپ‌لاین بدون دیتابیس ─────────────────────────────────────────
async function selftest(): Promise<void> {
  const src = resolve(SELFTEST!);
  if (!existsSync(src)) {
    console.error(`✗ فایل سلف‌تست پیدا نشد: ${src}`);
    process.exit(1);
  }
  const key = `users/selftest/products/0/gallery/sample.jpg`;
  console.log(`▸ سلف‌تست پایپ‌لاین (بدون دیتابیس) — ورودی: ${src}`);
  console.log(`▸ پاک‌سازی واترمارک باسکول: ${NO_BK_WM ? 'خاموش' : 'روشن'} | نشان ایمچ: ${IMACH_WM ? 'روشن (فقط Product)' : 'خاموش'}`);
  const built = await buildImages(readFileSync(src), 'image/jpeg', true, true, 'jpeg');
  const outMain = join(OUT_DIR, key);
  atomicWrite(outMain, built.main);
  atomicWrite(join(OUT_DIR, `${key}.thumb.jpg`), built.thumb!);
  console.log(`  واترمارک باسکول: ${built.bkWm}${built.bkWmScore != null ? ` (score=${built.bkWmScore})` : ''}`);
  console.log(`  ابعاد: ${built.width}×${built.height} | نشان ایمچ: ${built.imachWm ? 'نشست' : 'ننشید'}`);
  console.log(`  اصلی: ${fmtMB(built.main.length)} → ${outMain}`);
  console.log(`  تامبنیل: ${fmtMB(built.thumb!.length)} → ${join(OUT_DIR, `${key}.thumb.jpg`)}`);
  console.log('✓ سلف‌تست کامل — موتور دانلود→پاک‌سازی→انکود سالم است.');
}

// ── بدنهٔ اصلی ─────────────────────────────────────────────────────────────
type Row = any;

async function main(): Promise<void> {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('  بازسازی تصاویر ایمپورت‌شده (باسکول/دیمت) — بعد از حذف بکت آروان');
  console.log(`  خروجی: ${OUT_DIR}${DRY ? '  [حالت خشک]' : ''}`);
  console.log(`  واترمارک باسکول: ${NO_BK_WM ? 'خاموش' : 'روشن'} | نشان ایمچ: ${IMACH_WM ? 'روشن' : 'خاموش'} | هم‌زمانی: ${CONC} | گیت نرخ: ${DELAY_MS}ms`);
  console.log('════════════════════════════════════════════════════════════════');

  if (SELFTEST) return selftest();

  if (!/^mongodb(\+srv)?:\/\//.test(DB_URL)) {
    console.error(
      '✗ DATABASE_URL معتبر پیدا نشد (باید با mongodb:// یا mongodb+srv:// شروع شود).' +
        ' .env بک‌اند (کنار این اسکریپت، در ریشهٔ ریپو) لازم است و' +
        ' در Network Access آطلس (cloud.mongodb.com) IP فعلی خودتان را اضافه کنید.',
    );
    process.exit(1);
  }

  const client = new MongoClient(DB_URL, { serverSelectionTimeoutMS: 15_000 });
  await client.connect();
  const files = client.db().collection<Row>('File');

  // چه چیزی بازسازی‌پذیر است؟ ردیفی که کلید آروان دارد «و» سرچشمهٔ خارجی دارد
  const restorable: Row[] = [];
  for await (const doc of files
    .find({ storage_key: { $exists: true, $ne: null }, 'metadata.originalUrl': { $exists: true, $ne: null } })
    .sort({ related_model: 1, related_id: 1, created_at: 1 })) {
    restorable.push(doc);
  }
  const unrecoverable = await files.countDocuments({
    storage_key: { $exists: true, $ne: null },
    $or: [{ 'metadata.originalUrl': { $exists: false } }, { 'metadata.originalUrl': null }],
  });

  // گروه‌بندی بر اساس آگهی/کاربر — پیشرفتِ هر آگهی جدا ثبت می‌شود
  interface Group {
    key: string;
    model: string;
    id: string;
    rows: Row[];
    name?: string;
    done: number;
    skipped: number;
    failed: number;
    status: 'pending' | 'active' | 'done' | 'partial' | 'failed';
  }
  const groups = new Map<string, Group>();
  for (const doc of restorable) {
    const gk = `${doc.related_model || '?'}:${doc.related_id || 'staged'}`;
    let g = groups.get(gk);
    if (!g) groups.set(gk, (g = { key: gk, model: doc.related_model || '?', id: String(doc.related_id || ''), rows: [], done: 0, skipped: 0, failed: 0, status: 'pending' }));
    g.rows.push(doc);
  }

  // نام آگهی‌ها برای گزارش خواناتر
  const pids = [...groups.values()].filter((g) => g.model === 'Product' && g.id).map((g) => Number(g.id)).filter((n) => Number.isFinite(n));
  if (pids.length) {
    try {
      const products = client.db().collection('Product');
      for await (const p of products.find({ _id: { $in: pids } }).project({ product_name: 1 })) {
        const g = groups.get(`Product:${p._id}`);
        if (g) g.name = p.product_name;
      }
    } catch {
      /* نام پیدا نشد — غیرمهم */
    }
  }

  // فیلترها
  let selected = [...groups.values()];
  if (ONLY.length) selected = selected.filter((g) => ONLY.includes(g.id));
  selected.sort((a, b) => (a.model === 'Product' ? 0 : 1) - (b.model === 'Product' ? 0 : 1) || Number(a.id || 0) - Number(b.id || 0));
  if (LIMIT > 0) selected = selected.slice(0, LIMIT);

  // گزارش شروع
  const bySource: Record<string, number> = {};
  let alreadyOnDisk = 0;
  let totalRows = 0;
  for (const g of selected) {
    for (const doc of g.rows) {
      totalRows++;
      const src = doc.metadata?.importedFrom || 'نامشخص';
      bySource[src] = (bySource[src] || 0) + 1;
      const mainPath = join(OUT_DIR, doc.storage_key);
      const thumbPath = doc.thumb_storage_key ? join(OUT_DIR, doc.thumb_storage_key) : null;
      if (existsSync(mainPath) && (!thumbPath || existsSync(thumbPath))) alreadyOnDisk++;
    }
  }
  console.log(`▸ ${selected.length} گروه (آگهی/کاربر) با ${totalRows} تصویر بازسازی‌پذیر`);
  for (const [src, n] of Object.entries(bySource)) console.log(`   – ${src}: ${n} فایل`);
  console.log(`▸ ${alreadyOnDisk} فایل از قبل روی دیسک هست — رد می‌شوند (ادامهٔ اجرای قبلی)`);
  console.log(`▸ ⚠ ${unrecoverable} فایلِ دارای کلید آروان «سرچشمهٔ خارجی ندارد» (آپلود مستقیم کاربران و قدیمی‌ها) — از این مسیر بازسازی نمی‌شوند.`);
  if (DRY) {
    console.log('\n[حالت خشک] دانلودی انجام نشد. برای شروع واقعی همین دستور را بدون --dry بزنید.');
    await client.close();
    return;
  }

  loadExistingProgress();
  mkdirSync(OUT_DIR, { recursive: true });

  // صف سراسری — Productها اول (مهم‌ترین‌ها)، بعد بقیه
  const queue: { doc: Row; group: Group }[] = [];
  for (const g of selected) for (const doc of g.rows) queue.push({ doc, group: g });
  let idx = 0;

  const bumpGroup = (g: Group): void => {
    const closed = g.done + g.skipped + g.failed;
    g.status = closed >= g.rows.length ? (g.failed ? (g.done + g.skipped ? 'partial' : 'failed') : 'done') : 'active';
    progress.groups[g.key] = {
      name: g.name || g.id,
      model: g.model,
      total: g.rows.length,
      done: g.done,
      skipped: g.skipped,
      failed: g.failed,
      status: g.status,
      updatedAt: nowISO(),
    };
  };

  async function worker(): Promise<void> {
    for (;;) {
      const i = idx++;
      if (i >= queue.length) return;
      const { doc, group } = queue[i];
      const mainKey: string = doc.storage_key;
      const thumbKey: string | null = doc.thumb_storage_key || null;
      const mainPath = join(OUT_DIR, mainKey);
      const thumbPath = thumbKey ? join(OUT_DIR, thumbKey) : null;

      // resume — وجود فایل = انجام‌شده
      if (existsSync(mainPath) && (!thumbPath || existsSync(thumbPath))) {
        group.skipped++;
        progress.stats.skipped++;
        bumpGroup(group);
        continue;
      }

      const url: string = doc.metadata.originalUrl;
      const isBuskool = doc.metadata?.importedFrom === 'buskool' || /buskool/i.test(url);
      const isProduct = doc.related_model === 'Product';
      try {
        const dl = await fetchImage(url);
        if (!dl) throw new Error('دانلود ناموفق (سرچشمه جواب نداد)');
        const fmt = fmtOfKey(mainKey);
        const built = await buildImages(dl.buf, dl.mime, isBuskool, isProduct, fmt);
        atomicWrite(mainPath, built.main);
        if (thumbPath) atomicWrite(thumbPath, built.thumb!);
        group.done++;
        progress.stats.done++;
        progress.stats.bytes += built.main.length + (built.thumb?.length ?? 0);
        const n = progress.stats.done + progress.stats.skipped;
        if (n % 10 === 0) {
          console.log(`  ✓ ${n}/${queue.length} | آخرین: ${group.name || group.id} → ${mainKey} (${built.bkWm === 'removed' ? 'واترمارک باسکول پاک شد' : built.bkWm === 'failed' ? '⚠ واترمارک پاک نشد' : 'بدون واترمارک'})`);
        }
      } catch (err: any) {
        group.failed++;
        progress.stats.failed++;
        recordFailure(doc, err?.message || String(err));
        console.log(`  ✗ ${mainKey}: ${err?.message || err}`);
      }
      bumpGroup(group);
      writeProgress();
    }
  }

  const t0 = Date.now();
  await Promise.all(Array.from({ length: Math.min(CONC, queue.length) }, worker));
  writeProgress(true);
  await client.close();

  // ── جمع‌بندی ──
  const dt = Math.round((Date.now() - t0) / 1000);
  const st = progress.stats;
  const gm = [...groups.values()].filter((g) => selected.includes(g));
  const groupsDone = gm.filter((g) => g.status === 'done').length;
  const groupsPartial = gm.filter((g) => g.status === 'partial' || g.status === 'failed').length;
  console.log('\n════════════════════════════════════════════════════════════');
  console.log(`✓ پایان در ${Math.floor(dt / 60)}دقیقه ${dt % 60}ثانیه`);
  console.log(`  ساخته‌شده: ${st.done} (${fmtMB(st.bytes)}) | از قبل موجود: ${st.skipped} | شکست: ${st.failed}`);
  console.log(`  گروه‌ها: ${groupsDone} کامل${groupsPartial ? ` | ${groupsPartial} ناقص (لیست در _failed.jsonl)` : ''}`);
  console.log(`  گزارش کامل: ${PROGRESS_PATH}`);
  if (st.failed > 0) console.log(`  شکست‌ها: ${FAILED_PATH} — دوباره اجرا کنید تا فقط همین‌ها دوباره امتحان شوند.`);
  if (st.done + st.skipped >= queue.length) {
    console.log('\n▸ مرحلهٔ بعد — قدم‌های ZIP و آپلود پارس‌پک:');
    console.log('  ویندوز : Compress-Archive -Path image-restoration\\users -DestinationPath images-backup.zip');
    console.log('  لینوکس : tar -caf images-backup.zip -C image-restoration users');
    console.log('  سپس ZIP را روی سرور ببرید و: node scripts/restore-images-to-arvan.mjs --dir=image-restoration');
  }
}

process.on('SIGINT', () => {
  writeProgress(true);
  console.log('\n⏸ متوقف شد — پیشرفت ذخیره شد. دوباره اجرا کنید؛ از همان‌جا ادامه می‌یابد.');
  process.exit(130);
});

main().catch((e) => {
  console.error('✗ خطای کشنده:', e?.message || e);
  process.exit(1);
});
