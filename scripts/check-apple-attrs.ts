/**
 * تست سلامت بهینه‌سازی سیب (۲۲-۱۲) — اجرا: npx ts-node scripts/check-apple-attrs.ts
 * خروجی انسانی: زنجیرهٔ effectiveAttrs سیب، خروجی resolve نام‌محور، و فیلتر باند.
 */
import {
  effectiveAttrs,
  flattenTaxonomy,
} from '../src/admin/ads-report/taxonomy-v2';
import { resolveProductAttrs } from '../src/admin/ads-report/ads-report.service';
import { TAXONOMY_UNIVERSAL_ATTRS } from '../src/admin/ads-report/taxonomy-attrs/universal';

let fail = 0;
const ok = (cond: boolean, msg: string) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${msg}`);
  if (!cond) fail++;
};

// ۱) یونیورسال‌ها: فقط pack/brand/grade — country حذف شده
ok(
  TAXONOMY_UNIVERSAL_ATTRS.map((a) => a.key).join(',') === 'pack,brand,grade',
  `یونیورسال‌ها = pack,brand,grade (بدون country)`,
);

const apple = effectiveAttrs('agri.fruit.apple');
const keyOf = (k: string) => apple.find((a) => a.key === k);

// ۲) کلیدهای ادغام/حذف
ok(!keyOf('country'), 'country در زنجیرهٔ سیب نیست');
ok(!keyOf('diameter'), 'diameter حذف شد (ادغام در size)');
ok(!keyOf('brix'), 'brix حذف شد (ادغام در sweetness)');
ok(keyOf('size')?.type === 'number', 'size حالا عددی است (قطر میوه)');
ok((keyOf('size')?.bands ?? []).length === 7, 'size = ۷ باند قطر');
ok(keyOf('sweetness')?.type === 'number', 'sweetness حالا عددی است (بریکس)');
ok(!!keyOf('count_per_pack'), 'count_per_pack (تعداد عدد در بسته) اضافه شد');

// ۳) پوشش pack میوه‌ای
const pack = keyOf('pack');
ok(
  pack?.options.map((o) => o.label).join('،') ===
    'فله (بدون بسته‌بندی)،کارتن،جامد،سبد،سایر',
  `pack سیب = فله/کارتن/جامد/سبد/سایر — نه گونی/بشکه/پالت`,
);
ok(
  !pack?.options.some((o) => ['گونی / کیسه', 'بشکه / بانس', 'پالت / شرینک'].includes(o.label)),
  'گزینه‌های غیرمیوه‌ای (گونی/بشکه/پالت) در pack سیب نیستند',
);
const pear = effectiveAttrs('agri.fruit.pear').find((a) => a.key === 'pack');
ok(
  pear?.options.map((o) => o.label).join('،') ===
    'فله (بدون بسته‌بندی)،کارتن،جامد،سبد،سایر',
  'pack گلابی هم همان پوشش میوه را به ارث برده',
);
const onion = effectiveAttrs('agri.veg.onion').find((a) => a.key === 'pack');
ok(
  !!onion && onion.options.some((o) => o.label === 'گونی / کیسه'),
  'پیاز (خارج میوه) همچنان pack یونیورسال با گونی دارد',
);

// ۴) رقم سیب — وارداتی بین رقم‌ها؛ لبنانی جزو matchها
const ctype = keyOf('ctype');
ok(!!ctype?.options.some((o) => o.label === 'وارداتی'), 'رقم «وارداتی» بین رقم‌ها هست');
ok(
  !ctype?.options.some((o) => o.label.includes('لبنانی /')),
  'برچسب قدیمی «لبنانی / وارداتی» نیست',
);
ok(
  ctype?.options.find((o) => o.label === 'وارداتی')?.match.includes('لبنانی') === true,
  '«لبنانی» به matchهای وارداتی وصل است (نام‌های قدیمی resolve می‌شوند)',
);

// ۵) ترتیب نمایش — همان مرتب‌سازی فرانت (chainAttrs): گروه از
// ATTR_GROUP_ORDER، درون گروه پایدار روی ایندکس. نوع معامله باید اول باشد
const FE_ATTR_GROUP_ORDER = [
  'معامله و تحویل',
  'مشخصات کالا',
  'کیفیت و بسته‌بندی',
  'مشخصات میوه',
  'تولید و مبدأ',
  'خرید سر باغ',
  'پیش‌خرید (سلف)',
];
const gIdx = new Map<string, number>();
let nextUnknown = FE_ATTR_GROUP_ORDER.length;
const idxOf = (g?: string) => {
  if (!g) return nextUnknown + 100;
  const k = FE_ATTR_GROUP_ORDER.indexOf(g);
  if (k >= 0) return k;
  if (!gIdx.has(g)) gIdx.set(g, nextUnknown++);
  return gIdx.get(g)!;
};
const display = apple
  .map((a, i) => ({ a, i, g: idxOf(a.group) }))
  .sort((x, y) => x.g - y.g || x.i - y.i)
  .map((x) => x.a);
ok(display[0].key === 'deal', `اولین ویژگی فرم = نوع معامله (${display[0].key})`);
const groups: string[] = [];
for (const a of display) if (a.group && !groups.includes(a.group)) groups.push(a.group);
ok(
  groups[0] === 'معامله و تحویل',
  `اولین گروه = «معامله و تحویل» (ترتیب: ${groups.join(' | ')})`,
);
const inDeal = display.filter((a) => a.group === 'معامله و تحویل').map((a) => a.key);
ok(inDeal[0] === 'deal', `در بخش معامله: اول نوع معامله (${inDeal.join(',')})`);
const qIdx = groups.indexOf('کیفیت و بسته‌بندی');
ok(
  qIdx >= 0 && qIdx < groups.indexOf('مشخصات میوه'),
  '«کیفیت و بسته‌بندی» (با درجه کیفیت) بالاتر از «مشخصات میوه»',
);
const inQ = display.filter((a) => a.group === 'کیفیت و بسته‌بندی').map((a) => a.key);
ok(
  inQ[0] === 'pack' && inQ[1] === 'grade',
  `در «کیفیت و بسته‌بندی»: اول بسته‌بندی، بعد درجه کیفیت (${inQ.join(',')})`,
);
const inK = display.filter((a) => a.group === 'مشخصات کالا').map((a) => a.key);
ok(
  inK[0] === 'size' && inK[1] === 'ctype',
  `در «مشخصات کالا»: قطر قبل از رقم (${inK.join(',')})`,
);

// ۶) resolve نام‌محور — نام واقعی بازار
const r1name = 'سیب قرمز ممتاز سردخانه‌ای مراغه';
const r1 = resolveAttrs(r1name, apple);
ok(r1.ctype === 'قرمز (رد دلیشز)', `«سیب قرمز ممتاز سردخانه‌ای مراغه» → ctype=${r1.ctype}`);
ok(r1.grade === 'ممتاز / صادراتی', `→ grade=${r1.grade}`);
ok(r1.state === 'سردخانه معمولی', `→ state=${r1.state}`);
ok(r1.region === 'مراغه', `→ region=${r1.region}`);

const r2 = resolveAttrs('سیب ۱۰۰ عددی لبنانی', apple);
ok(r2.count_per_pack === '۱۰۰ عددی', `«سیب ۱۰۰ عددی» → count_per_pack=${r2.count_per_pack}`);
ok(r2.ctype === 'وارداتی', `«لبنانی» → ctype=${r2.ctype}`);

const r3 = resolveAttrs('سیب شیرین عباسی سلماس', apple);
ok(r3.ctype === 'عباسی', `«عباسی» → ctype=${r3.ctype}`);
ok(r3.region === 'سلماس', `«سلماس» → region=${r3.region}`);

// ۷) مقدار دستی عددی + باند
const feat = [{ key: 'size', value: '78' }];
const rf = resolveProductAttrs('سیب قرمز', feat, apple);
ok(rf.size === '78', `features size=78 → خام=${rf.size}`);
const sizeAttr = keyOf('size')!;
const band = (sizeAttr.bands ?? []).find(
  (b) => (b.from ?? -Infinity) <= 78 && 78 < (b.to ?? Infinity),
);
ok(band?.label === '۷۵ تا ۸۰', `78 → باند «${band?.label}»`);

// ۸) deal پیش‌فرض در تعریف agri هست
ok(
  effectiveAttrs('agri').some((a) => a.key === 'deal' && a.options.some((o) => o.label === 'بار آماده')),
  'deal با گزینهٔ «بار آماده» در سطح agri هست',
);

// ۹) هیچ برگ دیگری اشتباهی pack میوه‌ای نگرفته (فقط زنجیرهٔ میوه)
const flat = flattenTaxonomy();
const fruitLeaf = flat.find((n) => n.key === 'agri.fruit.pear')!;
const vegLeaf = flat.find((n) => n.key === 'agri.veg.potato')!;
ok(
  !fruitLeaf.attrs?.length && !vegLeaf.attrs?.length,
  'برگ‌های غیرسیب attrs خودشان خالی است (همه ارثی)',
);

console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);

function resolveAttrs(name: string, attrs: typeof apple) {
  return resolveProductAttrs(name, [], attrs);
}
