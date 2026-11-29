// seed دموی CRM دعوت — پشتیبان‌ها + سرنخ‌ها + تماس‌ها + رویدادهای شبیه‌سازی‌شده + سینک
// اجرا: بک‌اند روی :4000 بالا باشد → node scripts/crm-demo-seed.mjs
// (ایدمپوتنت: پشتیبان/سرنخ موجود را بازاستفاده می‌کند؛ برای شروع تازه کالکشن‌های Crm* را پاک کنید)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require2 = createRequire(import.meta.dirname + '/..');
const { MongoClient, ObjectId } = require2('mongodb');
const jwt = require2('jsonwebtoken');

const env = readFileSync(new URL('./.env', import.meta.url), 'utf8');
const url = env.match(/^DATABASE_URL=(.*)$/m)[1].trim();
const jwtSecret = env.match(/^JWT_SECRET="?([^"\n]+)"?$/m)[1].trim();
const adminSecret = `${jwtSecret}:admin-scope`;
const API = 'http://localhost:4000/api/v1';

const log = (...a) => console.log('•', ...a);

async function main() {
  const mc = new MongoClient(url, { serverSelectionTimeoutMS: 20000 });
  await mc.connect();
  const db = mc.db();
  const admin = await db.collection('AdminUser').findOne({});
  const token = jwt.sign({ sub: String(admin._id), username: admin.username, role: admin.role ?? 'SUPER_ADMIN', scope: 'admin' }, adminSecret, { expiresIn: '2h' });

  const call = async (method, path, tok, body, extraHeaders = {}) => {
    const r = await fetch(`${API}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, ...extraHeaders },
      ...((method === 'GET' || method === 'HEAD') ? {} : body === undefined ? { body: '{}' } : { body: JSON.stringify(body) }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.status === false) throw new Error(`${path} → ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
    return j.data;
  };

  // پشتیبان‌های موجود را بازاستفاده کن؛ سرنخ‌ها را جدا می‌سازیم (سازگار با اجرای ناقص قبلی)
  const existingLeads = await db.collection('CrmLead').countDocuments();
  let s1, s2, s3;
  const list = await call('GET', '/crm/supporters', token);
  if (list.length) {
    console.log('پشتیبان‌های موجود:', list.map((s) => s.name).join('، '), '| سرنخ‌های موجود:', existingLeads);
    s1 = list[0]; s2 = list[1]; s3 = list[2];
  }

  // ۱) درخت دسته‌ها — id گروه‌های اصلی و زیرگروه‌ها
  const tree = await call('GET', '/crm/taxonomy', token);
  const byName = (arr, name) => arr.find((x) => x.name.includes(name));
  const agri = byName(tree, 'کشاورزی');
  const food = byName(tree, 'غذا') || byName(tree, 'خوراکی') || tree.find((t) => t.name.includes('خوراک')) || tree[1];
  const metals = byName(tree, 'فلز') || byName(tree, 'فلزات') || tree.find((t) => t.name.includes('فلز')) || tree[2];
  log('ریشه‌ها:', tree.map((t) => t.name).join('، '));
  log('agri children:', agri?.children?.map((c) => c.name).join('، '));

  // ۲) سه پشتیبان با زیرگروه‌های ترکیبی
  s1 = list.length ? s1 : await call('POST', '/crm/supporters', token, {
    name: 'رضا محمدی',
    phone: '09151112233',
    password: 'demo1234',
    categoryIds: [agri.children.find((c) => c.name.includes('میوه'))?.id ?? agri.children[0].id, agri.children.find((c) => c.name.includes('حبوب'))?.id ?? agri.children[1]?.id ?? agri.children[0].id].filter(Boolean),
    dailyTarget: 30,
    note: 'پشتیبان ارشد کشاورزی — شروع از میوه و حبوبات',
  });
  s2 = list.length ? s2 : await call('POST', '/crm/supporters', token, {
    name: 'فاطمه احمدی',
    phone: '09152223344',
    password: 'demo1234',
    categoryIds: [food.id],
    dailyTarget: 25,
    note: 'مواد غذایی',
  });
  s3 = list.length ? s3 : await call('POST', '/crm/supporters', token, {
    name: 'علی کریمی',
    phone: '09153334455',
    password: 'demo1234',
    categoryIds: [metals?.id ?? tree[2].id].filter(Boolean),
    dailyTarget: 20,
  });
  log('پشتیبان‌ها ساخته شدند:', s1.name, '|', s2.name, '|', s3.name, '| کد رفرال s1:', s1.referralCode);

  // ۳) استخر سرنخ داغ — فقط استان تهران و خراسان برای واقعی‌تر بودن؛ سورت امتیاز
  const pool1 = await call('GET', '/crm/pool?recencyDays=365&adsMin=3&pageSize=20&sort=score', token);
  log('پول:', pool1.total, 'نفر داغ — بالای لیست:', pool1.rows[0].name || pool1.rows[0].phone, 'امتیاز', pool1.rows[0].score, 'آگهی', pool1.rows[0].adsCount, pool1.rows[0].provinceName);

  // ۴) شروع دعوت — هر پشتیبان بخشی
  if (!existingLeads) {
    const ids1 = pool1.rows.slice(0, 10).map((r) => r.id);
    const ids2 = pool1.rows.slice(10, 16).map((r) => r.id);
    const ids3 = pool1.rows.slice(16, 20).map((r) => r.id);
    const r1 = await call('POST', '/crm/leads/start', token, { userIds: ids1 }, { 'x-crm-supporter': s1.id });
    const r2 = await call('POST', '/crm/leads/start', token, { userIds: ids2 }, { 'x-crm-supporter': s2.id });
    const r3 = await call('POST', '/crm/leads/start', token, { userIds: ids3 }, { 'x-crm-supporter': s3.id });
    log(`سرنخ‌ها: s1=${r1.started}+sk${r1.skipped} s2=${r2.started} s3=${r3.started}`);
  } else {
    log('سرنخ‌ها از قبل موجودند — به تماس‌ها می‌رویم');
  }

  // ۵) فهرست سرنخ‌های پشتیبان ۱ + تماس/لینک/یاداشت واقعی
  const t1 = token; // مدیر با هدر بازی به‌جای پشتیبان ۱
  const H1 = { 'x-crm-supporter': s1.id };
  const leads1 = await call('GET', '/crm/leads?pageSize=20', token, undefined, H1);
  const L = leads1.rows;

  // تماس موفق + لینک روی سه نفر اول
  for (const [i, lead] of [L[0], L[1], L[2]].entries()) {
    if (!lead) break;
    await call('POST', `/crm/leads/${lead.id}/call`, t1, {
      outcome: 'AGREED',
      text: 'معرفی ایمچ؛ بازار عمده رایگان — کالاهایش از قبل منتقل شده؛ فقط قیمت‌ها را آپدیت کند. لینک می‌فرستم.',
      followUpDays: 2,
    }, H1);
    await call('POST', `/crm/leads/${lead.id}/sms-link`, t1, undefined, H1);
  }
  // بی‌پاسخ + پیگیری ۲ روز بعد روی چهارمی
  if (L[3]) {
    await call('POST', `/crm/leads/${L[3].id}/call`, t1, { outcome: 'NO_ANSWER', text: 'پاسخ نداد؛ فردا دوباره', followUpDays: 2 }, H1);
    await call('POST', `/crm/leads/${L[3].id}/note`, t1, { text: 'شماره از پیشنویس‌ها خوانده می‌شود؛ ظهرها بهتر جواب می‌دهد.' }, H1);
  }
  // مخالفت روی پنجمی
  if (L[4]) await call('POST', `/crm/leads/${L[4].id}/call`, t1, { outcome: 'REFUSED', text: 'فعلاً نمی‌خواهد؛ شغلش عوض شده' }, H1);
  // زمان‌بندی دستی روی ششمی
  if (L[5]) {
    await call('POST', `/crm/leads/${L[5].id}/call`, t1, { outcome: 'CALL_LATER', text: 'بعد از تحویل محصول تماس بگیرد؛ خودش خواست', followUpDays: 4 }, H1);
    await call('POST', `/crm/leads/${L[5].id}/schedule`, t1, { type: 'TRAINING', title: 'آموزش ایمپورت از پنل', dueAt: new Date(Date.now() + 5 * 86400000).toISOString() }, H1);
  }

  // انصراف + غیرفعال‌سازی روی یکی از سرنخ‌های پشتیبان ۲ (بعداً دوباره فعالش می‌کنیم تا دیتای واقعی آسیب نبیند)
  const leads2 = await call('GET', '/crm/leads?pageSize=20', token, undefined, { 'x-crm-supporter': s2.id });
  const optLead = leads2.rows[leads2.rows.length - 1];
  if (optLead) {
    await call('POST', `/crm/leads/${optLead.id}/call`, token, { outcome: 'OPT_OUT', text: 'نگران دیده شدن کالاهایش بود؛ خواست اکانتش غیرفعال شود — انجام شد و قول دادیم هر وقت بخواهد برمی‌گردد' }, { 'x-crm-supporter': s2.id });
    await call('POST', `/crm/leads/${optLead.id}/account`, token, { active: true }, { 'x-crm-supporter': s2.id });
  }

  // ۶) رویدادهای واقعی‌نما کاربران (ورود/ایمپورت/ویرایش) — در دیتای واقعی ثبت تا سینک بتواند دمو کند
  //    مهرها «اکنون» است چون سرنخ همین حالا ساخته شد؛ سینک فقط رویدادهای بعد از شروع دعوت را می‌گیرد
  const now = Date.now();
  const simUsers = [L[0], L[1], L[2], leads2.rows[0]].filter(Boolean);
  for (const [i, lead] of simUsers.entries()) {
    const uid = new ObjectId(lead.userId);
    const at = (secAgo) => new Date(now - secAgo * 1000);
    // ورود
    await db.collection('User').updateOne({ _id: uid }, { $set: { last_login_at: at(2) } });
    // فعل خود کاربر — تاریخچهٔ ویرایش
    if (i === 0) {
      await db.collection('ProductEditHistory').insertOne({ product_id: 900001, user_id: uid, action: 'web-import', before: null, after: null, created_at: at(2) });
      await db.collection('ProductEditHistory').insertOne({ product_id: 900001, user_id: uid, action: 'edit', before: { minSalePrice: null }, after: { minSalePrice: 42000 }, created_at: at(1) });
    } else if (i === 1) {
      await db.collection('ProductEditHistory').insertOne({ product_id: 900002, user_id: uid, action: 'web-import', before: null, after: null, created_at: at(2) });
    } else if (i === 2) {
      await db.collection('ProductEditHistory').insertOne({ product_id: 900003, user_id: uid, action: 'edit', before: { minSalePrice: null }, after: { minSalePrice: 50000 }, created_at: at(1) });
    }
  }

  // ۷) سینک مدیر — مراحل بالا می‌روند + یاداشت سیستمی + اطلاع‌رسانی
  const sync = await call('POST', '/crm/sync', token);
  log('sync:', JSON.stringify(sync));

  // ۸) کارتابل پشتیبان ۱ + اطلاع‌رسانی‌هایش
  const tasks1 = await call('GET', '/crm/tasks?includeSuggestions=1', token, undefined, H1);
  log(`کارتابل s1: سررسی=${tasks1.overdue.length} امروز=${tasks1.today.length} آینده=${tasks1.upcoming.length} سهمیه=${tasks1.quota.done}/${tasks1.quota.target}`);
  const notif1 = await call('GET', '/crm/notifications', token, undefined, H1);
  log(`اطلاع‌رسانی s1: خوانده‌نشده=${notif1.unread} — تازه‌ترین: ${notif1.rows[0]?.title ?? '—'}`);

  const ov = await call('GET', '/crm/overview', token);
  log('قیف:', JSON.stringify(ov.funnel));
  const rep = await call('GET', '/crm/reports/overview', token);
  log('گزارش: پشتیبان‌ها=', rep.perSupporter.map((p) => `${p.name}(${p.leads}سرنخ/${p.active}فعال/${p.callsToday}تماس‌امروز)`).join(' '));
  log('روند ۷روز:', rep.daily.slice(-7).map((d) => `${d.day}:${d.calls}تماس/${d.started}شروع`).join(' '));

  // ۹) تسک‌ها را ببند (کار امروز انجام شد — دموی تمیز کارتابل فردا)
  const done = tasks1.today.slice(0, 1);
  for (const t of done) await call('POST', `/crm/tasks/${t.id}/done`, token, { result: 'تماس گرفته شد' }, H1);

  await mc.close();
  console.log('\n✅ seed دموی CRM کامل شد');
}

main().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
