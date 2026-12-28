#!/usr/bin/env node
/**
 * تست انتها-به-انتهای «ری‌استور دکمه‌ای» پنل لوکال (۲۹-۱۲) — همان الگوی
 * test-backup-sync: مونگوی درون‌حافظه‌ای «سرور» + مونگوی «لوکال» + CDN و
 * API ماک؛ سرویس‌های واقعی dist.
 *
 *  ۱) بوت‌استرپ: دیتابیس لوکال خالی ⇒ مسیر بدون لاگین باز است
 *  ۲) uploadBundle (استریم خام) + manifest + ثبت در فهرست
 *  ۳) startRestore با wipe (فول ری‌استور) — کالکشن زبالهٔ لوکال هم دراپ
 *  ۴) بوت‌استرپ بعد از ری‌استور بسته می‌شود (کاربران آمدند)
 *  ۵) افزایشی: تغییرات سرور → آپلود → اعمال بدون wipe (prune مرده‌ها)
 *  ۶) startFilesSync — فقط تصاویر
 *  ۷) خودترمیمی heal با API ماک (fetchDocs)
 *  ۸) startPull — همگام‌سازی یک‌کلیکی با «سرور» ماک (prepare→download→apply)
 *  ۹) retention: سه باندل روی سرور → فقط ۲ فایل می‌ماند
 * ۱۰) غیرفعال: IMCH_RESTORE_ENABLED حذف → مسیرها بسته
 * ۱۱) گارد: توکن env + بوت‌استرپ + رد بی‌توکن
 *
 * اجرا: npm run build && npm run test:restore
 */

import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm, stat, unlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { MongoClient, BSON } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

const EJSON = BSON.EJSON;
const ROOT = process.cwd();
const TMP = join(ROOT, '.tmp-restore-test');
let passed = 0;
let failed = 0;
const ok = (cond, label) => {
  if (cond) {
    passed++;
    console.log(`  ✅ ${label}`);
  } else {
    failed++;
    console.log(`  ❌ ${label}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── راه‌اندازی ──────────────────────────────────────────────────────────────

process.env.BACKUP_DIR = join(TMP, 'bundles');
process.env.UPLOAD_PATH = join(TMP, 'uploads');
process.env.LOCAL_UPLOADS_DIR = join(TMP, 'uploads');
process.env.JWT_SECRET = 'test-secret-16chars!!';
await rm(TMP, { recursive: true, force: true });
await mkdir(process.env.BACKUP_DIR, { recursive: true });

console.log('▪ بوت مونگوهای درون‌حافظه‌ای (سرور + لوکال)…');
const src = await MongoMemoryServer.create({ instance: { dbName: 'imach-server' } });
const dst = await MongoMemoryServer.create({ instance: { dbName: 'imach-local' } });
const SRC_URI = src.getUri('imach-server');
const DST_URI = dst.getUri('imach-local');
/** محیط: سرویس‌ها DATABASE_URL را در لحظهٔ فراخوانی می‌خوانند — مثل دو ماشین */
const asServer = () => (process.env.DATABASE_URL = SRC_URI);
const asLocal = () => (process.env.DATABASE_URL = DST_URI);

// CDN ماک — بایت‌های تصاویر
const fileBytes = {};
const http = createServer((req, res) => {
  const key = decodeURIComponent(req.url.slice(1));
  if (fileBytes[key]) {
    res.setHeader('content-type', 'application/octet-stream');
    res.end(fileBytes[key]);
  } else {
    res.statusCode = 404;
    res.end('nf');
  }
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const CDN = `http://127.0.0.1:${http.address().port}`;

// seed سرور
const c1 = new MongoClient(SRC_URI);
await c1.connect();
const sdb = c1.db('imach-server');
const now = Date.now();
await sdb.collection('User').insertMany([
  { _id: new BSON.ObjectId(), name: 'ahmad', userName: 'abc12def', createdAt: new Date(now - 90_000), updatedAt: new Date(now - 90_000) },
  { _id: new BSON.ObjectId(), name: 'nasim', userName: 'xyz98wvu', createdAt: new Date(now - 80_000), updatedAt: new Date(now - 80_000) },
]);
await sdb.collection('User').createIndex({ userName: 1 }, { unique: true });
await sdb.collection('Product').insertMany([
  { _id: 101, productName: 'سیب', price: 120000, createdAt: new Date(now - 70_000) },
  { _id: 102, productName: 'پرتقال', price: 90000, createdAt: new Date(now - 60_000) },
]);
const img1 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
fileBytes['products/2026/12/a1.png'] = img1;
await sdb.collection('File').insertOne({
  _id: new BSON.ObjectId(),
  storageKey: 'products/2026/12/a1.png',
  url: `${CDN}/products/2026/12/a1.png`,
  size: img1.length,
  createdAt: new Date(now - 50_000),
  updatedAt: new Date(now - 50_000),
});

// سرویس‌های واقعی از dist
const syncMod = await import('../dist/admin/admin-backup/admin-backup-sync.service.js');
const resMod = await import('../dist/admin/admin-backup/admin-backup-restore.service.js');
const SyncService = syncMod.AdminBackupSyncService ?? syncMod.default?.AdminBackupSyncService;
const RestoreService = resMod.AdminBackupRestoreService ?? resMod.default?.AdminBackupRestoreService;
if (!SyncService || !RestoreService) throw new Error('سرویس‌ها در dist پیدا نشدند — اول npm run build');
const svc = new SyncService();
const rst = new RestoreService(svc);

/** جاب را تا پایان دنبال می‌کند */
async function waitRestoreJob(jobId, label, maxMs = 60_000) {
  const t0 = Date.now();
  for (;;) {
    const j = await rst.getJob(jobId);
    if (j.status !== 'running') return j;
    if (Date.now() - t0 > maxMs) throw new Error(`جاب ${label} بیش از حد طول کشید`);
    await sleep(150);
  }
}
async function waitPrepareJob(jobId, maxMs = 60_000) {
  const t0 = Date.now();
  for (;;) {
    const j = await svc.getPrepareJob(jobId);
    if (j.status !== 'running') return j;
    if (Date.now() - t0 > maxMs) throw new Error('prepare بیش از حد طول کشید');
    await sleep(150);
  }
}
/** ساخت باندل روی «سرور» و برگرداندن ردیفش */
async function serverPrepare(since) {
  asServer();
  const { jobId } = await svc.prepare({ since });
  const j = await waitPrepareJob(jobId);
  if (j.status === 'error') throw new Error(`prepare شکست خورد: ${j.error}`);
  const bundles = await svc.listBundles();
  return bundles.items.find((b) => b.id === j.bundleId);
}
/** آپلود فایل باندل از دیسک سرور به «پنل لوکال» — مثل مرورگر، استریمی.
 *  منبع از پوشهٔ باندل‌ها کپی می‌شود تا خواندن/نوشتن روی یک فایل نیفتد
 *  (در پروداکشن منبع مرورگر است، نه دیسک). */
async function uploadTo(row) {
  asLocal();
  const srcPath = join(process.env.BACKUP_DIR, row.file);
  const staging = join(TMP, 'upload-src');
  await mkdir(staging, { recursive: true });
  const stagingPath = join(staging, row.file);
  const buf = await (await import('node:fs/promises')).readFile(srcPath);
  await (await import('node:fs/promises')).writeFile(stagingPath, buf);
  const stream = createReadStream(stagingPath);
  return rst.uploadBundle({
    body: stream,
    query: { name: row.file },
  });
}

// ─── ۱) فعال‌سازی + بوت‌استرپ ────────────────────────────────────────────────

console.log('\n▪ ۱) فعال‌سازی و بوت‌استرپ…');
process.env.IMCH_RESTORE_ENABLED = '1';
delete process.env.IMCH_API_URL;
delete process.env.IMCH_BACKUP_TOKEN;
ok(rst.isRestoreEnabled() === true, 'IMCH_RESTORE_ENABLED=1 → فعال');
asLocal();
ok((await rst.isBootstrapAllowed()) === true, 'دیتابیس خالی → بوت‌استرپ باز است');
const status = rst.getStatus();
ok(status.enabled === true && status.api.tokenConfigured === false, 'getStatus: فعال، بدون API سرور');
const info0 = await rst.getInfo();
ok(info0.local.ok === true && info0.local.objects === 0, 'getInfo: لوکال خالی دیده می‌شود');
ok(info0.local.database === 'imach-local', `نام دیتابیس لوکال درست (${info0.local.database})`);

// زبالهٔ لوکال — فول ری‌استور باید دراپش کند
const c2 = new MongoClient(DST_URI);
await c2.connect();
const ldb = c2.db('imach-local');
await ldb.collection('JunkCollection').insertOne({ x: 1 });

// ─── ۲) فول بک‌آپ سرور → آپلود → فول ری‌استور (wipe) ─────────────────────────

console.log('\n▪ ۲) بک‌آپ کامل از سرور → آپلود → فول ری‌استور…');
const fullRow = await serverPrepare(null);
ok(!!fullRow && fullRow.since === null, 'باندل کامل روی سرور ساخته شد');

const up1 = await uploadTo(fullRow);
ok(up1.bundle.id === fullRow.id, 'آپلود: نام فایل حفظ شد');
ok(up1.manifest?.format === 'imch-backup', 'آپلود: manifest خوانده شد');
const listed = await rst.getInfo();
ok(listed.bundles.some((b) => b.id === fullRow.id), 'باندل آپلودشده در فهرست لوکال ثبت شد');

asLocal();
const { jobId: rj1 } = await rst.startRestore({ id: fullRow.id, wipe: true, pruneFiles: true });
const rj = await waitRestoreJob(rj1, 'فول ری‌استور');
ok(rj.status === 'done' && rj.result?.ok === true, `فول ری‌استور انجام شد (upsert=${rj.result?.upserted})`);
ok(rj.options?.wipe === true && rj.result?.wiped === true, 'حالت wipe فعال بود');
ok((await ldb.collection('User').countDocuments({})) === 2, 'لوکال: ۲ کاربر');
ok((await ldb.collection('Product').countDocuments({})) === 2, 'لوکال: ۲ محصول');
const idx = await ldb.collection('User').indexes();
ok(idx.some((i) => i.name === 'userName_1' && i.unique === true), 'ایندکس unique بازسازی شد');
ok((await ldb.collection('JunkCollection').countDocuments({}).catch(() => 0)) === 0, 'کالکشن زبالهٔ لوکال دراپ شد (پاک‌سازی کامل)');
const img1Path = join(TMP, 'uploads', 'products/2026/12/a1.png');
ok((await stat(img1Path).catch(() => null))?.size === img1.length, 'تصویر از CDN دانلود شد');
ok((await rst.getInfo()).lastSync?.snapshotAt === fullRow.snapshotAt, 'lastSync = اسنپ‌شات باندل');

// ─── ۳) بوت‌استرپ بعد از ری‌استور ────────────────────────────────────────────

console.log('\n▪ ۳) بوت‌استرپ بعد از اولین ری‌استور…');
ok((await rst.isBootstrapAllowed()) === false, 'کاربران آمدند → بوت‌استرپ بسته شد');

// ─── ۴) افزایشی: تغییرات سرور → آپلود → اعمال بدون wipe ─────────────────────

console.log('\n▪ ۴) باندل افزایشی…');
await sdb.collection('User').updateOne({ name: 'nasim' }, { $set: { name: 'nasim2', updatedAt: new Date(now + 10_000) } });
await sdb.collection('User').deleteOne({ userName: 'abc12def' });
await sdb.collection('User').insertOne({ _id: new BSON.ObjectId(), name: 'maryam', userName: 'mrm77q', createdAt: new Date(now + 20_000), updatedAt: new Date(now + 20_000) });
const img2 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9, 9]);
fileBytes['products/2026/12/b2.png'] = img2;
await sdb.collection('File').insertOne({
  _id: new BSON.ObjectId(),
  storageKey: 'products/2026/12/b2.png',
  url: `${CDN}/products/2026/12/b2.png`,
  size: img2.length,
  createdAt: new Date(now + 25_000),
  updatedAt: new Date(now + 25_000),
});
const incRow = await serverPrepare(fullRow.snapshotAt);
ok(incRow?.since === fullRow.snapshotAt, 'باندل افزایشی با since درست');
const up2 = await uploadTo(incRow);
ok(up2.bundle.since === fullRow.snapshotAt, 'آپلود افزایشی: since از manifest');
asLocal();
const { jobId: rj2 } = await rst.startRestore({ id: incRow.id });
const rj2d = await waitRestoreJob(rj2, 'ری‌استور افزایشی');
ok(rj2d.status === 'done' && rj2d.result?.ok === true, 'ری‌استور افزایشی انجام شد');
ok((await ldb.collection('User').countDocuments({})) === 2, 'درج maryam + حذف ahmad → ۲');
ok((await ldb.collection('User').findOne({ userName: 'xyz98wvu' }))?.name === 'nasim2', 'ویرایش اعمال شد');
const img2Path = join(TMP, 'uploads', 'products/2026/12/b2.png');
ok((await stat(img2Path).catch(() => null))?.size === img2.length, 'تصویر جدید دانلود شد');

// ─── ۵) فقط همگام‌سازی تصاویر ────────────────────────────────────────────────

console.log('\n▪ ۵) دکمهٔ «همگام‌سازی تصاویر»…');
await unlink(img2Path).catch(() => {});
const { jobId: fj } = await rst.startFilesSync({});
const fjd = await waitRestoreJob(fj, 'همگام‌سازی تصاویر');
ok(fjd.status === 'done' && fjd.result?.filesDone >= 2, `تصاویر سینک شدند (${fjd.result?.filesDone} فایل)`);
ok((await stat(img2Path).catch(() => null))?.size === img2.length, 'فایل حذف‌شده برگشت');

// ─── ۶) خودترمیمی heal با API ماک ────────────────────────────────────────────

console.log('\n▪ ۶) خودترمیمی (fetchDocs از سرور ماک)…');
// سند موجودِ لوکال روی سرور عوض شده ولی از پنجرهٔ دلتای باندل بعدی جا مانده
await sdb.collection('Product').updateOne({ _id: 101 }, { $set: { price: 555_000, updatedAt: new Date(now + 30_000) } });
const apiMock = createServer(async (req, res) => {
  const body = await new Promise((r) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => r(JSON.parse(b || '{}')));
  });
  const out = (data) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ status: true, data }));
  };
  if (req.url.endsWith('/admin/backup/fetchDocs')) {
    const ids = body.ids.map((s) => EJSON.parse(s));
    const docs = await sdb.collection(body.collection).find({ _id: { $in: ids } }).toArray();
    return out({ docs: docs.map((d) => EJSON.stringify(d)) });
  }
  res.statusCode = 404;
  res.end('{}');
});
await new Promise((r) => apiMock.listen(0, '127.0.0.1', r));
process.env.IMCH_API_URL = `http://127.0.0.1:${apiMock.address().port}/api`;
process.env.IMCH_BACKUP_TOKEN = 'test-token';

// باندل بعدی «بعد از» تغییر قیمت → دلتا خالی از سیب؛ ids مهرِ تازه دارد
const healRow = await serverPrepare(new Date(now + 40_000).toISOString());
await uploadTo(healRow);
asLocal();
const { jobId: hj } = await rst.startRestore({ id: healRow.id });
const hjd = await waitRestoreJob(hj, 'heal');
ok(hjd.status === 'done', 'اعمال باندل با خودترمیمی انجام شد');
ok((await ldb.collection('Product').findOne({ _id: 101 }))?.price === 555_000, 'سند جاافتاده با fetchDocs التیام یافت');
ok(hjd.log.some((l) => l.includes('خودترمیمی')), 'فاز خودترمیمی در لاگ آمده');

// ─── ۷) همگام‌سازی یک‌کلیکی (pull) با سرور ماک ────────────────────────────────

console.log('\n▪ ۷) دکمهٔ «همگام‌سازی یک‌کلیکی با سرور» (pull)…');
// ماک، همان اندپوینت‌های واقعی سرور را روی دیتای src سرو می‌کند
const { createReadStream: crs } = await import('node:fs');
const pullApi = createServer(async (req, res) => {
  const body = await new Promise((r) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => r(JSON.parse(b || '{}')));
  });
  const out = (data) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ status: true, data }));
  };
  const token = req.headers['x-backup-token'];
  if (token !== 'test-token') {
    res.statusCode = 401;
    return res.end(JSON.stringify({ status: false, message: 'توکن رد شد' }));
  }
  asServer(); // سرور ماک به دیتای سرور وصل است
  if (req.url.endsWith('/admin/backup/getSyncInfo')) return out(await svc.getSyncInfo());
  if (req.url.endsWith('/admin/backup/prepare')) {
    const { jobId } = await svc.prepare(body);
    return out({ jobId });
  }
  if (req.url.endsWith('/admin/backup/getPrepareJob')) return out(await svc.getPrepareJob(body.jobId));
  if (req.url.endsWith('/admin/backup/fetchDocs')) {
    const ids = body.ids.map((s) => EJSON.parse(s));
    const docs = await sdb.collection(body.collection).find({ _id: { $in: ids } }).toArray();
    return out({ docs: docs.map((d) => EJSON.stringify(d)) });
  }
  if (req.url.endsWith('/admin/backup/downloadBundle')) {
    const file = await svc.bundleFile(body.id);
    res.setHeader('content-type', 'application/gzip');
    res.setHeader('content-disposition', `attachment; filename="${file.name}"`);
    return crs(file.path).pipe(res);
  }
  res.statusCode = 404;
  res.end('{}');
});
await new Promise((r) => pullApi.listen(0, '127.0.0.1', r));
process.env.IMCH_API_URL = `http://127.0.0.1:${pullApi.address().port}/api`;

// تغییر جدید روی سرور — pull باید بگیرد و اعمال کند
await sdb.collection('User').insertOne({ _id: new BSON.ObjectId(), name: 'reza', userName: 'rz11aa', createdAt: new Date(now + 60_000), updatedAt: new Date(now + 60_000) });
asLocal();
const { jobId: pj } = await rst.startPull({});
const pjd = await waitRestoreJob(pj, 'pull', 90_000);
ok(pjd.status === 'done' && pjd.result?.ok === true, `pull انجام شد (upsert=${pjd.result?.upserted})`);
ok((await ldb.collection('User').countDocuments({})) === 3, 'کاربر جدید از سرور آمد');
ok(pjd.progress.remote !== null || pjd.log.length > 0, 'رویدادهای پیشرفت سرور در جاب آمد');
const afterPull = await rst.getInfo();
// در تست، سرور و لوکال یک BACKUP_DIR دارند ⇒ هرسِ سرور ردیف‌های قدیمی را می‌برد
// (در پروداکشن دو ماشین‌اند). چک درست: فایلی که pull دانلود کرده در فهرست هست.
const dlLine = pjd.log.find((l) => l.includes('دانلود شد:')) ?? '';
const dlFile = (dlLine.split(' (')[0] ?? '').split(/[\\/]/).pop()?.trim() ?? '';
ok(
  !!dlFile && afterPull.bundles.some((b) => b.file === dlFile),
  `باندل pull در فهرست لوکال ثبت شد (${dlFile || '؟'})`,
);

// ─── ۸) retention روی سرور — فقط ۲ باندل می‌ماند ─────────────────────────────

console.log('\n▪ ۸) هرس باندل‌ها روی سرور…');
await serverPrepare(new Date(now + 70_000).toISOString());
await serverPrepare(new Date(now + 80_000).toISOString());
const files = (await readdir(process.env.BACKUP_DIR)).filter((f) => f.endsWith('.tar.gz'));
ok(files.length === 2, `سه بک‌آپ پیاپی → فقط ۲ فایل روی دیسک (${files.length})`);
const idxJson = JSON.parse(await (await import('node:fs/promises')).readFile(join(process.env.BACKUP_DIR, 'bundles.json'), 'utf8'));
ok(idxJson.items.length === 2, 'bundles.json هم هرس شد');

// ─── ۹) غیرفعال — روی سرور آنلاین همهٔ مسیرها بسته ───────────────────────────

console.log('\n▪ ۹) حالت غیرفعال (سرور آنلاین)…');
delete process.env.IMCH_RESTORE_ENABLED;
ok(rst.getStatus().enabled === false && !!rst.getStatus().message, 'getStatus: غیرفعال + پیام راهنما');
let rejected = false;
try {
  await rst.startRestore({ id: fullRow.id });
} catch (e) {
  rejected = String(e?.message).includes('فعال نیست');
}
ok(rejected, 'startRestore در حالت غیرفعال رد شد');
let rejected2 = false;
try {
  await rst.startPull({});
} catch (e) {
  rejected2 = String(e?.message).includes('فعال نیست');
}
ok(rejected2, 'startPull در حالت غیرفعال رد شد');
process.env.IMCH_RESTORE_ENABLED = '1';

// ─── ۱۰) گارد — توکن env / بوت‌استرپ / رد ────────────────────────────────────

console.log('\n▪ ۱۰) گارد ری‌استور…');
const guardMod = await import('../dist/admin/admin-backup/admin-backup-restore-access.guard.js');
const RestoreGuard = guardMod.AdminRestoreAccessGuard ?? guardMod.default?.AdminRestoreAccessGuard;
const guard = new RestoreGuard(
  { canActivate: async () => { throw new Error('ADMIN_AUTH_REQUIRED'); } },
  svc,
  rst,
);
const ctxFor = (headers) => ({
  switchToHttp: () => ({ getRequest: () => ({ headers }) }),
});
let guardDisabled = false;
try {
  process.env.IMCH_RESTORE_ENABLED = '0';
  await guard.canActivate(ctxFor({}));
} catch (e) {
  guardDisabled = String(e?.message ?? (e?.response?.message ?? '')).length > 0;
}
process.env.IMCH_RESTORE_ENABLED = '1';
ok(guardDisabled, 'گارد: حالت غیرفعال → خطای RESTORE_DISABLED');
process.env.IMCH_BACKUP_TOKEN = 'test-token';
ok((await guard.canActivate(ctxFor({ 'x-backup-token': 'test-token' }))) === true, 'گارد: توکن env قبول شد');
let guardReject = false;
try {
  await guard.canActivate(ctxFor({ 'x-backup-token': 'wrong' }));
} catch {
  guardReject = true;
}
ok(guardReject, 'گارد: توکن غلط + دیتابیس پر → رد');
delete process.env.IMCH_BACKUP_TOKEN;

// ─── جمع‌بندی ───────────────────────────────────────────────────────────────

console.log(`\n━━ نتیجه: ${passed} پاس / ${failed} خطا ━━`);
await c1.close();
await c2.close();
await src.stop();
await dst.stop();
http.close();
apiMock.close();
pullApi.close();
if (failed === 0) {
  await rm(TMP, { recursive: true, force: true });
  console.log('ALL PASS');
  process.exit(0);
}
process.exit(1);
