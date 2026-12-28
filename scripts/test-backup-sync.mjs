#!/usr/bin/env node
/**
 * تست انتها-به-انتهای بک‌آپ افزایشی (۲۸-۱۲ عصر) — بدون سرور واقعی:
 *  ۱) مونگوی درون‌حافظه‌ای «سرور» + seed سه کالکشن (با/بدون updatedAt،
 *     _id عددی و ObjectId، فایل‌ها)
 *  ۲) سرویس واقعی (dist) باندل کامل می‌سازد → tar استاندارد با tar سیستمی
 *     باز می‌شود (سازگاری قالب) → restore روی مونگوی «لوکال» دوم
 *  ۳) تغییرات روی سرور (درج/ویرایش/حذف) → باندل افزایشی با since → restore
 *     → معادل‌سازی دقیق شامل حذف مرده‌ها + ایندکس‌ها
 *  ۴) فایل: جدول File سینک می‌شود و بایت‌ها از URL (سرور http محلی) می‌آیند
 *
 * اجرا: npm run build && npm run test:backup
 */

import { spawnSync } from 'node:child_process';
import { mkdir, rm, readFile, writeFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { MongoClient, BSON } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

const EJSON = BSON.EJSON;
const ROOT = process.cwd();
const TMP = join(ROOT, '.tmp-backup-test');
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

// ─── راه‌اندازی ──────────────────────────────────────────────────────────────

process.env.BACKUP_DIR = join(TMP, 'bundles');
await rm(TMP, { recursive: true, force: true });
await mkdir(process.env.BACKUP_DIR, { recursive: true });

console.log('▪ بوت مونگوهای درون‌حافظه‌ای (سرور + لوکال)…');
const src = await MongoMemoryServer.create({ instance: { dbName: 'imach-test' } });
const dst = await MongoMemoryServer.create({ instance: { dbName: 'imach-test' } });
process.env.DATABASE_URL = src.getUri('imach-test');
const dstUri = dst.getUri('imach-test');
console.log(`  سرور: ${src.getUri('imach-test').slice(0, 40)}…  لوکال: ${dstUri.slice(0, 40)}…`);

// سرور فایل محلی — نقش CDN تصاویر را بازی می‌کند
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
const cdnPort = http.address().port;
const CDN = `http://127.0.0.1:${cdnPort}`;
console.log(`  CDN آزمایشی: ${CDN}`);

const c1 = new MongoClient(src.getUri('imach-test'));
await c1.connect();
const sdb = c1.db('imach-test');

// ─── seed ────────────────────────────────────────────────────────────────────

console.log('▪ seed سرور…');
const now = Date.now();
await sdb.collection('User').insertMany([
  { _id: new BSON.ObjectId(), name: 'ahmad', userName: 'abc12def', createdAt: new Date(now - 90_000), updatedAt: new Date(now - 90_000) },
  { _id: new BSON.ObjectId(), name: 'nasim', userName: 'xyz98wvu', createdAt: new Date(now - 80_000), updatedAt: new Date(now - 80_000) },
]);
await sdb.collection('User').createIndex({ userName: 1 }, { unique: true });
await sdb.collection('Product').insertMany([
  { _id: 101, productName: 'سیب', price: 120000, createdAt: new Date(now - 70_000) }, // بدون updatedAt
  { _id: 102, productName: 'پرتقال', price: 90000, createdAt: new Date(now - 60_000) },
]);
await sdb.collection('Counter').insertOne({ _id: 'product', seq: 102 }); // کوچک بی‌updatedAt → همیشه کامل
const imageBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8]);
fileBytes['products/2026/12/a1.png'] = imageBuf;
await sdb.collection('File').insertOne({
  _id: new BSON.ObjectId(),
  storageKey: 'products/2026/12/a1.png',
  url: `${CDN}/products/2026/12/a1.png`,
  size: imageBuf.length,
  createdAt: new Date(now - 50_000),
  updatedAt: new Date(now - 50_000),
});

// سرویس واقعی از dist
const mod = await import('../dist/admin/admin-backup/admin-backup-sync.service.js');
const SyncService = mod.AdminBackupSyncService ?? mod.default?.AdminBackupSyncService;
if (!SyncService) throw new Error('AdminBackupSyncService در dist پیدا نشد — اول npm run build');
const svc = new SyncService();

// ─── ۱) باندل کامل ──────────────────────────────────────────────────────────

console.log('\n▪ ۱) باندل کامل (since=null)…');
let { jobId } = await svc.prepare({ since: null });
let job;
for (let i = 0; i < 120; i++) {
  job = await svc.getPrepareJob(jobId);
  if (job.status !== 'running') break;
  await new Promise((r) => setTimeout(r, 250));
}
ok(job.status === 'done', `ساخت باندل کامل شد (${job.docsFound} سند دلتا)`);
ok(job.docsFound >= 6, 'همهٔ اسناد seed در دلتا آمدند');
const fullSnapshotAt = job.snapshotAt;

// سازگاری قالب با tar استاندارد
const bundles1 = await svc.listBundles();
const bundleFile = join(process.env.BACKUP_DIR, bundles1.items[0].file);
const tarList = spawnSync('tar', ['-tzf', bundleFile], { encoding: 'utf8' });
ok(tarList.status === 0 && tarList.stdout.includes('manifest.json') && tarList.stdout.includes('docs/User.jsonl'), 'tar استاندارد فایل‌ها را می‌بیند');
ok((await stat(bundleFile)).size > 0, `باندل ${ (await stat(bundleFile)).size } بایت`);

// ─── ۲) restore کامل روی «لوکال» ─────────────────────────────────────────────

console.log('\n▪ ۲) restore روی مونگوی لوکال…');
const restoreMod = await import('../scripts/backup-restore.mjs');
const uploadsDir = join(TMP, 'uploads');
const r1 = await restoreMod.restoreBundle(bundleFile, {
  mongoUrl: dstUri,
  uploadsDir,
  statePath: join(TMP, 'state.json'),
  log: () => {},
});
const c2 = new MongoClient(dstUri);
await c2.connect();
const ldb = c2.db('imach-test');
ok(await ldb.collection('User').countDocuments({}) === 2, 'User: ۲ سند');
ok(await ldb.collection('Product').countDocuments({}) === 2, 'Product: ۲ سند');
const lu = await ldb.collection('User').findOne({ name: 'ahmad' });
ok(!!lu && lu.userName === 'abc12def', 'فیلدها دقیق آمده‌اند');
ok((await ldb.collection('User').indexes()).some((ix) => ix.name === 'userName_1' && ix.unique), 'ایندکس unique بازسازی شد');
const localImg = join(uploadsDir, 'products/2026/12/a1.png');
const imgStat = await stat(localImg).catch(() => null);
ok(imgStat && imgStat.size === imageBuf.length, 'تصویر از CDN دانلود و در مسیر کلیدش نشست');
const state1 = JSON.parse(await readFile(join(TMP, 'state.json'), 'utf8'));
ok(state1.snapshotAt === fullSnapshotAt, 'state با snapshotAt باندل نوشته شد');

// ─── ۳) تغییرات روی سرور → باندل افزایشی ────────────────────────────────────

console.log('\n▪ ۳) درج/ویرایش/حذف روی سرور → باندل افزایشی…');
await new Promise((r) => setTimeout(r, 50)); // مهرهای زمانی جلو بروند
const t2 = Date.now();
await sdb.collection('User').insertOne({ _id: new BSON.ObjectId(), name: 'maryam', userName: 'mmm11nnn', createdAt: new Date(t2), updatedAt: new Date(t2) });
await sdb.collection('User').updateOne({ name: 'nasim' }, { $set: { name: 'nasim2', updatedAt: new Date(t2) } });
await sdb.collection('User').deleteOne({ name: 'ahmad' });
await sdb.collection('Product').updateOne({ _id: 101 }, { $set: { price: 130000, createdAt: new Date(t2) } }); // بی‌updatedAt — کوچک نیست ولی دو ردیف است → full include (سقف ۵۰۰۰)
fileBytes['products/2026/12/b2.png'] = Buffer.from([9, 9, 9, 9]);
await sdb.collection('File').insertOne({
  _id: new BSON.ObjectId(),
  storageKey: 'products/2026/12/b2.png',
  url: `${CDN}/products/2026/12/b2.png`,
  size: 4,
  createdAt: new Date(t2),
  updatedAt: new Date(t2),
});

({ jobId } = await svc.prepare({ since: state1.snapshotAt }));
for (let i = 0; i < 120; i++) {
  job = await svc.getPrepareJob(jobId);
  if (job.status !== 'running') break;
  await new Promise((r) => setTimeout(r, 250));
}
ok(job.status === 'done', 'باندل افزایشی ساخته شد');
// دلتا: maryam+nasim (User) + ۱ فایل جدید + Counter کامل + Product کامل (کوچک بی‌updatedAt) = ۶
// حذف ahmad سندِ دلتا ندارد — با prune مرحلهٔ restore حذف می‌شود
ok(job.docsFound === 6, `دلتا فقط تغییرات را گرفت (${job.docsFound} سند)`);

const bundles2 = await svc.listBundles();
const bundleFile2 = join(process.env.BACKUP_DIR, bundles2.items[0].file);
const r2 = await restoreMod.restoreBundle(bundleFile2, {
  mongoUrl: dstUri,
  uploadsDir,
  statePath: join(TMP, 'state.json'),
  log: () => {},
});

// معادل‌سازی دقیق
ok(await ldb.collection('User').countDocuments({}) === 2, 'User: درج maryam + حذف ahmad → ۲');
ok(!!(await ldb.collection('User').findOne({ name: 'nasim2' })), 'ویرایش nasim→nasim2 اعمال شد');
ok(!(await ldb.collection('User').findOne({ name: 'ahmad' })), 'ahmadِ حذف‌شده از لوکال پرید (prune)');
ok((await ldb.collection('Product').findOne({ _id: 101 })).price === 130000, 'ویرایش بی‌updatedAt (کوچک→کامل) اعمال شد');
ok((await stat(join(uploadsDir, 'products/2026/12/b2.png'))).size === 4, 'تصویر جدید دانلود شد');

// ─── ۴) توکن بک‌آپ ──────────────────────────────────────────────────────────

const tok = await svc.rotateBackupToken();
ok((await svc.isValidBackupToken(tok.token)) === true, 'توکن بک‌آپ معتبر');
ok((await svc.isValidBackupToken('wrong')) === false, 'توکن غلط رد شد');
ok((await svc.getBackupToken()).token === tok.token, 'getToken همان توکن را می‌دهد');

// ─── جمع‌بندی ───────────────────────────────────────────────────────────────

console.log(`\n━━ نتیجه: ${passed} پاس / ${failed} خطا ━━`);
await c1.close();
await c2.close();
await src.stop();
await dst.stop();
http.close();
if (failed === 0) {
  await rm(TMP, { recursive: true, force: true });
  console.log('ALL PASS');
  process.exit(0);
}
process.exit(1);
