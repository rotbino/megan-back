#!/usr/bin/env node
/**
 * گزینهٔ «سرو تصاویر از خود سرور پارس‌پک» — بعد از بحران حذف بکت آروان
 * (۲۸-۰۹-۱۴۰۵ / ۱۹-۱۲-۲۰۲۶).
 *
 * بعد از اینکه reimport-buskool-images.mjs فولدر image-restoration را روی
 * «همین سرور» ساخت، این اسکریپت سایت را بدون آروان بالا می‌آورد:
 *
 *   ۱) فایل‌های بازسازی‌شده را داخل UPLOAD_PATH (پیش‌فرض ./uploads) می‌گذارد —
 *      با hardlink (روی یک دیسک، صفر بایت فضا) و در غیر این صورت کپی؛
 *   ۲) URLهای جدول File را از آروانِ مرده به `${BASE}/uploads/<key>` بازنویسی
 *      می‌کند — فقط ردیف‌هایی که بایت‌شان واقعاً روی دیسک هست؛ بقیه دست نمی‌خورند.
 *      قبل از هر تغییر، مقدار قبلی url/thumb_url در یک فایل JSONL بکاپ می‌شود؛
 *   ۳) راهنمای چرخش STORAGE_DRIVER=local را چاپ می‌کند (بک‌اند فقط در حالت
 *      local فایل‌ها را از /uploads سرو می‌کند و آپلودهای تازه هم روی دیسک
 *      می‌نشینند — چون بکت آروان حذف شده، آپلود جدید به آروان الان خطا می‌دهد).
 *
 * این اسکریپت «مکمل» restore-images-to-arvan.mjs است، نه جایگزینش:
 *   • اگر تیکت آروان جواب بدهد و بکت برگردد → restore-images-to-arvan.mjs
 *   • اگر بی‌خیال آروان شوید (پیشنهاد ما) → همین اسکریپت
 * حتی اگر بعداً به آروان برگردید، با --revert URLها عیناً به حالت قبل برمی‌گردند.
 *
 * ── اجرا (روی سرور، داخل /var/www/megan-back) ──
 *   node scripts/switch-restored-to-local.mjs --dry
 *   node scripts/switch-restored-to-local.mjs --base=https://imach.ir
 *   node scripts/switch-restored-to-local.mjs --revert=image-restoration/_url-rewrite-backup-*.jsonl
 *
 * ── پرچم‌ها ──
 *   --dir=PATH     فولدر بازسازی (پیش‌فرض ./image-restoration)
 *   --base=URL     مبنا URL عمومی (پیش‌فرض PUBLIC_BASE_URL از .env؛ اگر نبود، الزامی)
 *   --move         به‌جای hardlink/کپی، جابه‌جا کن (وقتی دیسک تنگ است)
 *   --dry          فقط شمارش و پیش‌نمایش — چیزی تغییر نمی‌کند
 *   --yes          بدون تأیید دستی (برای اجرای غیرتعاملی)
 *   --revert=FILE  بازگرداندن URLها از فایل بکاپ JSONL
 */

import {
  appendFileSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { MongoClient, ObjectId } from 'mongodb';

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
const MOVE = hasFlag('move');
const YES = hasFlag('yes');
const REVERT = optVal('revert');
const DIR = resolve(optVal('dir') || join(ROOT, 'image-restoration'));

// ── .env (همان منطق بقیهٔ اسکریپت‌ها) ──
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
const envFallback = (k) => envMap[k] || process.env[k] || '';

const DB_URL =
  envMap.APP_PROFILE === 'local'
    ? envMap.LOCAL_DATABASE_URL || 'mongodb://127.0.0.1:27017/megan_local'
    : envMap.DATABASE_URL || process.env.DATABASE_URL || '';
const UPLOAD_PATH = resolve(ROOT, envFallback('UPLOAD_PATH') || './uploads');
const BASE = (optVal('base') || envFallback('PUBLIC_BASE_URL') || '').replace(/\/+$/, '');

// ── حالت برگرداندن URLها ──
async function revert() {
  const backup = resolve(REVERT);
  if (!existsSync(backup)) {
    console.error(`✗ فایل بکاپ پیدا نشد: ${backup}`);
    process.exit(1);
  }
  if (!/^mongodb(\+srv)?:\/\//.test(DB_URL)) {
    console.error('✗ DATABASE_URL معتبر نیست (.env).');
    process.exit(1);
  }
  const lines = readFileSync(backup, 'utf8').split('\n').filter((l) => l.trim());
  console.log(`▸ برگرداندن ${lines.length} URL از بکاپ…`);
  const client = new MongoClient(DB_URL, { serverSelectionTimeoutMS: 15_000 });
  await client.connect();
  const files = client.db().collection('File');
  let n = 0;
  for (const line of lines) {
    const rec = JSON.parse(line);
    await files.updateOne(
      { _id: new ObjectId(rec.id) },
      { $set: { url: rec.url, thumb_url: rec.thumb_url, updated_at: new Date() } },
    );
    n++;
    if (n % 500 === 0) console.log(`  … ${n}/${lines.length}`);
  }
  await client.close();
  console.log(`✓ ${n} ردیف برگشت.`);
  console.log('  فایل‌ها داخل uploads/ مانده‌اند (بی‌ضرر). اگر می‌خواهید به آروان');
  console.log('  برگردید: STORAGE_DRIVER=arvan در .env و pm2 restart megan-back.');
}

// ── جمع‌آوری فایل‌های بازسازی‌شده (بدون گزارش‌ها) ──
function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_') || entry.name.endsWith('.part')) continue;
    const p = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else if (entry.isFile()) yield p;
  }
}

async function main() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('  سرو تصاویر از خود سرور — بدون آروان، همان کلیدها روی دیسک');
  console.log(`  فولدر بازسازی: ${DIR}${DRY ? '  [حالت خشک]' : ''}`);
  console.log(`  مقصد فایل‌ها: ${UPLOAD_PATH}`);
  console.log('════════════════════════════════════════════════════════════════');

  if (REVERT) return revert();

  if (!existsSync(DIR)) {
    console.error(`✗ فولدر بازسازی پیدا نشد: ${DIR}`);
    console.error('  اول reimport-buskool-images.mjs را تمام کنید.');
    process.exit(1);
  }
  if (!/^mongodb(\+srv)?:\/\//.test(DB_URL)) {
    console.error('✗ DATABASE_URL معتبر نیست (باید mongodb:// یا mongodb+srv:// باشد).');
    process.exit(1);
  }
  if (!/^https?:\/\//.test(BASE)) {
    console.error('✗ مبنا URL عمومی مشخص نیست.');
    console.error('  --base=https://imach.ir بدهید، یا PUBLIC_BASE_URL=https://imach.ir را در .env بک‌اند بگذارید.');
    console.error('  (همین مقدار برای آپلودهای تازه در حالت local هم لازم است.)');
    process.exit(1);
  }

  // ── ۱) فهرست فایل‌ها + اتصال دیتابیس + تأیید — قبل از هر تغییری ──
  const rels = [];
  for (const p of walk(DIR)) rels.push(relative(DIR, p).split(sep).join('/'));

  const client = new MongoClient(DB_URL, { serverSelectionTimeoutMS: 15_000 });
  await client.connect();
  const files = client.db().collection('File');

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = join(DIR, `_url-rewrite-backup-${stamp}.jsonl`);
  if (!DRY && !YES) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ans = await rl.question(
      `\n⚠ قرار است ${rels.length} فایل داخل ${UPLOAD_PATH} قرار بگیرد و` +
        `\n  URLهای جدول File به ${BASE}/uploads/… بازنویسی شود.` +
        `\n  بکاپ URLهای قبلی: ${backupPath}` +
        `\n  ادامه می‌دهم؟ (y/N) `,
    );
    rl.close();
    if (!/^(y|yes)$/i.test(ans.trim())) {
      console.log('✗ لغو شد — هیچ چیزی تغییر نکرد.');
      await client.close();
      return;
    }
  }

  // ── ۲) فایل‌ها → uploads/ ──
  let placed = 0, linked = 0, copied = 0, moved = 0, alreadyThere = 0;
  if (!DRY) {
    for (const rel of rels) {
      const src = join(DIR, rel);
      const dst = join(UPLOAD_PATH, rel);
      if (existsSync(dst)) {
        alreadyThere++;
        continue;
      }
      mkdirSync(dirname(dst), { recursive: true });
      if (MOVE) {
        renameSync(src, dst);
        moved++;
      } else {
        try {
          linkSync(src, dst); // hardlink — صفر بایت اضافه روی یک دیسک
          linked++;
        } catch {
          cpSync(src, dst); // دیسک‌های جدا (EXDEV و…) — کپی
          copied++;
        }
      }
      placed++;
      if (placed % 500 === 0) console.log(`  … ${placed}/${rels.length} فایل جابه‌جا شد`);
    }
    console.log(
      `▸ فایل‌ها: ${rels.length} | تازه: ${placed} (hardlink: ${linked}${copied ? ` | کپی: ${copied}` : ''}${moved ? ` | جابه‌جایی: ${moved}` : ''}) | از قبل موجود: ${alreadyThere}`,
    );
  } else {
    console.log(`▸ [خشک] ${rels.length} فایل بازسازی‌شده در ${DIR} آماده است.`);
  }

  // ── ۳) بازنویسی URLهای جدول File — فقط ردیف‌هایی که بایت دارند ──
  let rewritten = 0, alreadyOk = 0, noBytes = 0, thumbMissing = 0, seen = 0;
  if (!DRY) appendFileSync(backupPath, ''); // ساخت فایل بکاپ

  for await (const doc of files.find({ storage_key: { $exists: true, $ne: null } })) {
    seen++;
    const mainOk = existsSync(join(UPLOAD_PATH, doc.storage_key));
    const thumbKey = doc.thumb_storage_key || null;
    const thumbOk = thumbKey ? existsSync(join(UPLOAD_PATH, thumbKey)) : null;

    if (!mainOk) {
      noBytes++;
      continue; // بایت‌ها را نداریم — URL آروانِ مرده دست‌نخورده می‌ماند
    }
    const newUrl = `${BASE}/uploads/${doc.storage_key}`;
    const newThumb = thumbOk ? `${BASE}/uploads/${thumbKey}` : null;
    if (thumbKey && !thumbOk) thumbMissing++;

    const urlChange = doc.url !== newUrl;
    const thumbChange = newThumb && doc.thumb_url !== newThumb;
    if (!urlChange && !thumbChange) {
      alreadyOk++;
      continue;
    }
    if (DRY) {
      rewritten++; // در خشک فقط بشمار
      continue;
    }
    appendFileSync(
      backupPath,
      JSON.stringify({ id: String(doc._id), url: doc.url, thumb_url: doc.thumb_url }) + '\n',
    );
    const set = { updated_at: new Date() };
    if (urlChange) set.url = newUrl;
    if (thumbChange) set.thumb_url = newThumb;
    await files.updateOne({ _id: doc._id }, { $set: set });
    rewritten++;
    if (rewritten % 500 === 0) console.log(`  … ${rewritten} ردیف بازنویسی شد (از ${seen} دیده‌شده)`);
  }
  await client.close();

  console.log('\n══════════════════════════════════════════════════════════════');
  console.log(`✓ ردیف‌های File: ${seen} بررسی شد`);
  console.log(`  بازنویسی‌شده: ${rewritten} | از قبل درست: ${alreadyOk} | بدون بایت روی دیسک: ${noBytes}`);
  if (thumbMissing) console.log(`  ⚠ ${thumbMissing} تامبنیل گم بود — main آن‌ها درست شد، تامبنیل نه.`);
  if (!DRY) {
    console.log(`  بکاپ URLهای قبلی: ${backupPath}`);
    console.log(`  برگرداندن: node scripts/switch-restored-to-local.mjs --revert=${backupPath}`);
  }
  console.log('\n▸ مرحلهٔ آخر — فعال‌کردن سرو لوکال (بک‌اند فقط با DRIVER=local فایل می‌دهد):');
  console.log('   1) در /var/www/megan-back/.env این دو خط را مطمئن/اضافه کنید:');
  console.log('        STORAGE_DRIVER=local');
  console.log(`        PUBLIC_BASE_URL=${BASE}`);
  console.log('   2) pm2 restart megan-back');
  console.log(`   3) تست: در مرورگر باز کنید  ${BASE}/uploads/` + (rels[0] || 'users/<uid>/products/<pid>/gallery/<file>.jpg'));
  console.log('   4) چند صفحه از سایت را Ctrl+F5 کنید — تصاویر باید برگردند.');
  console.log('\n▸ بعداً برای بکاپ لوکال: ZIP بزنید و دانلود کنید:');
  console.log('   tar czf image-restoration.tgz -C /var/www/megan-back image-restoration');
}

main().catch((e) => {
  console.error('✗ خطای کشنده:', e?.message || e);
  process.exit(1);
});
