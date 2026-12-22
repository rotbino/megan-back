#!/usr/bin/env node
/**
 * بنچمارک سرعت انتقال اطلس (۲۲-۱۲) — مقایسهٔ سریالیِ قدیمی vs موازیِ جدید.
 * محیط عین هارنس: مونگوی حافظه‌ای + سرور تصویر لوکال (تأخیر شبیه‌سازی‌شدهٔ
 * شبکهٔ واقعی: 150ms per GET) + تصاویر golden واقعی + واترمارک روشن.
 * خروجی: زمان کل، میانگین هر تصویر،吞吐 دانلود.
 */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GOLDEN_DIR = path.join(ROOT, 'python', 'image-editing', 'tests', 'golden-pair');
const UPLOAD_DIR = path.join(ROOT, 'scripts', 'atlas-bench-uploads');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// سرور تصویر با تأخیر 150ms — عین لتنسی باسکول/آروان از ایران
const IMG_PORT = 3790;
const NET_DELAY = Number(process.env.BENCH_NET_DELAY ?? 150);
let goldenA = null;

const imgServer = http.createServer(async (req, res) => {
  if (req.url === '/ping') { res.writeHead(200); return res.end('pong'); }
  await sleep(NET_DELAY); // لتنسی شبکه
  res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': String(goldenA.length) });
  res.end(goldenA);
});

async function seed(sdb, usersN, imgsPerUser) {
  const { ObjectId } = await import('mongodb');
  const users = [];
  const files = [];
  let pid = 900001;
  for (let i = 1; i <= usersN; i++) {
    const uid = new ObjectId(undefined);
    users.push({ _id: uid, user_name: `کاربر ${i}`, b_user_name: `user${i}` });
    for (let j = 0; j < imgsPerUser; j++) {
      const fid = `f${i}_${j}`;
      files.push({
        _id: fid,
        owner_id: uid,
        related_id: String(pid),
        related_model: 'Product',
        field_key: 'gallery',
        storage_key: `users/${uid}/products/${pid}/gallery/b${i}_${j}.jpg`,
        thumb_storage_key: `users/${uid}/products/${pid}/thumbs/b${i}_${j}.jpg`,
        url: `https://product-photos.ir/x/${fid}`,
        thumb_url: null,
        metadata: { originalUrl: `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, importedFrom: 'buskool' },
      });
      pid++;
    }
  }
  await sdb.collection('User').insertMany(users);
  await sdb.collection('File').insertMany(files);
  await sdb.collection('Category').insertOne({ _id: 'c1', name: 'x' });
  return { users, files };
}

async function main() {
  goldenA = await readFile(path.join(GOLDEN_DIR, '6af9ac07d6118900aef951a8.jpg'));
  const { rm, mkdir } = await import('node:fs/promises');
  await rm(UPLOAD_DIR, { recursive: true, force: true });
  await mkdir(UPLOAD_DIR, { recursive: true });
  await new Promise((r) => imgServer.listen(IMG_PORT, '127.0.0.1', r));

  const mem = await MongoMemoryServer.create();
  const base = mem.getUri().replace(/\/[^/]*$/, '/');
  process.env.DATABASE_URL = `${base}atlas_src`;
  process.env.PARS_MONGO_URL = base.replace(/\/$/, '');
  process.env.PARS_MONGO_DB = 'pars_dst';
  process.env.UPLOAD_PATH = UPLOAD_DIR;
  process.env.PUBLIC_BASE_URL = 'https://imach.ir';
  process.env.NET_PROBE_URL = `http://127.0.0.1:${IMG_PORT}/ping`;
  delete process.env.TRANSFER_WATERMARK_ENABLED;

  const { ObjectId } = await import('mongodb');
  const seedClient = new MongoClient(process.env.DATABASE_URL);
  await seedClient.connect();
  const sdb = seedClient.db();
  const USERS = 6, IMGS = 8; // 48 تصویر — 96 فایل روی دیسک (اصلی+تامب)
  const seeded = await seed(sdb, USERS, IMGS);
  console.log(`دیتای بنچمارک: ${USERS} کاربر × ${IMGS} تصویر = ${seeded.files.length} فایل؛ تأخیر شبکه ${NET_DELAY}ms/درخواست`);

  const { AtlasTransferService } = await import(path.join(ROOT, 'dist/admin/atlas-transfer/atlas-transfer.service.js'));
  const svc = new AtlasTransferService();
  const t0 = Date.now();
  const { jobId } = await svc.start({ limit: USERS, images: true });
  let job = null;
  for (;;) {
    job = svc.getJob(jobId);
    if (job && job.status !== 'running') break;
    await sleep(200);
  }
  const secs = (Date.now() - t0) / 1000;
  console.log(`زمان کل: ${secs.toFixed(1)}s — تصاویر: ${job.imagesDone} (شامل تامبنیل: ${job.imagesDone}) — کاربران: ${job.usersDone}`);
  console.log(`میانگین هر تصویر: ${(secs / job.imagesDone).toFixed(2)}s — سرعت: ${(job.imagesDone / secs).toFixed(2)} تصویر/ثانیه`);
  console.log(`وضعیت جاب: ${job.status}${job.imagesFailed ? ` — ناکام: ${job.imagesFailed}` : ''}`);
  if (job.status !== 'done') { console.log('خطا:', job.error); console.log(job.log.slice(-8).map((l) => l.msg).join('\n')); }

  await seedClient.close();
  imgServer.close();
  await mem.stop();
  process.exit(0);
}
main().catch((e) => { console.error('BENCH CRASH:', e); process.exit(1); });
