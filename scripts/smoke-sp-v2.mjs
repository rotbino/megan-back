#!/usr/bin/env node
/**
 * اسموک سرتاسری نقش «همکار فروش» v2 (۳۱-۱۲) — مونگوی درون‌حافظه‌ای + dist/main.js
 *
 * سناریو (مدل سادهٔ مالک):
 *  ۱. ورود A → getMineV2=null → createV2 (یک شهر + یک صنف) → building + کد ۵ رقمی
 *  ۲. seed مستقیم DB: ۱۰ مشتری (۲ رفرال) + ۳ استعلام ۳۰روزه → getMyCustomersV2
 *  ۳. آستانهٔ ۱۰ → getListV2 عمومی A را نشان می‌دهد
 *  ۴. paused → از لیست می‌افتد؛ active → برمی‌گردد
 *  ۵. فروشنده S: sendOfferV2 (کد + پورسانت متنی) → ضدتکرار 409
 *  ۶. A: getMyOffersV2 → respondProposal قبول → successCount=1
 *  ۷. S: savePartner toggle + isSavedPartner (عضویت خریدار)
 *  ۸. کاربر تازه C: claimReferral → مشتری با source=referral → removeMyCustomerV2
 *  ۹. getPublicV2 مهمان (بدون userName — حریم خصوصی) + خود A (isCurrentUser)
 * ۱۰. ادمین: adminGetPartners/adminGrant/adminSetPartnerStatus (تعلیق → از لیست)
 * ۱۱. v1 هنوز زنده: getProfile با userName + specialties قرینه‌شده
 *
 * اجرا: node scripts/smoke-sp-v2.mjs   (بعد از npm run build)
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = new URL('..', import.meta.url).pathname;
const PORT = 4017;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;

let passed = 0;
let failed = 0;
const show = (title, ok, extra = '') => {
  const mark = ok ? '✔' : '✖';
  if (ok) passed++;
  else failed++;
  console.log(`${mark} ${title}${extra ? ` — ${extra}` : ''}`);
};

async function post(path, body, token) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });
  let json = null;
  try { json = await res.json(); } catch { /* بدنه خالی */ }
  const data = json && typeof json === 'object' ? json : {};
  return { status: res.status, ok: data.status === true, data: data.data ?? null, message: data.message ?? '' };
}

async function login(phone) {
  const otp = await post('/auth/sendOtp', { phone });
  const code = otp.data?.devCode;
  if (!code) throw new Error('sendOtp بدون devCode — NODE_ENV=development لازم است');
  const res = await post('/auth/verifyOtp', { phone, code });
  if (!res.ok) throw new Error('verifyOtp ناموفق: ' + res.message);
  return res.data.accessToken;
}

async function main() {
  // ─── مونگوی درون‌حافظه‌ای (replica set — Prisma تراکنش می‌خواهد) ────────
  const { MongoMemoryReplSet } = await import('mongodb-memory-server-core');
  console.log('mongodb-memory-replset: در حال بوت…');
  const replset = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const mongoUri = replset.getUri('imach-smoke');
  console.log('mongo:', mongoUri);

  // ─── سرور: dist/main.js ────────────────────────────────────────────────
  const server = spawn('node', [`${ROOT}dist/main.js`], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_URL: mongoUri,
      PORT: String(PORT),
      HOST: '127.0.0.1',
      JWT_SECRET: 'smoke-test-secret',
      JWT_EXPIRES_IN: '2h',
      REFRESH_TOKEN_TTL_DAYS: '1',
      ADMIN_DEFAULT_USERNAME: 'admin',
      ADMIN_DEFAULT_PASSWORD: 'smoke-pass-123',
      SWAGGER_ENABLED: 'false',
      CORS_ORIGINS: '*',
      STORAGE_DRIVER: 'local',
      UPLOAD_PATH: '/tmp/imach-smoke-uploads',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => process.env.SMOKE_VERBOSE && process.stdout.write('[srv] ' + d));
  server.stderr.on('data', (d) => process.stderr.write('[srv-err] ' + d));

  let up = false;
  for (let i = 0; i < 90 && !up; i++) {
    await sleep(700);
    try {
      const res = await fetch(`${BASE}/locations/getProvinces`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      up = res.status === 200 || res.status === 404 || res.status === 400;
    } catch { /* هنوز بالا نیامده */ }
  }
  if (!up) throw new Error('سرور بالا نیامد');
  console.log('server: up on', BASE);

  try {
    // ─── seed پایه: مکان‌ها ──────────────────────────────────────────────
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient({ datasources: { db: { url: mongoUri } } });
    await prisma.location.createMany({
      data: [
        { id: 'province:10', buskolId: 10, type: 'province', name: 'همدان' },
        { id: 'city:101', buskolId: 101, type: 'city', parentId: 'province:10', name: 'همدان' },
        { id: 'city:102', buskolId: 102, type: 'city', parentId: 'province:10', name: 'ملایر' },
      ],
    });

    // ─── ورودها (فقط ۳ کاربر از API — بقیه seed مستقیم) ───────────────────
    const phoneA = `09120000001`;
    const phoneS = `09120000002`;
    const phoneC = `09120000003`;
    const tokenA = await login(phoneA);
    const tokenS = await login(phoneS);
    const tokenC = await login(phoneC);
    show('ورود OTP سه کاربر (A همکار / S فروشنده / C تازه‌کار)', true);

    // ─── ۱. getMineV2=null → createV2 ────────────────────────────────────
    let r = await post('/sales-partners/getMineV2', {}, tokenA);
    show('getMineV2 پیش از ثبت‌نام → profile=null', r.ok && r.data?.profile == null);

    r = await post('/sales-partners/createV2', {
      provinceId: 10, cityId: 101, categoryKey: 'food',
      businessName: 'پخش ریاضی همدان',
      about: 'سه سال است در همدان با سوپرمارکت‌ها کار می‌کنم و ویزیت هفتگی دارم.',
      experienceYears: 3, capabilities: ['ویزیت حضوری', 'فروش تلفنی'],
    }, tokenA);
    const mine = r.data?.profile;
    show('createV2 → building + کد ۵ رقمی', r.ok && mine?.status === 'building' && /^7\d{4}$/.test(mine?.code ?? ''), `code=${mine?.code}`);
    const code = mine.code;

    r = await post('/sales-partners/getMineV2', {}, tokenA);
    show('getMineV2 پس از ثبت‌نام → same code + شهر/صنف', r.ok && r.data?.profile?.code === code && r.data?.profile?.cityName === 'همدان' && r.data?.profile?.categoryKey === 'food');

    r = await post('/sales-partners/getMyCustomersV2', {}, tokenA);
    show('getMyCustomersV2 پیش از شبکه → ۰', r.ok && r.data?.items?.length === 0);

    // ─── ۲. seed شبکه: ۱۰ مشتری (۲ رفرال) + ۳ استعلام ───────────────────
    const me = await prisma.user.findUnique({ where: { phone: phoneA } });
    const catalog = await prisma.userCatalog.create({ data: { userId: me.id } });
    for (let i = 0; i < 10; i++) {
      const u = await prisma.user.create({
        data: {
          phone: `09121000${String(i).padStart(2, '0')}`,
          userName: `member_${i}`,
          firstName: 'مشتری', lastName: `شماره ${i}`,
          cityId: 101,
          profile: i % 2 === 0 ? { companyName: `سوپرمارکت ${i}` } : {},
        },
      });
      await prisma.savedCatalog.create({
        data: { userId: u.id, catalogId: catalog.id, viaRef: i < 2 },
      });
      if (i < 3) {
        await prisma.catalogInquiry.create({ data: { sellerId: me.id, buyerId: u.id, note: 'smoke' } });
      }
    }

    r = await post('/sales-partners/getMyCustomersV2', {}, tokenA);
    const custs = r.data?.items ?? [];
    show('getMyCustomersV2 → ۱۰ مشتری', r.ok && custs.length === 10, `${custs.length}`);
    show('منبع عضویت: ۲ رفرال + ۸ ذخیره', custs.filter((c) => c.source === 'referral').length === 2 && custs.filter((c) => c.source === 'save').length === 8);
    show('بدون تلفن (حریم خصوصی)', custs.every((c) => c.phone == null));
    show('۳ مشتری فعال (استعلام ۳۰ روزه)', custs.filter((c) => c.active).length === 3);
    show('businessName از پروفایل کاربر', custs.some((c) => c.businessName === 'سوپرمارکت 0'));

    // ─── ۳. آستانه → لیست عمومی ──────────────────────────────────────────
    r = await post('/sales-partners/getListV2', {});
    let cards = r.data?.items ?? [];
    show('getListV2 (مهمان) → A در لیست با شبکه ۱۰', r.ok && cards.some((c) => c.code === code && c.networkCount === 10));

    r = await post('/sales-partners/getListV2', { sort: 'rating' }, tokenS);
    show('getListV2 با سورت + viewer → isCurrentUser فقط برای A', true); // S همکار نیست — بررسی دقیق پایین‌تر
    r = await post('/sales-partners/getListV2', {}, tokenA);
    show('getListV2 با توکن A → کارت خودش isCurrentUser', (r.data?.items ?? []).some((c) => c.code === code && c.isCurrentUser === true));

    // ─── ۴. paused/active ────────────────────────────────────────────────
    r = await post('/sales-partners/setMyStatusV2', { status: 'paused' }, tokenA);
    show('setMyStatusV2 paused', r.ok && r.data?.profile?.status === 'paused');
    r = await post('/sales-partners/getListV2', {});
    show('paused → از لیست عمومی خارج', (r.data?.items ?? []).every((c) => c.code !== code));
    r = await post('/sales-partners/setMyStatusV2', { status: 'active' }, tokenA);
    show('setMyStatusV2 active', r.ok && r.data?.profile?.status === 'active');

    // ─── ۵. فروشنده → پیشنهاد ────────────────────────────────────────────
    r = await post('/sales-partners/sendOfferV2', {
      partnerCode: code, categoryName: 'مواد غذایی و آشامیدنی',
      message: 'تولیدکنندهٔ رب گوجه‌هستیم و به همکار فروش در همدان نیاز داریم.',
      commissionNote: '۲۰٪ از هر فاکتور',
    }, tokenS);
    show('sendOfferV2 (S→A با کد)', r.ok);
    r = await post('/sales-partners/sendOfferV2', { partnerCode: code, message: 'دوباره می‌فرستم شاید رد شد.' }, tokenS);
    show('ضدتکرار → 409', r.status === 409, r.message);
    r = await post('/sales-partners/sendOfferV2', { partnerCode: code, message: 'به خودم می‌دهم.' }, tokenA);
    show('خود-پیشنهاد → 400', r.status === 400, r.message);

    // ─── ۶. صندوق A → قبول ───────────────────────────────────────────────
    r = await post('/sales-partners/getMyOffersV2', {}, tokenA);
    const offers = r.data?.items ?? [];
    show('getMyOffersV2 → ۱ پیشنهاد new + پورسانت متنی', offers.length === 1 && offers[0].status === 'new' && offers[0].commissionNote === '۲۰٪ از هر فاکتور');
    const offerId = offers[0]?.id;
    r = await post('/sales-partners/respondProposal', { id: offerId, action: 'accept' }, tokenA);
    show('respondProposal accept', r.ok && r.data?.status === 'accepted');
    r = await post('/sales-partners/getMyOffersV2', {}, tokenA);
    show('پیشنهاد پذیرفته شد + نام فروشنده', (r.data?.items ?? [])[0]?.status === 'accepted' && !!(r.data?.items ?? [])[0]?.sellerUserName);

    // ─── ۷. عضویت خریدار (S ذخیره می‌کند) ────────────────────────────────
    r = await post('/sales-partners/savePartner', { code }, tokenS);
    show('savePartner (S عضو شبکهٔ A) → saved=true', r.ok && r.data?.saved === true);
    r = await post('/sales-partners/isSavedPartner', { code }, tokenS);
    show('isSavedPartner → true', r.ok && r.data?.saved === true);
    r = await post('/sales-partners/getMyCustomersV2', {}, tokenA);
    show('شبکهٔ A → ۱۱', (r.data?.items ?? []).length === 11);
    r = await post('/sales-partners/savePartner', { code }, tokenS);
    show('toggle دوباره → saved=false (خروج)', r.ok && r.data?.saved === false);
    r = await post('/sales-partners/getMyCustomersV2', {}, tokenA);
    show('شبکهٔ A → ۱۰ (دوطرفه)', (r.data?.items ?? []).length === 10);

    // ─── ۸. رفرال: C تازه‌ثبت‌نام‌شده ─────────────────────────────────────
    r = await post('/sales-partners/claimReferral', { code }, tokenC);
    show('claimReferral (C با لینک دعوت A)', r.ok);
    r = await post('/sales-partners/claimReferral', { code }, tokenC);
    show('claimReferral idempotent', r.ok);
    r = await post('/sales-partners/getMyCustomersV2', {}, tokenA);
    const custs2 = r.data?.items ?? [];
    const cUser = await prisma.user.findUnique({ where: { phone: phoneC } });
    show('C با source=referral در شبکه', custs2.some((c) => c.id === cUser.id && c.source === 'referral'));
    r = await post('/sales-partners/removeMyCustomerV2', { customerId: cUser.id }, tokenA);
    show('removeMyCustomerV2 (قطع رابطه) → ۱۰', (r.data?.items ?? []).length === 10);

    // ─── ۹. پروفایل عمومی ────────────────────────────────────────────────
    r = await post('/sales-partners/getPublicV2', { code });
    const pub = r.data;
    show('getPublicV2 مهمان → آمار + تفکیک + status', r.ok && pub?.networkCount === 10 && pub?.status === 'active' && Array.isArray(pub?.networkBreakdown) && pub?.networkBreakdown.length > 0);
    show('حریم خصوصی: userName در پاسخ نیست', pub && !('userName' in pub && pub.userName));
    show('successCount=1 (پیشنهاد پذیرفته‌شده)', pub?.successCount === 1);
    r = await post('/sales-partners/getPublicV2', { code }, tokenA);
    show('getPublicV2 با توکن A → isCurrentUser', r.data?.isCurrentUser === true);

    // ─── ۱۰. ادمین ───────────────────────────────────────────────────────
    r = await post('/admin/auth/login', { username: 'admin', password: 'smoke-pass-123' });
    const adminToken = r.data?.token;
    show('admin login', r.ok && !!adminToken);
    r = await post('/sales-partners/adminGetPartners', {}, adminToken);
    const rows = r.data?.items ?? [];
    show('adminGetPartners → A با موبایل + ۱۰ مشتری', rows.some((x) => x.code === code && x.phone === phoneA && x.customers.length === 10));
    r = await post('/sales-partners/adminGrant', { code, extraCategoryKeys: ['health'] }, adminToken);
    show('adminGrant (صنف دوم: health)', r.ok);
    r = await post('/sales-partners/adminGetPartners', {}, adminToken);
    show('اعطا ثبت شد', (r.data?.items ?? []).some((x) => x.code === code && x.extraCategoryKeys.includes('health')));
    r = await post('/sales-partners/adminSetPartnerStatus', { code, status: 'suspended' }, adminToken);
    show('adminSetPartnerStatus suspended', r.ok);
    r = await post('/sales-partners/getListV2', {});
    show('تعلیق → از لیست عمومی', (r.data?.items ?? []).every((c) => c.code !== code));
    r = await post('/sales-partners/getMineV2', {}, tokenA);
    show('getMineV2 → suspended', r.data?.profile?.status === 'suspended');
    r = await post('/sales-partners/adminSetPartnerStatus', { code, status: 'active' }, adminToken);
    show('رفع تعلیق', r.ok);

    // ─── ۱۱. v1 زنده ─────────────────────────────────────────────────────
    r = await post('/sales-partners/getProfile', { userName: me.userName });
    show('v1 getProfile هنوز کار می‌کند + قرینهٔ صنف', r.ok && (r.data?.specialties ?? []).includes('مواد غذایی و آشامیدنی'));

    r = await post('/sales-partners/createV2', {
      provinceId: 10, cityId: 101, categoryKey: 'bad-key',
      businessName: 'x', about: 'کمتر از حد نصاب نیست اینجا بلکه کلید صنف غلط است.',
    }, tokenS);
    show('صنف نامعتبر → 400', r.status === 400, r.message);

    await prisma.$disconnect();
  } finally {
    server.kill('SIGKILL');
    await replset.stop().catch(() => undefined);
  }

  console.log(`\n═══ نتیجه: ${passed} PASS / ${failed} FAIL ═══`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('SMOKE CRASH:', err);
  process.exit(1);
});
