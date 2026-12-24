#!/usr/bin/env node
/** دیباگ تست C — مهاجرت دیمت ایزوله با مونگوی حافظه */
import http from 'node:http';
import { readFile, rm, mkdir } from 'node:fs/promises';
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
const imgServer = http.createServer(async (req, res) => {
  if (req.url === '/ping') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end('pong');
  }
  res.writeHead(200, { 'content-type': 'image/jpeg' });
  res.end('x');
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
  process.env.PUBLIC_BASE_URL = 'https://imach.ir';
  process.env.NET_PROBE_URL = `http://127.0.0.1:${IMG_PORT}/ping`;
  process.env.DAYMAT_DB_NAME = 'daymat_online_db';

  const { AtlasTransferService } = await import(path.join(ROOT, 'dist/admin/atlas-transfer/atlas-transfer.service.js'));
  const seedClient = new MongoClient(process.env.DATABASE_URL);
  await seedClient.connect();
  const sdb = seedClient.db();
  // سراسری‌ها
  await sdb.collection('Category').insertOne({ _id: 2000, parent_id: null, category_name: 'زیورآلات', slug: 'zib' });
  const ddb = seedClient.db('daymat_online_db');
  const dmOwner = { _id: new ObjectId(), phone: '09350000001', fullName: 'مینا دیمیتی', gender: 'female', createdAt: new Date('2026-08-01') };
  await ddb.collection('User').insertOne(dmOwner);
  const dmBiz = { _id: new ObjectId(), ownerUserId: dmOwner._id, name: 'طلای دیمت' };
  await ddb.collection('Business').insertOne(dmBiz);
  const dmAd = { _id: new ObjectId(), businessId: dmBiz._id, createdByUserId: dmOwner._id, categoryId: '6a7ece2b4aa09a5768b7fb89', title: 'دستبند تست', productType: 'دستبند تست', unitBaseTitle: 'گرم', unitPrice: 2500000, minQuantity: 10, availableQuantity: 100, cityCode: 'DMC1', status: 'active', createdAt: new Date() };
  await ddb.collection('Ad').insertOne(dmAd);
  await ddb.collection('Location').insertOne({ _id: new ObjectId(), type: 'city', cityCode: 'DMC1', title: 'همدان' });

  const svc = new AtlasTransferService();
  console.log('▶ startDaymat…');
  const { jobId } = svc.startDaymat();
  let job = null;
  for (let i = 0; i < 100; i++) {
    job = svc.getJob(jobId);
    if (job && job.status !== 'running') break;
    await sleep(200);
  }
  console.log('status:', job?.status, '| error:', job?.error ?? 'none');
  for (const l of (job?.log ?? []).slice(-8)) console.log(' ', l.msg);
  const dstClient = new MongoClient(process.env.PARS_MONGO_URL);
  await dstClient.connect();
  const dst = dstClient.db('pars_dst');
  const u = await dst.collection('User').findOne({ 'd.source': 'daymat' });
  const p = await dst.collection('Product').findOne({ 'd.source': 'daymat' });
  console.log('user:', u ? u.user_name : 'NONE', '| product:', p ? p.product_name : 'NONE', '| cat:', p?.category_id, '/', p?.sub_category_id, '| city:', p?.city_id);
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
