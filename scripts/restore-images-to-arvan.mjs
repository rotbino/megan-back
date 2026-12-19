#!/usr/bin/env node
/**
 * مرحلهٔ آخر بازسازی تصاویر — نوشتن دوبارهٔ فایل‌ها «با همان کلیدهای قبلی»
 * در آبجکت‌استوریج (آروان یا هر S3 سازگار). بعد از بحران حذف بکت (۲۸-۰۹-۱۴۰۵).
 *
 * روی «سرور» اجرا می‌شود، آنجا که خروجی ZIP بازسازی‌شده باز شده است:
 *
 *   node scripts/restore-images-to-arvan.mjs --dir=./image-restoration --dry
 *   node scripts/restore-images-to-arvan.mjs --dir=./image-restoration
 *
 * کلیدها عیناً همان storage_keyهای داخل جدول Fileاند (اسکریپت بازسازی لوکال
 * همین ساختار را روی دیسک ساخته: users/<uid>/products/<pid>/gallery/…) — پس
 * **هیچ ردیفی از دیتابیس تغییر نمی‌کند** و همهٔ URLهای مرده به‌محض PUT زنده
 * می‌شوند. resume دارد: اجرای دوباره از روی HeadObject و state فایل رد می‌شود.
 *
 * پیش‌نیاز: بکت با «همان نام قبلی» (daymatfilles) و همان کلیدهای دسترسی در
 * پنل آروان ساخته شده باشد — وگرنه دامنهٔ عمومی عکس‌ها عوض می‌شود و باید
 * URLهای جدول File هم بازنویسی شوند (کار جدا).
 *
 * پرچم‌ها:
 *   --dir=PATH       فولدر بازسازی (پیش‌فرض ./image-restoration)
 *   --bucket=NAME    override نام بکت (پیش‌فرض ARVAN_BUCKET_NAME از .env)
 *   --endpoint=URL   override endpoint (پیش‌فرض ARVAN_ENDPOINT از .env)
 *   --dry            فقط شمارش — چیزی آپلود نمی‌شود
 *   --overwrite      حتی اگر آبجکت موجود بود دوباره بنویس (پیش‌فرض: رد)
 *   --verify         بعد از هر PUT یک GET عمومی بزن (کندتر؛ عین deploy قدیمی)
 *   --concurrency=N  هم‌زمانی (پیش‌فرض ۳)
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..');

// ── CLI ──
const argv = process.argv.slice(2);
const hasFlag = (n) => argv.includes(`--${n}`);
const optVal = (n) => {
  const hit = argv.find((a) => a.startsWith(`--${n}=`));
  return hit ? hit.split('=').slice(1).join('=') : undefined;
};

const DRY = hasFlag('dry');
const OVERWRITE = hasFlag('overwrite');
const VERIFY = hasFlag('verify');
const CONC = Math.max(1, Number(optVal('concurrency')) || 3);
const DIR = resolve(optVal('dir') || join(ROOT, 'image-restoration'));

// ── .env ──
function readEnvFile(path) {
  const map = {};
  if (!existsSync(path)) return map;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!(m[1] in map)) map[m[1]] = v;
  }
  return map;
}
const envMap = readEnvFile(join(ROOT, '.env'));

const envEnvFallback = (k) => envMap[k] || process.env[k] || '';
const BUCKET = optVal('bucket') || envEnvFallback('ARVAN_BUCKET_NAME');
const ENDPOINT = optVal('endpoint') || envEnvFallback('ARVAN_ENDPOINT');
const REGION = envEnvFallback('ARVAN_REGION') || 'ir-thr-at1';
const ACCESS_KEY = envEnvFallback('ARVAN_ACCESS_KEY');
const SECRET_KEY = envEnvFallback('ARVAN_SECRET_KEY');

const STATE_PATH = join(DIR, '.restore-state.json');

// ── جمع‌آوری فایل‌ها (بدون فایل‌های گزارش) ──
function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_') || entry.name.endsWith('.part')) continue;
    const p = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else if (entry.isFile()) yield p;
  }
}

const EXT_MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
};
const mimeOf = (key) => EXT_MIME[key.split('.').pop()?.toLowerCase()] || 'application/octet-stream';

async function main() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('  بازگرداندن تصاویر به آبجکت‌استوریج — همان کلیدها، بدون دست به دیتابیس');
  console.log(`  فولدر: ${DIR}${DRY ? '  [حالت خشک]' : ''}`);
  console.log('════════════════════════════════════════════════════════════════');

  if (!existsSync(DIR)) {
    console.error(`✗ فولدر پیدا نشد: ${DIR}`);
    process.exit(1);
  }
  const keys = [];
  for (const p of walk(DIR)) keys.push(relative(DIR, p).split(sep).join('/'));
  let bytes = 0;
  for (const k of keys) bytes += statSync(join(DIR, k)).size;
  console.log(`▸ ${keys.length} فایل، مجموع ${(bytes / 1024 / 1024).toFixed(1)}MB`);

  if (DRY) {
    console.log('[حالت خشک] چیزی آپلود نشد. بدون --dry شروع می‌کند.');
    return;
  }

  if (!BUCKET || !ENDPOINT || !ACCESS_KEY || !SECRET_KEY) {
    console.error('✗ تنظیمات S3 ناقص است: ARVAN_ENDPOINT / ARVAN_BUCKET_NAME / ARVAN_ACCESS_KEY / ARVAN_SECRET_KEY (در .env یا پرچم‌ها).');
    process.exit(1);
  }

  // آدرس عمومی برای verify — مثل deploy قدیمی (بکتِ subdomain یا path-style)
  const u = new URL(ENDPOINT);
  const bucketHosted = u.hostname.startsWith(`${BUCKET}.`);
  const publicBase = bucketHosted
    ? `${u.protocol}//${u.hostname}`.replace(/\/$/, '')
    : `${u.protocol}//${u.hostname}/${BUCKET}`.replace(/\/+$/, '');
  const apiEndpoint = bucketHosted ? `${u.protocol}//${u.hostname.slice(BUCKET.length + 1)}` : ENDPOINT;

  const s3 = new S3Client({
    endpoint: apiEndpoint,
    region: REGION,
    credentials: { accessKeyId: ACCESS_KEY, secretAccessKey: SECRET_KEY },
    forcePathStyle: true,
    requestHandler: { requestTimeout: 60_000, connectionTimeout: 10_000 },
    maxAttempts: 4,
  });

  const state = existsSync(STATE_PATH) ? JSON.parse(readFileSync(STATE_PATH, 'utf8')) : {};
  const todo = keys.filter((k) => OVERWRITE || !state[k]);
  console.log(`▸ ${todo.length} فایل برای آپلود (${keys.length - todo.length} از قبل انجام/موجود)`);
  if (!todo.length) {
    console.log('✓ کاری نمانده بود.');
    return;
  }

  let done = 0, fail = 0, skipped = 0;
  let queue = [...todo];

  async function worker() {
    while (queue.length) {
      const key = queue.shift();
      const abs = join(DIR, key);
      try {
        // موجود است؟ (اجرای مجدد بعد از شکست وسط کار)
        if (!OVERWRITE) {
          try {
            await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
            state[key] = { skipped: 'exists' };
            skipped++;
            continue;
          } catch {
            /* نیست — آپلود کن */
          }
        }
        const buf = readFileSync(abs);
        await s3.send(new PutObjectCommand({
          Bucket: BUCKET,
          Key: key,
          Body: buf,
          ContentType: mimeOf(key),
          ACL: 'public-read',
          CacheControl: 'public, max-age=31536000, immutable',
        }));
        if (VERIFY) {
          const res = await fetch(`${publicBase}/${key}`);
          if (!res.ok) throw new Error(`verify-fail HTTP ${res.status}`);
        }
        state[key] = { ok: true, bytes: buf.length };
        done++;
        if ((done + fail) % 25 === 0) console.log(`  … ${done + fail}/${todo.length} (آپلود: ${done})`);
      } catch (e) {
        fail++;
        console.log(`  ✗ ${key}: ${e.message}`);
      }
    }
  }

  const t0 = Date.now();
  // state را بعد از هر فایل آپدایت نکن (کند است) — هر ۵ ثانیه و در پایان
  const saver = setInterval(() => writeFileSync(STATE_PATH, JSON.stringify(state, null, 1)), 5_000);
  await Promise.all(Array.from({ length: Math.min(CONC, queue.length) }, worker));
  clearInterval(saver);
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 1));

  const dt = Math.round((Date.now() - t0) / 1000);
  console.log('\n══════════════════════════════════════════════════════════════');
  console.log(`✓ پایان در ${Math.floor(dt / 60)}دقیقه ${dt % 60}ثانیه — آپلود: ${done} | رد (موجود): ${skipped} | شکست: ${fail}`);
  if (fail > 0) console.log(`  شکست‌ها را با اجرای دوبارهٔ همین دستور امتحان کنید — از همان‌جا ادامه می‌یابد.`);
  console.log(`  حالا چند عکس را در خود سایت باز کنید (Ctrl+F5) — باید برگردند.`);
}

main().catch((e) => {
  console.error('✗ خطای کشنده:', e?.message || e);
  process.exit(1);
});
