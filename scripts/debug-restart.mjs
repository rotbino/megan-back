#!/usr/bin/env node
/** دیباگ تست B — auto-resume بعد از restart، ایزوله */
import http from 'node:http';
import { rm, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ObjectId } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const UPLOAD_DIR = path.join(ROOT, 'scripts', 'atlas-test-uploads');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const IMG_PORT = 3789;
let goldenA = null;
// سرور تصویر — 403 برای همهٔ /img/403 (بک‌آف داخل سرویس)، عکس معمولی برای بقیه
const imgServer = http.createServer(async (req, res) => {
  const url = req.url || '/';
  if (url === '/ping') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end('pong');
  }
  if (url.startsWith('/img/403')) {
    res.writeHead(403, { 'content-type': 'text/plain' });
    return res.end('forbidden');
  }
  res.writeHead(200, { 'content-type': 'image/jpeg' });
  res.end(goldenA ?? Buffer.from('jpg'));
});

async function main() {
  await rm(UPLOAD_DIR, { recursive: true, force: true });
  await mkdir(UPLOAD_DIR, { recursive: true });
  await new Promise((r) => imgServer.listen(IMG_PORT, '127.0.0.1', r));

  const mem = await MongoMemoryServer.create();
  const base = mem.getUri().replace(/\/[^/]*$/, '/');
  process.env.DATABASE_URL = `${base}atlas_src`;
  process.env.PARS_MONGO_URL = base.replace(/\/$/, '');
  process.env.PARS_MONGO_DB = 'pars_dst';
  process.env.UPLOAD_PATH = UPLOAD_DIR;
  process.env.NET_PROBE_URL = `http://127.0.0.1:${IMG_PORT}/ping`;

  const { AtlasTransferService } = await import(path.join(ROOT, 'dist/admin/atlas-transfer/atlas-transfer.service.js'));
  const seedClient = new MongoClient(process.env.DATABASE_URL);
  await seedClient.connect();
  const sdb = seedClient.db();
  const dstClient = new MongoClient(process.env.PARS_MONGO_URL);
  await dstClient.connect();
  const ddb = dstClient.db('pars_dst');

  // سراسری‌ها
  await sdb.collection('Counter').insertOne({ _id: 'product', seq: 900000 });
  // کاربر تست با عکس 403 — جاب را کند نگه می‌دارد
  const newU = { _id: new ObjectId(), user_name: 'کاربر رستارت', b_user_name: 'restart-user', phone: '09120000999', avatar_url: '', created_at: new Date() };
  await sdb.collection('User').insertOne(newU);
  await sdb.collection('Product').insertOne({ _id: 777001, user_id: newU._id, product_name: 'آگهی کاربر رستارت', slug: 'p-777001', status: 'active', city_id: 11, created_at: new Date() });
  await sdb.collection('File').insertOne({
    _id: new ObjectId(),
    owner_id: newU._id,
    related_model: 'Product',
    related_id: '777001',
    field_key: 'gallery',
    storage_key: `users/${newU._id}/products/777001/gallery/r.jpg`,
    url: 'https://dead.example/x.jpg',
    metadata: { originalUrl: `http://127.0.0.1:${IMG_PORT}/img/403.jpg`, importedFrom: 'buskool' },
    created_at: new Date(),
  });
  // کاربر دوم — بدون عکس 403، سریع؛ svc1 به آن نمی‌رسد (عکس اول قفلش کرده)
  // → جاب svc2 باید همین را ادامه دهد
  const newU2 = { _id: new ObjectId(), user_name: 'کاربر رستارت ۲', b_user_name: 'restart-user2', phone: '09120000998', avatar_url: '', created_at: new Date() };
  await sdb.collection('User').insertOne(newU2);
  await sdb.collection('Product').insertOne({ _id: 777002, user_id: newU2._id, product_name: 'آگهی کاربر رستارت ۲', slug: 'p-777002', status: 'active', city_id: 11, created_at: new Date() });

  console.log('▶ start svc1 (limit=500)…');
  const svc = new AtlasTransferService();
  const { jobId } = await svc.start({ limit: 500, images: true });
  console.log('jobId svc1:', jobId);
  await sleep(700);
  const st1 = await ddb.collection('__atlasTransfer').findOne({ _id: '__jobState__' });
  console.log('job-state after 700ms:', JSON.stringify({ id: st1?.id, status: st1?.status, bootId: st1?.bootId?.slice(0, 8) }));

  console.log('▶ new process simulation — svc2.onModuleInit()…');
  const { AtlasTransferService: Svc2 } = await import(path.join(ROOT, 'dist/admin/atlas-transfer/atlas-transfer.service.js'));
  const svc2 = new Svc2();
  const origStart = (svc2.constructor.prototype || {}).start;
  // هوک: بعد از هر start لاگ بده
  const hookSvc = (svc, name) => {
    const s = Object.getOwnPropertyNames(Object.getPrototypeOf(svc));
    console.log(name, 'methods:', s.slice(0, 8).join(','));
  };
  hookSvc(svc2, 'svc2');
  await svc2.onModuleInit();
  await sleep(1500);
  console.log('svc2.current:', svc2.current ? { id: svc2.current.id.slice(0, 8), status: svc2.current.status } : 'NULL');
  if (svc2.current) {
    console.log('  log tail:');
    for (const l of svc2.current.log.slice(-6)) console.log('   ', l.msg.slice(0, 100));
  }
  const st2 = await ddb.collection('__atlasTransfer').findOne({ _id: '__jobState__' });
  console.log('job-state after svc2 init:', JSON.stringify({ id: st2?.id, status: st2?.status, isSameAsSvc1: st2?.id === jobId }));
  const j2 = svc2.getJob(String(st2?.id ?? svc2.current?.id ?? ''));
  console.log('svc2 job:', j2 ? { id: j2.id.slice(0, 8), status: j2.status } : 'NOT FOUND IN SVC2');

  console.log('▶ stop svc1 (شبیه مرگ پروسهٔ قدیمی)…');
  await svc.stop(jobId);

  // دنبال سند تا پایان
  let finalJob = null;
  for (let i = 0; i < 500; i++) {
    const st = await ddb.collection('__atlasTransfer').findOne({ _id: '__jobState__' });
    if (!st) {
      console.log('سند پاک شد — پایان طبیعی');
      break;
    }
    if (st.id !== jobId) {
      finalJob = svc2.getJob(String(st.id));
      if (finalJob && finalJob.status !== 'running') {
        console.log('final status:', finalJob.status);
        break;
      }
    }
    await sleep(300);
  }
  if (!finalJob) console.log('✗ NO NEW JOB FOUND');
  else {
    console.log('✔ final job log tail:');
    for (const l of finalJob.log.slice(-5)) console.log('  ', l.msg.slice(0, 90));
    const moved = await ddb.collection('User').findOne({ _id: newU._id });
    console.log('moved user:', !!moved, '| product:', !!(await ddb.collection('Product').findOne({ _id: 777001 })));
  }
  await seedClient.close();
  await dstClient.close();
  imgServer.close();
  await mem.stop();
  process.exit(0);
}

main().catch((e) => {
  console.error('CRASH:', e);
  process.exit(1);
});
