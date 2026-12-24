#!/usr/bin/env node
/**
 * تست سورت طبیعی fresh-first (۲۴-۱۲) — بدون مونگو:
 * منطق tier/isPriceFresh/naturalSortFresh دقیقاً همان فرمول سرویس را بازسازی
 * و روی سناریوهای خواستهٔ مالک چک می‌کند:
 *   ۱) قیمت معتبر بالاتر از نردبانِ منقضی و ویژهٔ منقضی
 *   ۲) در میان معتبرها: نردبان > ویژه > بقیه؛ tie-break جدیدترین قیمت
 *   ۳) منقضی‌ها آخر — همان ترتیب داخلی
 *   ۴) بی‌مهر قیمت = منقضی
 */
const DAY_MS = 86_400_000;
const now = Date.now();
const daysAgo = (d) => new Date(now - d * DAY_MS);

const isPriceFresh = (p) =>
  p.priceUpdatedAt
    ? now <= new Date(p.priceUpdatedAt).getTime() + (p.priceValidityDays ?? 3) * DAY_MS
    : false;
const freshTier = (p) =>
  (isPriceFresh(p) ? 0 : 1) * 4 + (p.isLadder ? 0 : 1) * 2 + (p.isElevated ? 0 : 1);
const naturalSortFresh = (rows) =>
  rows
    .map((p, i) => ({ p, i, tier: freshTier(p), at: new Date(p.priceUpdatedAt ?? p.createdAt).getTime() }))
    .sort((a, b) => a.tier - b.tier || b.at - a.at || a.i - b.i)
    .map((x) => x.p);

const mk = (name, { fresh, ladder, elevated, priceDaysAgo, validity = 30 }) => ({
  name,
  priceUpdatedAt: priceDaysAgo != null ? daysAgo(priceDaysAgo) : null,
  priceValidityDays: validity,
  isLadder: !!ladder,
  isElevated: !!elevated,
  createdAt: daysAgo(300),
});

const rows = [
  mk('نردبان منقضی', { fresh: false, ladder: true, elevated: false, priceDaysAgo: 100, validity: 30 }),
  mk('ویژه منقضی', { fresh: false, ladder: false, elevated: true, priceDaysAgo: 100, validity: 30 }),
  mk('معتبر ساده', { fresh: true, ladder: false, elevated: false, priceDaysAgo: 10, validity: 30 }),
  mk('معتبر نردبان', { fresh: true, ladder: true, elevated: false, priceDaysAgo: 20, validity: 30 }),
  mk('معتبر ویژه', { fresh: true, ladder: false, elevated: true, priceDaysAgo: 25, validity: 60 }),
  mk('معتبر ساده جدیدتر', { fresh: true, ladder: false, elevated: false, priceDaysAgo: 2, validity: 30 }),
  mk('بی‌مهر قیمت', { fresh: false, ladder: true, elevated: true, priceDaysAgo: null }),
];

const sorted = naturalSortFresh(rows).map((r) => r.name);
console.log('ترتیب نتیجه:');
sorted.forEach((n, i) => console.log(`  ${i + 1}. ${n}`));

const failures = [];
const check = (cond, msg) => (cond ? console.log(`  ✓ ${msg}`) : (failures.push(msg), console.log(`  ✗ ${msg}`)));

console.log('\nچک‌های خواستهٔ مالک:');
const pos = (n) => sorted.indexOf(n) + 1;
// ۱) معتبرها بالاتر از همهٔ منقضی‌ها (نردبان/ویژه/بی‌مهر)
check(pos('معتبر ساده') < pos('نردبان منقضی'), 'معتبرِ ساده بالاتر از نردبانِ منقضی');
check(pos('معتبر ساده') < pos('ویژه منقضی'), 'معتبرِ ساده بالاتر از ویژهِ منقضی');
// ۲) در میان معتبرها: نردبان > ویژه > بقیه
check(pos('معتبر نردبان') < pos('معتبر ویژه') && pos('معتبر ویژه') < pos('معتبر ساده'), 'معتبر: نردبان > ویژه > ساده');
// ۳) tie-break داخل ساده‌ها: جدیدترین قیمت بالاتر
check(pos('معتبر ساده جدیدتر') < pos('معتبر ساده'), 'ساده‌های معتبر: جدیدترین قیمت بالاتر');
// ۴) منقضی‌ها آخر
check(pos('نردبان منقضی') > pos('معتبر ویژه') && pos('ویژه منقضی') > pos('معتبر ویژه'), 'منقضی‌ها همه بعد از معتبرها');
// ۵) بی‌مهر قیمت = منقضی (آخرین‌ها)
check(pos('بی‌مهر قیمت') > pos('معتبر ساده'), 'بی‌مهر قیمت منقضی شمرده می‌شود (پایین)');
// ۶) در میان منقضی‌ها هم نردبان > ویژه
check(pos('نردبان منقضی') < pos('ویژه منقضی'), 'منقضی‌ها: نردبان > ویژه');

if (failures.length) {
  console.log(`\n✗ TEST FAIL — ${failures.length} خطا`);
  process.exit(1);
}
console.log('\n✅ TEST PASS — فرمول سورت fresh-first مطابق خواستهٔ مالک');
