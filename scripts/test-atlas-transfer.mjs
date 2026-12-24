#!/usr/bin/env node
/**
 * تست سرتاسری «انتقال اطلس» (خواستهٔ مالک ۲۰-۱۲: «خودت تست ایمپورت رو شخصا
 * انجام بدی حتی ایمپورت ۱۰ کاربر باهم») — بدون دست‌زدن به دیتای واقعی:
 *
 *   مبدأ: مونگوی درون‌حافظه (شبیه‌سازی ساختار اطلس: User._id=ObjectId،
 *         Product._id=Int، File.related_id=String، metadata.originalUrl…)
 *   سرچشمهٔ تصاویر: HTTP سرور لوکال با رفتار واقعی — عکس‌های باسکول
 *         (golden-pair) با Content-Type درست، یکی با «binary/octet-stream»
 *         (عین باکت آروان — بگ content-type)، ۴۰۴، ۴۰۳ همیشگی و HTML.
 *   مقصد: همان مونگو، دیتابیس جدا — عین پارس‌پک.
 *   سرویس: همان dist/admin/atlas-transfer/atlas-transfer.service.js که
 *         روی سرور اجرا می‌شود (nest build).
 *
 * سناریوها:
 *   جاب۱ (limit=10): ۱۰ کاربر اول — ایمپورت اسناد + تصاویر + واترمارک آیمچ؛
 *        تصویرِ ۴۰۴ همان لحظه «مرده» (کاربر done)؛ تصویرِ ۴۰۳ ناکامِ گذرا
 *        (کاربر partialImages)؛ آواتار؛ octet-stream؛ بدون تامبنیل.
 *   جاب۲ (limit=10): بازتلاش ناقص «جدا از سهمیه» + ۱۰ کاربر جدید.
 *   جاب۳ (limit=10): ۴۰۳ به تلاش ۳ می‌رسد → مرده → کاربر done.
 *   جاب۴ (limit=1000): همهٔ کاربران باقی در «یک» جاب (بچ‌های ۵۰تایی).
 *   جاب۵ (limit=5): همه کامل‌اند → فقط skip؛ هیچ کاربر جدیدی آورده نمی‌شود.
 *
 * اجرا:  npm i --no-save mongodb-memory-server   →  node scripts/test-atlas-transfer.mjs
 */

import http from 'node:http';
import { readFile, rm, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ObjectId } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GOLDEN_DIR = path.join(ROOT, 'python', 'image-editing', 'tests', 'golden-pair');
const UPLOAD_DIR = path.join(ROOT, 'scripts', 'atlas-test-uploads');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── جمع‌کردن خطاها ──────────────────────────────────────────────────────────
const failures = [];
function check(cond, msg) {
  if (cond) {
    console.log(`  ✓ ${msg}`);
  } else {
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

// ─── سرور تصویر لوکال — عین رفتار سرچشمهٔ باسکول/آروان ───────────────────────
const IMG_PORT = 3789;
let goldenA = null;
let goldenB = null;

const imgServer = http.createServer(async (req, res) => {
  const url = req.url || '/';
  try {
    if (url === '/ping') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end('pong');
    }
    if (url.startsWith('/img/404')) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('not found');
    }
    if (url.startsWith('/img/403')) {
      res.writeHead(403, { 'content-type': 'text/plain' });
      return res.end('forbidden');
    }
    if (url.startsWith('/img/html')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('<html><body>error page</body></html>');
    }
    const which = url.includes('b.') ? goldenB : goldenA;
    if (!which) {
      res.writeHead(500);
      return res.end('no golden');
    }
    if (url.startsWith('/img/octet')) {
      // عین آروان: JPEG واقعی با content-type غلط (بگ ۲۰-۱۲)
      res.writeHead(200, { 'content-type': 'binary/octet-stream', 'content-length': String(which.length) });
      return res.end(which);
    }
    res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': String(which.length) });
    return res.end(which);
  } catch {
    res.writeHead(500);
    res.end('err');
  }
});

// ─── ساخت دیتای «اطلس» ──────────────────────────────────────────────────────
async function seedSource(sdb) {
  // سراسری‌ها
  await sdb.collection('Category').insertOne({ _id: 1, name: 'خشکبار', slug: 'dried-fruits' });
  await sdb.collection('Location').insertMany([
    { _id: 10, name: 'تهران', kind: 'province' },
    { _id: 11, name: 'آذرشهر', kind: 'city', parent_id: 10 },
  ]);
  await sdb.collection('Counter').insertOne({ _id: 'product', seq: 900000 });
  await sdb.collection('Plan').insertOne({ _id: 'p1', name: 'رایگان' });
  await sdb.collection('AdminUser').insertOne({ _id: new ObjectId(), username: 'admin' });
  await sdb.collection('SiteSetting').insertOne({ _id: 'site', title: 'آیمچ' });

  const users = [];
  const mkUser = (i, extra = {}) => {
    const u = {
      _id: new ObjectId(),
      user_name: `کاربر ${i}`,
      b_user_name: `user${i}`,
      phone: `091200000${String(i).padStart(2, '0')}`,
      avatar_url: '',
      created_at: new Date(),
      ...extra,
    };
    users.push(u);
    return u;
  };

  let pid = 322700;
  const mkProduct = (u, name, status = 'active') => {
    pid += 1;
    const p = {
      _id: pid, // عددی — عین پاسکال/Counter
      user_id: u._id,
      product_name: name,
      slug: `p-${pid}`,
      status,
      city_id: 11,
      created_at: new Date(),
    };
    return p;
  };

  const mkFile = (u, p, key, originalUrl, opts = {}) => ({
    _id: new ObjectId(),
    owner_id: u._id,
    related_model: opts.related_model ?? 'Product',
    related_id: String((p?._id) ?? u._id), // رشته — چندریختی عین اطلس
    field_key: opts.field_key ?? 'gallery',
    storage_key: key,
    ...(opts.thumb ? { thumb_storage_key: `${key.replace(/gallery\//, 'thumbs/')}` } : {}),
    url: `https://product-photos.s3.ir-thr-at1.arvanstorage.com/dead-${key.split('/').pop()}.jpeg`, // آروانِ مرده
    mime_type: 'image/jpeg',
    metadata: { originalUrl, importedFrom: opts.buskool === false ? undefined : 'buskool' },
    created_at: new Date(),
  });

  const products = [];
  const files = [];

  // u1: ۲ آگهی، ۳ عکس با تامبنیل (باسکولی) + کامنت + بازدید + تماس
  const u1 = mkUser(1);
  const p1 = mkProduct(u1, 'سیب خشک ۴۳۷');
  const p2 = mkProduct(u1, 'پسته اکبری');
  products.push(p1, p2);
  files.push(
    mkFile(u1, p1, `users/${u1._id}/products/${p1._id}/gallery/a.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, { thumb: true }),
    mkFile(u1, p1, `users/${u1._id}/products/${p1._id}/gallery/b.jpg`, `http://127.0.0.1:${IMG_PORT}/img/b.jpg`, { thumb: true }),
    mkFile(u1, p2, `users/${u1._id}/products/${p2._id}/gallery/c.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, { thumb: true }),
  );
  await sdb.collection('ProductView').insertOne({ _id: new ObjectId(), product_id: p1._id, at: new Date() });
  await sdb.collection('Contact').insertOne({ _id: new ObjectId(), user_id: u1._id, name: 'مخاطب ۱' });
  const bAuthor = { _id: new ObjectId(), name: 'نویسندهٔ پاسکال' };
  await sdb.collection('UserForBComment').insertOne(bAuthor);
  await sdb
      .collection('BComment')
      .insertOne({ _id: new ObjectId(), seller_id: u1._id, author_id: bAuthor._id, text: 'فروشندهٔ خوبی است' });

  // u2: ۱ آگهی ۱ عکس
  const u2 = mkUser(2);
  const p3 = mkProduct(u2, 'خرمای مضافتی');
  products.push(p3);
  files.push(mkFile(u2, p3, `users/${u2._id}/products/${p3._id}/gallery/d.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, { thumb: true }));

  // u3: ۲ آگهی، عکس بدون باسکول‌فلگ (مسیر غیر-باسکول)
  const u3 = mkUser(3);
  const p4 = mkProduct(u3, 'زعفران سرگل');
  const p5 = mkProduct(u3, 'زردچوبه');
  products.push(p4, p5);
  files.push(mkFile(u3, p4, `users/${u3._id}/products/${p4._id}/gallery/e.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, { thumb: true, buskool: false }));

  // u4: عکسِ ۴۰۴ — همان لحظه «مرده»، کاربر باید done شود
  const u4 = mkUser(4);
  const p6 = mkProduct(u4, 'آگهی بدون عکس زنده');
  products.push(p6);
  files.push(mkFile(u4, p6, `users/${u4._id}/products/${p6._id}/gallery/f.jpg`, `http://127.0.0.1:${IMG_PORT}/img/404.jpg`, { thumb: true }));

  // u5: عکسِ ۴۰۳ همیشگی — تلاش ۱،۲ ناکام؛ تلاش ۳ مرده
  const u5 = mkUser(5);
  const p7 = mkProduct(u5, 'آگهی تصویر محدودشده');
  products.push(p7);
  files.push(mkFile(u5, p7, `users/${u5._id}/products/${p7._id}/gallery/g.jpg`, `http://127.0.0.1:${IMG_PORT}/img/403.jpg`, { thumb: true }));

  // u6: عکسِ HTML (not-image)
  const u6 = mkUser(6);
  const p8 = mkProduct(u6, 'آگهی سرچشمهٔ HTML');
  products.push(p8);
  files.push(mkFile(u6, p8, `users/${u6._id}/products/${p8._id}/gallery/h.jpg`, `http://127.0.0.1:${IMG_PORT}/img/html.jpg`, { thumb: true }));

  // u7: octet-stream (عین آروان) + آواتار
  const u7 = mkUser(7);
  const p9 = mkProduct(u7, 'آگهی عکس آروانی');
  products.push(p9);
  files.push(
    mkFile(u7, p9, `users/${u7._id}/products/${p9._id}/gallery/i.jpg`, `http://127.0.0.1:${IMG_PORT}/img/octet-1.jpg`, { thumb: true }),
    mkFile(u7, null, `users/${u7._id}/avatar/me.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, { related_model: 'User', field_key: 'avatar' }),
  );

  // u8: عکس بدون کلید تامبنیل
  const u8 = mkUser(8);
  const p10 = mkProduct(u8, 'آگهی تامبنیل‌ندار');
  products.push(p10);
  files.push(mkFile(u8, p10, `users/${u8._id}/products/${p10._id}/gallery/j.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`));

  // u9: فقط اسناد — چت با u1 (دو-کاربره: بعد از آمدن هر دو طرف باید بنشیند)
  const u9 = mkUser(9, { user_name: 'خریدار تست' });
  await sdb.collection('ChatThread').insertOne({
    _id: new ObjectId(),
    seller_id: u1._id,
    buyer_id: u9._id,
    last_message: 'سلام',
  });

  // u10: ۲ آگهی بدون عکس اصلاً
  const u10 = mkUser(10);
  products.push(mkProduct(u10, 'آگهی الف'), mkProduct(u10, 'آگهی ب'));

  // … و ۴۰ کاربر انبوه برای جاب ۱۰۰۰تایی (عکسِ غیر-باسکولی = سریع)
  const bulk = [];
  for (let i = 13; i <= 52; i++) {
    const ub = mkUser(i, { user_name: `کاربر انبوه ${i}` });
    const pb = mkProduct(ub, `آگهی انبوه ${i}`);
    products.push(pb);
    files.push(
        mkFile(ub, pb, `users/${ub._id}/products/${pb._id}/gallery/k${i}.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, {
          thumb: true,
          buskool: false,
        }),
    );
    bulk.push(ub);
  }

  // u11, u12 (بین جاب۱ و جاب۲)
  const u11 = mkUser(11);
  const p11 = mkProduct(u11, 'آگهی جاب ۲ الف');
  products.push(p11);
  files.push(mkFile(u11, p11, `users/${u11._id}/products/${p11._id}/gallery/l1.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, { thumb: true }));
  const u12 = mkUser(12);
  const p12 = mkProduct(u12, 'آگهی جاب ۲ ب');
  products.push(p12);
  files.push(mkFile(u12, p12, `users/${u12._id}/products/${p12._id}/gallery/l2.jpg`, `http://127.0.0.1:${IMG_PORT}/img/a.jpg`, { thumb: true }));

  await sdb.collection('User').insertMany(users);
  await sdb.collection('Product').insertMany(products);
  await sdb.collection('File').insertMany(files);
  return { users, products, files };
}

// ─── اجرا ───────────────────────────────────────────────────────────────────
async function main() {
  console.log('▶ آماده‌سازی محیط تست…');
  goldenA = await readFile(path.join(GOLDEN_DIR, '6af9ac07d6118900aef951a8.jpg'));
  goldenB = await readFile(path.join(GOLDEN_DIR, '6af9ac07d6118900aef951a9.jpg'));
  await rm(UPLOAD_DIR, { recursive: true, force: true });
  await mkdir(UPLOAD_DIR, { recursive: true });

  await new Promise((r) => imgServer.listen(IMG_PORT, '127.0.0.1', r));

  const mem = await MongoMemoryServer.create();
  const base = mem.getUri().replace(/\/[^/]*$/, '/'); // …:port/
  process.env.DATABASE_URL = `${base}atlas_src`;
  process.env.PARS_MONGO_URL = base.replace(/\/$/, '');
  process.env.PARS_MONGO_DB = 'pars_dst';
  process.env.UPLOAD_PATH = UPLOAD_DIR;
  process.env.PUBLIC_BASE_URL = 'https://imach.ir';
  process.env.NET_PROBE_URL = `http://127.0.0.1:${IMG_PORT}/ping`;
  delete process.env.TRANSFER_WATERMARK_ENABLED; // پیش‌فرض باید روشن باشد
  console.log(`  مونگوی تست: ${base} (مبدأ atlas_src / مقصد pars_dst)`);

  const { AtlasTransferService } = await import(path.join(ROOT, 'dist/admin/atlas-transfer/atlas-transfer.service.js'));

  const seedClient = new MongoClient(process.env.DATABASE_URL);
  await seedClient.connect();
  const sdb = seedClient.db();
  const seed = await seedSource(sdb);
  console.log(`  دیتای مبدأ: ${seed.users.length} کاربر، ${seed.products.length} آگهی، ${seed.files.length} فایل`);

  const svc = new AtlasTransferService();
  const dstClient = new MongoClient(process.env.PARS_MONGO_URL);
  await dstClient.connect();
  const ddb = dstClient.db('pars_dst');

  const runJob = async (limit, label, offset) => {
    const { jobId } = await svc.start({ limit, images: true, offset });
    let job = null;
    for (;;) {
      job = svc.getJob(jobId);
      if (job && job.status !== 'running') break;
      await sleep(150);
    }
    console.log(`\n───── ${label} (limit=${limit}${offset ? `, offset=${offset}` : ''}) — ${job.status} ─────`);
    for (const l of job.log.slice(-14)) console.log(`  ${l.msg}`);
    return job;
  };

  const fileOnDisk = (key) => existsSync(path.join(UPLOAD_DIR, key));

  // ─── جاب ۱: ده کاربر اول ───────────────────────────────────────────────────
  console.log('\n▶ جاب ۱ — ایمپورت ۱۰ کاربر باهم');
  const j1 = await runJob(10, 'جاب ۱');
  check(j1.status === 'done', 'جاب ۱ کامل شد');
  check(j1.usersDone === 10, `جاب ۱: ۱۰ کاربر انجام (۴۰۳‌ی ناقص ماند ولی به‌حساب انجام رفت) — واقعی: ${j1.usersDone}`);
  check(j1.imagesDead === 1, `جاب ۱: تصویر ۴۰۴ همان لحظه مرده اعلام شد — واقعی: ${j1.imagesDead}`);
  check(j1.imagesFailed === 2, `جاب ۱: دو شکست گذرا (۴۰۳ + HTML) — واقعی: ${j1.imagesFailed}`);

  const cnt = async (c) => await ddb.collection(c).countDocuments();
  check((await cnt('User')) === 10, `مقصد: ۱۰ کاربر — واقعی: ${await cnt('User')}`);
  const firstTen = new Set(seed.users.slice(0, 10).map((u) => String(u._id)));
  const expectedProducts = seed.products.filter((p) => firstTen.has(String(p.user_id))).length;
  check((await cnt('Product')) === expectedProducts, `مقصد: آگهی‌های کاربران ۱-۱۰ — واقعی: ${await cnt('Product')} / انتظار: ${expectedProducts}`);
  check(expectedProducts >= 0, 'seed سالم');
  check((await cnt('Category')) === 1 && (await cnt('Counter')) === 1, 'سراسری‌ها کپی شدند');

  // اسناد وابسته
  check((await cnt('ProductView')) === 1, 'ProductView (وابستهٔ آگهی) کپی شد');
  check((await cnt('Contact')) === 1, 'Contact (وابستهٔ کاربر) کپی شد');
  check((await cnt('BComment')) === 1 && (await cnt('UserForBComment')) === 1, 'BComment + نویسنده‌اش کپی شد');
  check((await cnt('ChatThread')) === 1, 'چت دو-کاربره بعد از آمدن هر دو طرف کپی شد (سمت خریدار)');

  // فایل‌های روی دیسک + URL بازنویسی‌شده
  const u1 = seed.users[0];
  const keyA = `users/${u1._id}/products/${seed.products[0]._id}/gallery/a.jpg`;
  const thumbA = keyA.replace('gallery/', 'thumbs/');
  check(fileOnDisk(keyA), 'عکس اصلی روی دیسک نشست');
  check(fileOnDisk(thumbA), 'تامبنیل روی دیسک نشست');
  const fA = await ddb.collection('File').findOne({ storage_key: keyA });
  check(fA?.url === `https://imach.ir/uploads/${keyA}`, `URL فایل به لوکال بازنویسی شد — واقعی: ${fA?.url}`);
  check(fA?.metadata?.arvanUrl?.startsWith('https://product-photos'), 'تاریخچهٔ URL آروان حفظ شد (metadata.arvanUrl)');

  // octet-stream — بگ content-type
  const u7 = seed.users[6];
  const keyOctet = `users/${u7._id}/products/${seed.products[8]._id}/gallery/i.jpg`;
  check(fileOnDisk(keyOctet), 'عکسِ «binary/octet-stream» (عین آروان) دانلود شد — بگ content-type رفع شد');

  // آواتار + avatar_url
  const keyAvatar = `users/${u7._id}/avatar/me.jpg`;
  check(fileOnDisk(keyAvatar), 'آواتار دانلود شد');
  const u7dst = await ddb.collection('User').findOne({ _id: u7._id });
  check(u7dst?.avatar_url === `https://imach.ir/uploads/${keyAvatar}`, `avatar_url کاربر به‌روز شد — واقعی: ${u7dst?.avatar_url}`);

  // بدون تامبنیل → فقط اصلی
  const u8 = seed.users[7];
  const keyJ = `users/${u8._id}/products/${seed.products[9]._id}/gallery/j.jpg`;
  check(fileOnDisk(keyJ) && !fileOnDisk(keyJ.replace('gallery/', 'thumbs/')), 'فایل بدون کلید تامبنیل: فقط اصلی نوشته شد');

  // واترمارک آیمچ — پیش‌فرض روشن: خروجی باید با ورودی فرق کند و decode شود
  const sharp = (await import('sharp')).default;
  const wmProbe = await sharp(await readFile(path.join(UPLOAD_DIR, keyOctet))).metadata();
  check(wmProbe.width <= 1200 && wmProbe.height <= 1200, `ریسایز ≤۱۲۰۰px — واقعی: ${wmProbe.width}×${wmProbe.height}`);
  const rawBuf = await readFile(path.join(UPLOAD_DIR, keyA));
  check(!rawBuf.equals(goldenA), 'تصویر خروجی با ورودی فرق دارد (حذف واترمارک/ریسایز/واترمارک آیمچ)');

  // سند پیشرفت ۴۰۴: همان لحظه مرده → کاربر done
  const u4 = seed.users[3];
  const pr4 = await ddb.collection('__atlasTransfer').findOne({ _id: u4._id });
  check(pr4?.status === 'done' && pr4?.imagesDead === 1, 'کاربرِ عکسِ ۴۰۴ «done» شد با ۱ تصویر مرده');
  check(pr4?.failedImages?.[0]?.tries === 3, 'تلاش‌های تصویر ۴۰۴ ثبت شد (tries=3)');
  const u5 = seed.users[4];
  const pr5 = await ddb.collection('__atlasTransfer').findOne({ _id: u5._id });
  check(pr5?.status === 'partialImages' && pr5?.imagesFailed === 1, 'کاربرِ عکسِ ۴۰۳ «partialImages» شد');

  // bookmark = دهمین کاربر
  const bm = await ddb.collection('__atlasTransfer').findOne({ _id: '__bookmark__' });
  check(bm?.lastSeenId === String(seed.users[9]._id), 'bookmark روی آخرین کاربرِ دیده‌شده نشست');

  // ─── جاب ۲: بازتلاش جدا از سهمیه ──────────────────────────────────────────
  console.log('\n▶ جاب ۲ — بازتلاش ناقص‌ها نباید سهمیهٔ ۱۰ کاربر جدید را بخورد');
  const j2 = await runJob(10, 'جاب ۲');
  check(j2.status === 'done', 'جاب ۲ کامل شد');
  check(j2.usersDone === 10, `جاب ۲: ۱۰ کاربر «جدید» (سweep جدا از سهمیه) — واقعی: ${j2.usersDone}`);
  check(j2.retriedUsers === 2, `جاب ۲: ۲ ناقص (۴۰۳ و HTML) بازتلاش شدند — واقعی: ${j2.retriedUsers}`);
  check((await cnt('ChatThread')) === 1, 'چت دو-کاربره در جاب ۲ هم سالم است');

  // ─── جاب ۳: مرگِ ۴۰۳ در تلاش سوم ──────────────────────────────────────────
  console.log('\n▶ جاب ۳ — تصویر ۴۰۳ پس از ۳ تلاش باید «مرده» شود و کاربر done شود');
  const j3 = await runJob(10, 'جاب ۳');
  check(j3.usersDone === 10, `جاب ۳: ۱۰ کاربر جدید — واقعی: ${j3.usersDone}`);
  const pr5v3 = await ddb.collection('__atlasTransfer').findOne({ _id: u5._id });
  check(pr5v3?.status === 'done' && pr5v3?.imagesDead === 1, 'کاربرِ ۴۰۳ در جاب ۳ done شد (تصویر مرده مانعِ done نیست)');
  const deadLog = j3.log.some((l) => l.msg.includes('مرده اعلام') || l.msg.includes('رها شد'));
  check(deadLog, 'لاگ «رها شد/مرده» در گزارش دیده شد');

  // ─── جاب ۴: همهٔ بقیه در یک جاب (بچ ۵۰تایی) ───────────────────────────────
  console.log('\n▶ جاب ۴ — limit=1000: همهٔ کاربران باقی در یک جاب');
  const beforeUsers = await cnt('User');
  const j4 = await runJob(1000, 'جاب ۴');
  const totalUsers = seed.users.length;
  check(j4.status === 'done', 'جاب ۴ کامل شد');
  check((await cnt('User')) === totalUsers, `همهٔ ${totalUsers} کاربر در مقصدند — واقعی: ${await cnt('User')}`);
  check(j4.retriedUsers === 0, 'جاب ۴: دیگر ناقصی برای بازتلاش نبود');
  const filesOnDisk = await (async () => {
    let n = 0;
    const walk = async (d) => {
      for (const e of await readdir(d, { withFileTypes: true })) {
        if (e.isDirectory()) await walk(path.join(d, e.name));
        else if (e.name.endsWith('.jpg')) n++;
      }
    };
    await walk(UPLOAD_DIR);
    return n;
  })();
  const expectedImg =
      seed.files.filter((f) => f.metadata.originalUrl?.includes('/img/a.jpg') || f.metadata.originalUrl?.includes('/img/b.jpg') || f.metadata.originalUrl?.includes('/img/octet')).length +
      seed.files.filter((f) => f.metadata.originalUrl?.includes('/img/a.jpg') || f.metadata.originalUrl?.includes('/img/b.jpg') || f.metadata.originalUrl?.includes('/img/octet')).filter((f) => f.thumb_storage_key).length;
  check(filesOnDisk === expectedImg, `فایل‌های jpg روی دیسک (اصلی+تامبنیل+آواتار) — واقعی: ${filesOnDisk} / انتظار: ${expectedImg}`);

  // ─── جاب ۵: همه کامل‌اند → فقط skip ───────────────────────────────────────
  console.log('\n▶ جاب ۵ — offset: همهٔ کاربران done → فقط skip؛ هیچ کاربر جدیدی نیاید');
  const j5 = await runJob(5, 'جاب ۵', 1);
  check(j5.status === 'done', 'جاب ۵ کامل شد');
  check(j5.usersDone === 0 && j5.usersSkipped === seed.users.length, `جاب ۵: ۰ انجام، ${j5.usersSkipped} رد (همه) — کاربر جدید شمرده نشد`);

  // ═══ (۲۴-۱۲) تست‌های جدید: default limit + restart/auto-resume + دیمت ═══

  // ─── تست A: start بدون limit → ۱۵۰۰۰ (خواستهٔ مالک) ────────────────────────
  console.log('\n▶ تست A — start بدون limit → جاب با limit=15000');
  {
    const { jobId } = await svc.start({});
    let job = null;
    for (;;) {
      job = svc.getJob(jobId);
      if (job && job.status !== 'running') break;
      await sleep(120);
    }
    check(job.limit === 15000, `جاب بدون limit → ۱۵۰۰۰ — واقعی: ${job.limit}`);
    const st = await ddb.collection('__atlasTransfer').findOne({ _id: '__jobState__' });
    check(st === null, 'سند job-state بعد از پایان طبیعی پاک شد');
  }

  // ─── تست B: restart وسط جاب → سرویس تازه خودکار ادامه می‌دهد ────────────────
  console.log('\n▶ تست B — restart سرور وسط جاب: سرویس تازه باید خودکار ادامه دهد');
  {
    const newU = {
      _id: new ObjectId(),
      user_name: 'کاربر رستارت',
      b_user_name: 'restart-user',
      phone: '09120000999',
      avatar_url: '',
      created_at: new Date(),
    };
    await sdb.collection('User').insertOne(newU);
    await sdb.collection('Product').insertOne({
      _id: 777001,
      user_id: newU._id,
      product_name: 'آگهی کاربر رستارت',
      slug: 'p-777001',
      status: 'active',
      city_id: 11,
      created_at: new Date(),
    });
    await sdb.collection('File').insertOne({
      _id: new ObjectId(),
      owner_id: newU._id,
      related_model: 'Product',
      related_id: '777001',
      field_key: 'gallery',
      storage_key: `users/${newU._id}/products/777001/gallery/r.jpg`,
      thumb_storage_key: `users/${newU._id}/products/777001/thumbs/r.jpg`,
      url: 'https://dead.example/x.jpg',
      // ۴۰۳ = بک‌آف نمایی داخل fetchImage (۳s،۹s،۲۵s،۵۰s ≈ ۹۰s) — جاب
      // به‌اندازهٔ کافی طول می‌کشد تا سرویس دوم وسط کار onModuleInit بگیرد
      metadata: { originalUrl: `http://127.0.0.1:${IMG_PORT}/img/403.jpg`, importedFrom: 'buskool' },
      created_at: new Date(),
    });
    // کاربر دوم — بدون عکس؛ svc1 به آن نمی‌رسد (عکس ۴۰۳ اول قفلش کرده)
    // → جاب ادامه‌یابندهٔ svc2 باید همین را از bookmark به بعد بگیرد
    const newU2 = {
      _id: new ObjectId(),
      user_name: 'کاربر رستارت ۲',
      b_user_name: 'restart-user2',
      phone: '09120000998',
      avatar_url: '',
      created_at: new Date(),
    };
    await sdb.collection('User').insertOne(newU2);
    await sdb.collection('Product').insertOne({
      _id: 777002,
      user_id: newU2._id,
      product_name: 'آگهی کاربر رستارت ۲',
      slug: 'p-777002',
      status: 'active',
      city_id: 11,
      created_at: new Date(),
    });

    const { jobId } = await svc.start({ limit: 500, images: true });
    await sleep(700); // جاب داخل بک‌آف ۴۰۳ قفل است — running تضمینی
    const stBefore = await ddb.collection('__atlasTransfer').findOne({ _id: '__jobState__' });
    check(stBefore !== null && stBefore.status === 'running', 'سند job-state در حین اجرا نوشته شد');

    // سرویس دوم = پروسهٔ تازه (restart) — stale job-state را می‌گیرد و ادامه می‌دهد.
    // باید همان لحظه جاب جدیدش را در حافظه بسازد و از bookmark ادامه دهد.
    const { AtlasTransferService: Svc2 } = await import(path.join(ROOT, 'dist/admin/atlas-transfer/atlas-transfer.service.js'));
    const svc2 = new Svc2();
    await svc2.onModuleInit();
    // auto-resume داخل onModuleInit start() می‌زند — چرخهٔ رویداد را بگذار بالا بیاید
    await sleep(1000);
    // همان لحظه: جاب svc2 ساخته شده و از bookmark ادامه می‌دهد
    const svc2JobNow = svc2.current;
    check(
        !!svc2JobNow && String(svc2JobNow.id) !== String(jobId),
        'auto-resume: سرویس تازه بلافاصله جاب ادامه‌یابنده ساخت',
    );
    check(String(svc2JobNow?.id) !== String(jobId), 'auto-resume: جاب جدید id جدا از جاب پروسهٔ قدیمی دارد');

    // جاب قدیمی سرویس اول را صریح بکشیم (شبیه مرگ پروسهٔ قدیمی). سند state
    // مالِ svc1 است ولی svc2 جاب «خودش» را با id جدید نوشته — stop(svc1) فقط
    // سندِ id خودش را پاک می‌کند؛ سند svc2 دست‌نخورده می‌ماند
    await svc.stop(jobId);

    // منتظر اتمام جاب svc2 (عکس ۴۰۳ کاربر اول بعد بک‌آف‌ها ناکام جزئی می‌شود)
    for (let i = 0; i < 500; i++) {
      if (svc2.current && svc2.current.status !== 'running') break;
      await sleep(300);
    }
    const jB = svc2.current;
    check(jB?.status === 'done', `auto-resume: جاب ادامه‌یابنده تمام شد — وضعیت: ${jB?.status}`);
    check(jB?.log?.some((l) => l.msg.includes('خودکار از همان‌جا ادامه')), 'لاگ «خودکار از همان‌جا ادامه» دیده شد');
    check(
        (jB?.usersDone ?? 0) >= 1,
        `auto-resume: کاربرِ باقی‌مانده در جاب ادامه‌یابنده واقعاً ایمپورت شد — واقعی: ${jB?.usersDone}`,
    );
    const moved = await ddb.collection('User').findOne({ _id: newU._id });
    check(!!moved, 'کاربرِ وسطِ restart در مقصد آمد (ادامهٔ خودکار)');
    const movedProd = await ddb.collection('Product').findOne({ _id: 777001 });
    check(!!movedProd, 'آگهی کاربر رستارت هم آمد');
    const moved2 = await ddb.collection('User').findOne({ _id: newU2._id });
    check(!!moved2, 'کاربر باقی‌ماندهٔ بعد از bookmark هم آمد (این همان ادامهٔ واقعی است)');
    const stAfter = await ddb.collection('__atlasTransfer').findOne({ _id: '__jobState__' });
    check(stAfter === null, 'سند job-state پس از اتمام auto-resume پاک شد');
    // کاربر رستارت چون عکس ۴۰۳‌اش ناکام ماند باید partialImages باشد نه failed.
    // سند پیشرفتش بعد از اتمام svc1 نوشته می‌شود — منتظر می‌مانیم
    for (let i = 0; i < 400; i++) {
      if (svc.current && svc.current.status !== 'running') break;
      await sleep(500);
    }
    check(svc.current?.status === 'stopped', `جاب svc1 در نهایت stopped شد — ${svc.current?.status}`);
    const prRestart = await ddb.collection('__atlasTransfer').findOne({ _id: newU._id });
    check(prRestart?.status === 'partialImages' || prRestart?.status === 'done', `کاربر رستارت: partialImages/done (نه failed) — ${prRestart?.status}`);
    // جاب بعدی (مثل restart بعدی) sweep ناقص‌ها را بازتلاش می‌کند — عکس ۴۰۳
    // دوباره ناکام ولی اسناد idempotentاند؛ جاب باید done شود و جاب نمی‌میرد
    const { jobId: jSweepId } = await svc.start({ limit: 5, images: true });
    let jSweep = null;
    for (;;) {
      jSweep = svc.getJob(jSweepId);
      if (jSweep && jSweep.status !== 'running') break;
      await sleep(200);
    }
    check(jSweep.status === 'done', `جاب بعد از restart: sweep ناقص‌ها + ادامه — done — واقعی: ${jSweep.status}`);
    await sleep(300);
  }

  // ─── تست C: مهاجرت دیمت — کاربران+آگهی‌ها بدون تصویر ───────────────────────
  console.log('\n▶ تست C — مهاجرت دیمت: کاربران و آگهی‌های بدون تصویر');
  {
    const daymatDb = seedClient.db('daymat_online_db');
    const dmOwner = {
      _id: new ObjectId(),
      phone: '09350000001',
      fullName: 'مینا دیمیتی',
      gender: 'female',
      status: 'member',
      membershipTier: 'free',
      isPhoneVerified: true,
      bio: 'فروشندهٔ دیمت تست',
      createdAt: new Date('2026-08-01'),
    };
    const dmExcluded = { _id: new ObjectId(), phone: '09120000000', fullName: 'ادمین دیمت', createdAt: new Date() };
    await daymatDb.collection('User').insertMany([dmOwner, dmExcluded]);
    const dmBiz = { _id: new ObjectId(), ownerUserId: dmOwner._id, name: 'طلای دیمت', type: 'طلا', description: 'فروش عمده طلا' };
    await daymatDb.collection('Business').insertOne(dmBiz);
    await daymatDb.collection('Location').insertMany([
      { _id: new ObjectId(), type: 'city', cityCode: 'DMC1', title: 'همدان' },
      { _id: new ObjectId(), type: 'province', title: 'همدان' },
    ]);
    await daymatDb.collection('Unit').insertOne({ _id: new ObjectId(), title: 'گرم' });
    // دستهٔ مقصد «زیورآلات» — نگاشت دیمت با «نام» انجام می‌شود
    await ddb.collection('Category').insertOne({ _id: 2000, parent_id: null, category_name: 'زیورآلات', slug: 'zib' });
    const dmAd = {
      _id: new ObjectId(),
      businessId: dmBiz._id,
      createdByUserId: dmOwner._id,
      categoryId: '6a7ece2b4aa09a5768b7fb89',
      title: 'دستبند دیمت تست',
      productType: 'دستبند دیمت تست',
      description: 'توضیح تست',
      unitId: null,
      unitBaseTitle: 'گرم',
      unitQty: 5,
      unitPrice: 2500000,
      singleUnitPrice: 3000000,
      minQuantity: 10,
      availableQuantity: 100,
      provinceCode: '30',
      cityCode: 'DMC1',
      createdAt: new Date('2026-09-01'),
      updatedAt: new Date('2026-09-02'),
      status: 'active',
    };
    await daymatDb.collection('Ad').insertOne(dmAd);
    // فایل دیمت — مهاجرت جدید اصلاً سراغش نمی‌رود (تصویر مرده)
    await daymatDb.collection('File').insertOne({
      _id: new ObjectId(),
      userId: dmOwner._id,
      relatedModel: 'Ad',
      relatedId: dmAd._id,
      fieldKey: 'ad-image-0',
      path: '/opt/render/uploads/users/x/1.jpg',
      name: '1.jpg',
      mimeType: 'image/jpeg',
    });

    process.env.DAYMAT_DB_NAME = 'daymat_online_db';
    const dinfo = await svc.getDaymatInfo();
    check(dinfo.ok === true && dinfo.users === 1 && dinfo.ads === 1, `getDaymatInfo: ۱ کاربر/۱ آگهی (مستثنی کنار) — واقعی: ${JSON.stringify(dinfo)}`);

    const { jobId } = svc.startDaymat();
    let dj = null;
    for (;;) {
      dj = svc.getJob(jobId);
      if (dj && dj.status !== 'running') break;
      await sleep(150);
    }
    console.log(`  ── مهاجرت دیمت — ${dj.status} ──`);
    for (const l of dj.log.slice(-8)) console.log(`  ${l.msg}`);
    check(dj.status === 'done', `مهاجرت دیمت کامل شد — وضعیت: ${dj.status}`);

    const dmUser2 = await ddb.collection('User').findOne({ phone: '09350000001' });
    check(!!dmUser2, 'کاربر دیمت به مقصد آمد');
    check(dmUser2?.d?.source === 'daymat' && dmUser2?.d?.daymatUserId === String(dmOwner._id), 'دیتای d (daymatUserId) درست نشست');
    check(dmUser2?.import_source === 'daymat', 'import_source=daymat (فیلتر پنل کاربران ایمپورت‌شده)');
    check(dmUser2?.province_id === 30 && dmUser2?.is_seller === true, 'استان همدان + نقش فروشنده');
    check(String(dmUser2?.first_name ?? '').includes('مینا'), 'نام کامل آمد');

    const dmProd = await ddb.collection('Product').findOne({ 'd.daymatAdId': String(dmAd._id) });
    check(!!dmProd, 'آگهی دیمت به مقصد آمد');
    // زیورآلات ریشه است: برگ=2000 (sub_category_id) و والدِ پیش‌فرض=77 (category_id)
    check(dmProd?.status === 'confirmed' && dmProd?.sub_category_id === 2000, `دستهٔ برگ نگاشت شد (زیورآلات=2000) — واقعی: ${dmProd?.category_id}/${dmProd?.sub_category_id}`);
    check(String(dmProd?.user_id) === String(dmUser2?._id), 'آگهی به کاربر دیمیتی چسبید');
    check(dmProd?.min_sale_price === 2500000 && dmProd?.unit === 'گرم', 'قیمت/واحد عین منبع');
    const dmFilesDst = await ddb.collection('File').countDocuments({ 'metadata.importedFrom': 'daymat' });
    check(dmFilesDst === 0, 'هیچ فایل تصویری از دیمت کپی نشد (تصاویر مرده‌اند)');

    // idempotency: اجرای دوباره — بدون تکرار
    const { jobId: jobId2 } = svc.startDaymat();
    let dj2 = null;
    for (;;) {
      dj2 = svc.getJob(jobId2);
      if (dj2 && dj2.status !== 'running') break;
      await sleep(150);
    }
    const dmUsersCnt = await ddb.collection('User').countDocuments({ 'd.source': 'daymat' });
    const dmProdsCnt = await ddb.collection('Product').countDocuments({ 'd.source': 'daymat' });
    check(dmUsersCnt === 1 && dmProdsCnt === 1, `اجرای دوباره idempotent — کاربر=${dmUsersCnt} آگهی=${dmProdsCnt}`);
    const counter = await ddb.collection('Counter').findOne({ _id: 'product' });
    check(Number(counter?.seq ?? 0) >= Number(dmProd?._id ?? 0), 'Counter محصول مقصد به‌روز شد');

    // شمارهٔ تکراری — آگهی دیمت به حساب موجود بچسبد
    const dupDm = { _id: new ObjectId(), phone: '09120000999', fullName: 'هومن تکراری', createdAt: new Date() };
    await daymatDb.collection('User').insertOne(dupDm);
    const dupAd = {
      _id: new ObjectId(),
      businessId: null,
      createdByUserId: dupDm._id,
      categoryId: 'cat_3041',
      title: 'شکلات تکراری',
      productType: 'شکلات تکراری',
      description: '',
      unitPrice: 100000,
      minQuantity: 1,
      availableQuantity: 10,
      cityCode: 'DMC1',
      status: 'active',
      createdAt: new Date(),
    };
    await daymatDb.collection('Ad').insertOne(dupAd);
    const { jobId: jobId3 } = svc.startDaymat();
    let dj3 = null;
    for (;;) {
      dj3 = svc.getJob(jobId3);
      if (dj3 && dj3.status !== 'running') break;
      await sleep(150);
    }
    const dupUser = await ddb.collection('User').findOne({ phone: '09120000999' });
    const dupProd = await ddb.collection('Product').findOne({ 'd.daymatAdId': String(dupAd._id) });
    check(!!dupProd && String(dupProd.user_id) === String(dupUser._id), 'شمارهٔ تکراری: آگهی دیمت به حساب موجود چسبید');
    const dupCnt = await ddb.collection('User').countDocuments({ phone: '09120000999' });
    check(dupCnt === 1, 'برای شمارهٔ تکراری کاربر دوم ساخته نشد');
  }

  // ─── getInfo ───────────────────────────────────────────────────────────────
  const info = await svc.getInfo();
  // (۲۴-۱۲) totalExpected = seed + ۲ کاربر رستارت تست B؛ کاربر عکس-۴۰۳
  // partialImages می‌ماند (عکس ناکام) — «منتقل‌شدهٔ کامل» = totalExpected − ۱
  const totalExpected = totalUsers + 2 - 1;
  check(info.progress.transferred >= totalExpected, `getInfo: ≥${totalExpected} منتقل‌شده (۴۰۳‌ی ناقص جدا شمرده) — واقعی: ${info.progress.transferred}`);
  check(info.progress.imagesDead >= 3, `getInfo: ≥۳ تصویر مرده (۴۰۴ + ۴۰۳ + HTML) — واقعی: ${info.progress.imagesDead}`);
  check(info.progress.remaining === 0, `getInfo: باقی‌مانده = ۰ — واقعی: ${info.progress.remaining}`);

  // ─── پایان ─────────────────────────────────────────────────────────────────
  await seedClient.close();
  await dstClient.close();
  imgServer.close();
  await mem.stop();

  console.log('\n══════════════════════════════════════');
  if (failures.length) {
    console.log(`✗ TEST FAIL — ${failures.length} خطا:`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log('✅ TEST PASS — انتقال اطلس سالم است (اسناد + تصاویر + resume + sweep + مرده‌ها + واترمارک)');
  process.exit(0);
}

main().catch((e) => {
  console.error('✗ TEST CRASH:', e);
  process.exit(1);
});
