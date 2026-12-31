#!/usr/bin/env node
/**
 * تست واحد موتور جستجوی فارسی — scripts/test-search-fa.mjs
 * روی dist کامپایل‌شده اجرا می‌شود (nest build) — همان کدی که سرو می‌شود.
 * سنجه‌ها از باگ‌های واقعی پروداکشن ۳۱-۱۲ آمده‌اند.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { normalizeFa, tokenizeSearch, tokenVariants, buildSearchPlan } = require('../dist/common/search-fa.js');

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
}

/** شبیه‌ساز تطبیق شرط L1 روی یک «نام محصول» — همان کاری که $regex مونگو می‌کند */
function matchesL1(where, name, field = 'productName') {
  const evalCond = (cond, val) => {
    if (cond == null) return true;
    if ('contains' in (cond[field] ?? {})) return val.includes(cond[field].contains);
    if (cond.AND) return cond.AND.every((c) => evalCond(c, val));
    if (cond.OR) return cond.OR.some((c) => evalCond(c, val));
    // شرط روی فیلد دیگر (مثل subCategoryId) — در این تست فقط نام مهم است
    if (field in cond) {
      const f = cond[field];
      if ('contains' in f) return val.includes(f.contains);
    }
    return true;
  };
  return evalCond(where, name);
}

console.log('── نرمال‌سازی ──');
check('ي عربی → ی فارسی', normalizeFa('كابل مفتولي') === 'کابل مفتولی');
check('ارقام فارسی → لاتین', normalizeFa('۳در ۶') === '3در 6');
check('ارقام عربی → لاتین', normalizeFa('٣در ٦') === '3در 6');
check('نیم‌فاصله → فاصله (توکن‌پذیر)', normalizeFa('لوازم\u200cآرایشی') === 'لوازم آرایشی');
check('اعراب/کشیده حذف', normalizeFa('کابـــل') === 'کابل');
check('علائم → فاصله', normalizeFa('کابل، 3در؛6!') === 'کابل 3در 6');
check('لاتین lowercase', normalizeFa('IPhone 15') === 'iphone 15');
check('خالی', normalizeFa('   ') === '');

console.log('── توکن‌سازی ──');
check('واژهٔ توقفی «قیمت» حذف', !tokenizeSearch('قیمت کابل').includes('قیمت'));
check('باگ اصلی مالک: توکن‌های معنادار باقی می‌مانند',
  JSON.stringify(tokenizeSearch('قیمت کابل 3در 6 مفتولی افق البرز')) === JSON.stringify(['کابل', '3در', '6', 'مفتولی', 'افق', 'البرز']),
  JSON.stringify(tokenizeSearch('قیمت کابل 3در 6 مفتولی افق البرز')));
check('کل-توقفی → فالبک خود واژه', JSON.stringify(tokenizeSearch('قیمت')) === JSON.stringify(['قیمت']));
check('توکن تک‌حرفی حذف (عدد نه)', !tokenizeSearch('کابل ب 6').includes('ب'));
check('توکن رقمی تک‌نویسه می‌ماند', tokenizeSearch('کابل 6').includes('6'));
check('نیم‌فاصله دو توکن', JSON.stringify(tokenizeSearch('لوازم\u200cآرایشی')) === JSON.stringify(['لوازم', 'آرایشی']));
check('سقف ۸ توکن', tokenizeSearch('یک دو سه چهار پنج شش هفت نه ده').length === 8);

console.log('── واریانت‌ها ──');
check('رقم لاتین → فارسی هم امتحان می‌شود', tokenVariants('3در').some((v) => v === '۳در'));
check('ی → ي عربی', tokenVariants('مفتولی').some((v) => v === 'مفتولي'.normalize ? v : v) && tokenVariants('مفتولی').includes('مفتولي'));
check('ک → ك عربی', tokenVariants('کابل').includes('كابل'));
check('فرم اصلی همیشه اول', tokenVariants('کابل')[0] === 'کابل');
check('سقف ۶ فرم', tokenVariants('0ی1ک2').length <= 6);

console.log('── باگ‌های واقعی پروداکشن (L1 روی نام واقعی) ──');
const NAME = 'کابل 3در 6 مفتولی افق البرز';
const cases = [
  ['قیمت کابل 3در 6 مفتولی افق البرز', 'عبارت پیشنهادی خود سایت (باگ مالک)'],
  ['کابل 3در 6 مفتولی افق البرز', 'عنوان دقیق'],
  ['کابل مفتولی افق البرز', 'جابه‌جایی/حذف واژه'],
  ['کابل مفتولی', 'زیرمجموعهٔ واژه‌ها'],
  ['کابل افق البرز', 'دو واژهٔ پراکنده'],
  ['کابل ۳در 6', 'رقم فارسی ۳'],
  ['كابل مفتولي', 'حروف عربی ك/ي'],
  ['کابل 3در', 'پیشوند تایپ'],
  ['البرز افق مفتولی 6 3در کابل', 'ترتیب کاملاً برعکس'],
];
for (const [q, label] of cases) {
  const plan = buildSearchPlan(q);
  check(label, matchesL1(plan.whereAll, NAME), `q=«${q}»`);
}

console.log('── موارد نباید بی‌جهت بخورند ──');
const planNeg = buildSearchPlan('کابل مفتولی افق البرز');
check('نام بی‌ربط نمی‌خورد', !matchesL1(planNeg.whereAll, 'سیب قرمز ارومیه'));
check('یک واژهٔ غایب کافی است برای نخوردن', !matchesL1(planNeg.whereAll, 'کابل مفتولی شاهی'));
const planApple = buildSearchPlan('قیمت سیب');
check('«قیمت سیب» → فقط سیب مطابق می‌خورد', matchesL1(planApple.whereAll, 'سیب قرمز ارومیه') && !matchesL1(planApple.whereAll, 'کابل 3در 6 مفتولی افق البرز'));

console.log('── ساختار شرط‌ها ──');
const p1 = buildSearchPlan('کابل 3در');
check('L1 = AND دو توکن', Array.isArray(p1.whereAll.AND) && p1.whereAll.AND.length === 2);
check('L2 = OR فرم‌ها', Array.isArray(p1.whereAny.OR) && p1.whereAny.OR.length >= 2);
check('پرس‌وجوی خالی → null', buildSearchPlan('   ').whereAll === null && buildSearchPlan('').whereAll === null);
const pSingle = buildSearchPlan('قیمت');
check('کل-توقفی: فالبک contains', pSingle.whereAll != null && 'OR' in pSingle.whereAll, JSON.stringify(pSingle.whereAll));
check('whereAll تک‌توکنی = OR فرم‌هایش (بدون AND بی‌جهت)',
  Array.isArray(buildSearchPlan('کابل').whereAll.OR) && buildSearchPlan('کابل').whereAll.OR.length === 2);

console.log(`\n════ نتیجه: ${pass} PASS / ${fail} FAIL ════`);
process.exit(fail > 0 ? 1 : 0);
