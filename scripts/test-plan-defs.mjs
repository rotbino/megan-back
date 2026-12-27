#!/usr/bin/env node
/**
 * تست واحد منطق بسته‌های قفل‌شده (۲۸-۱۲) — از dist، بدون دیتابیس.
 * ۱) ladderQuotaWindow — پنجرهٔ ماه جاری، برش به انقضا، فالبک startedAt=null
 * ۲) consumeLadderQuota — رقابت موازی: دو مصرفِ هم‌زمان فقط یکی موفق
 *    (شبیه‌سازی پراسیما با Map — همان قرارداد findUnique/create/update/updateMany)
 * ۳) paidPlanFeatureRows — اعداد تزریق‌شده + سقف ۷ ردیف
 * ۴) planNumbers فالبک — مقدار null → پیش‌فرض کد
 */
import assert from 'node:assert/strict';

const { PAID_PLAN_DEFS, ladderQuotaWindow, paidPlanFeatureRows, planDefByKey } = await import(
  '../dist/packages/plan-defs.js'
);
const { PackagesService } = await import('../dist/packages/packages.service.js');
const { Prisma } = await import('@prisma/client');

// ─── ۱) پنجرهٔ سهمیه ────────────────────────────────────────────────────────
const DAY = 86_400_000;
const now = new Date('2026-12-28T10:00:00Z');
const startedAt = new Date('2026-12-01T10:00:00Z');

// روز ۲۷ از دوره → ماه صفر
let w = ladderQuotaWindow(1, startedAt, new Date(startedAt.getTime() + 60 * DAY), now);
assert.equal(w.index, 0);
assert.equal(w.windowKey, `${startedAt.getTime()}:0`);
assert.equal(w.windowEnd.getTime() - w.windowStart.getTime(), 30 * DAY);

// روز ۴۰ → ماه یک، شروع دقیق ۳۰ روز بعد
w = ladderQuotaWindow(1, startedAt, new Date(startedAt.getTime() + 60 * DAY), new Date(startedAt.getTime() + 40 * DAY));
assert.equal(w.index, 1);
assert.equal(w.windowStart.getTime(), startedAt.getTime() + 30 * DAY);

// انقضای زودتر از پنجره → windowEnd بریده می‌شود
w = ladderQuotaWindow(1, startedAt, new Date(startedAt.getTime() + 35 * DAY), new Date(startedAt.getTime() + 33 * DAY));
assert.equal(w.index, 1);
assert.equal(w.windowEnd.getTime(), startedAt.getTime() + 35 * DAY);

// startedAt=null → برش از انقضا منهای ۲ ماه (برنزی)
w = ladderQuotaWindow(1, null, new Date(startedAt.getTime() + 60 * DAY), now);
assert.equal(w.index, 0);
assert.equal(w.windowStart.getTime(), startedAt.getTime());

// ماهِ آخر طلایی (۱۲ماهه) — index قفل به ۱۱
const gStart = new Date('2025-12-01T00:00:00Z');
w = ladderQuotaWindow(3, gStart, new Date(gStart.getTime() + 365 * DAY), new Date(gStart.getTime() + 359 * DAY));
assert.equal(w.index, 11);

// رایگان → null
assert.equal(ladderQuotaWindow(0, startedAt, new Date(), now), null);
console.log('۱) پنجرهٔ سهمیه — OK');

// ─── ۲) مصرف اتمیک (شبیه‌سازی پراسیما) ────────────────────────────────────
function fakeQuotaStore() {
  const docs = new Map();
  const api = {
    findUnique: async ({ where: { id } }) => docs.get(id) ?? null,
    create: async ({ data }) => {
      if (docs.has(data.id)) {
        throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '6.19.3',
        });
      }
      docs.set(data.id, { ...data });
      return { ...data };
    },
    update: async ({ where: { id }, data }) => {
      const d = docs.get(id);
      for (const [k, v] of Object.entries(data)) {
        if (typeof v === 'object' && v?.increment != null) d[k] += v.increment;
        else if (typeof v === 'object' && v?.decrement != null) d[k] -= v.decrement;
        else d[k] = v;
      }
      return { ...d };
    },
    updateMany: async ({ where, data }) => {
      const d = docs.get(where.id);
      let ok = true;
      if (!d) return { count: 0 };
      if (where.windowKey != null && d.windowKey !== where.windowKey) ok = false;
      if (where.used != null && !(d.used < where.used.lt)) ok = false;
      if (!ok) return { count: 0 };
      for (const [k, v] of Object.entries(data)) {
        if (typeof v === 'object' && v?.increment != null) d[k] += v.increment;
        else if (typeof v === 'object' && v?.decrement != null) d[k] -= v.decrement;
        else d[k] = v;
      }
      return { count: 1 };
    },
  };
  return { prisma: { ladderQuotaUse: api }, docs };
}

const { prisma, docs: store } = fakeQuotaStore();
const { WalletService } = await import('../dist/wallet/wallet.service.js');
const wallet = new WalletService(prisma, { invalidateTag() {} }, { upload() {} }, { getBilling: async () => ({}) });

const win = { windowKey: 's:0', windowStart: new Date(), windowEnd: new Date() };
// دو مصرفِ موازی با سهمیه ۱ — فقط یکی باید موفق شود
const [a, b] = await Promise.all([
  wallet.consumeLadderQuota({ userId: 'u1', quota: 1, ...win }),
  wallet.consumeLadderQuota({ userId: 'u1', quota: 1, ...win }),
]);
assert.equal(a === true || b === true, true);
assert.equal(a && b, false, 'دو مصرف موازی هر دو موفق شدند — باگ!');
assert.equal(store.get('u1').used, 1);

// سهمیه ۳ — سه مصرف موازی، دقیقاً ۲ موفق
store.clear();
const rs = await Promise.all([0, 1, 2].map(() =>
  wallet.consumeLadderQuota({ userId: 'u2', quota: 2, ...win })));
assert.equal(rs.filter(Boolean).length, 2);
assert.equal(store.get('u2').used, 2);

// ماه تازه — windowKey عوض می‌شود، used ریست
await prisma.ladderQuotaUse.update({ where: { id: 'u2' }, data: { used: 2 } });
const okNew = await wallet.consumeLadderQuota({ userId: 'u2', quota: 2, windowKey: 's:1', windowStart: new Date(), windowEnd: new Date() });
assert.equal(okNew, true);
assert.equal(store.get('u2').used, 1);

// جبران — decrement شرطی
await prisma.ladderQuotaUse.updateMany({ where: { id: 'u2', windowKey: 's:1' }, data: { used: { decrement: 1 } } });
assert.equal(store.get('u2').used, 0);
console.log('۲) مصرف اتمیک سهمیه — OK (رقابت موازی مهار شد)');

// ─── ۳) ردیف‌های کارت قیمت ─────────────────────────────────────────────────
const rows = paidPlanFeatureRows({ ladderQuota: 2, dailyContactLimit: 20 });
assert.equal(rows.length, 7);
assert.ok(rows.some((r) => r.includes('۲۰')));
assert.ok(rows.some((r) => r.includes('۲') && r.includes('نردبان')));
const rows0 = paidPlanFeatureRows({ ladderQuota: 0, dailyContactLimit: 10 });
assert.ok(rows0.some((r) => r === 'نردبان رایگان ندارد'));
console.log('۳) ردیف‌های کارت قیمت — OK');

// ─── ۴) فالبک اعداد + تعاریف ثابت ────────────────────────────────────────
assert.deepEqual(
  PackagesService.planNumbers({ key: 'p6m', ladderQuota: null, dailyContactLimit: null }),
  { ladderQuota: 2, dailyContactLimit: 20 },
);
assert.deepEqual(
  PackagesService.planNumbers({ key: 'p12m', ladderQuota: null, dailyContactLimit: null }),
  { ladderQuota: 3, dailyContactLimit: 100 },
);
// مقدار ادمین بازنویسی نمی‌شود
assert.deepEqual(
  PackagesService.planNumbers({ key: 'p2m', ladderQuota: 5, dailyContactLimit: 15 }),
  { ladderQuota: 5, dailyContactLimit: 15 },
);
assert.equal(PAID_PLAN_DEFS.length, 3);
assert.ok(PAID_PLAN_DEFS.every((d, i) => d.sortOrder === i + 1));
assert.ok(PAID_PLAN_DEFS[1].defaultLadderQuota > PAID_PLAN_DEFS[0].defaultLadderQuota);
assert.ok(PAID_PLAN_DEFS[2].defaultDailyContactLimit > PAID_PLAN_DEFS[1].defaultDailyContactLimit);
assert.equal(planDefByKey('p9m'), null);
console.log('۴) فالبک اعداد و تعاریف ثابت — OK');

console.log('\nALL PASS ✓');
