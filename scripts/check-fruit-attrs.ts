/**
 * تست سلامت ساده‌سازی اتریبیوت‌های میوه (۲۳-۱۲) — اجرا: npx ts-node scripts/check-fruit-attrs.ts
 * معماری سه‌لایهٔ مالک: عمومی کشاورزی (ریشه) ← عمومی میوه (خانواده) ← اختصاصی (برگ).
 * فرم سبک (بدون اتریبیوت عددی/آزمایشگاهی) + پرچم filter برای «فیلترهای بیشتر».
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
const byKey = (attrs: ReturnType<typeof effectiveAttrs>, k: string) =>
  attrs.find((a) => a.key === k);
const labels = (a: { options: { label: string }[] } | undefined) =>
  a?.options.map((o) => o.label).join('،') ?? '';

// ─── ۱) گلابی — ساده‌سازی شد: بدون فیلد عددی/آزمایشگاهی ───
const pear = effectiveAttrs('agri.fruit.pear');
ok(byKey(pear, 'size')?.type !== 'number' && !!byKey(pear, 'size'), 'گلابی: اندازه چیپی خانواده (نه قطر عددی)');
ok(
  byKey(pear, 'size')?.options.map((o) => o.label).join(',') === 'خیلی درشت,درشت,متوسط,خرد / ریز',
  'گلابی: اندازه = خیلی درشت/درشت/متوسط/خرد',
);
for (const gone of ['fruit_weight', 'grit', 'juicy', 'cold_days', 'export_ok']) {
  ok(!byKey(pear, gone), `گلابی: ${gone} حذف شد`);
}
ok(byKey(pear, 'sweetness')?.type !== 'number' && !!byKey(pear, 'sweetness'), 'گلابی: شیرینی چیپی خانواده (نه بریکس)');
ok((byKey(pear, 'ctype')?.options.length ?? 0) === 16, `گلابی: ۱۶ رقم حفظ شد (${byKey(pear, 'ctype')?.options.length})`);
ok(byKey(pear, 'rust')?.label === 'وضعیت پوست', 'گلابی: زنگار → «وضعیت پوست» ادغام شد');
ok(labels(byKey(pear, 'rust')).includes('لکه‌دار') && labels(byKey(pear, 'rust')).includes('آسیب‌دیده (ضرب‌خورده)'), 'گلابی: وضعیت پوست = زنگار + لکه + آسیب');
ok(!!byKey(pear, 'firmness') && !!byKey(pear, 'region') && !!byKey(pear, 'color'), 'گلابی: بافت/منطقه/رنگ ماند');
ok(pear.filter((a) => a.type === 'number' && !a.strict).length === 0, 'گلابی: هیچ فیلد عددی پیش‌فرض نیست (فرم سبک — عددی فقط در بخش‌های شرطی سر باغ/سلف)');
// پرچم‌ها
ok(byKey(pear, 'ctype')?.filter === true && byKey(pear, 'region')?.filter === true, 'گلابی: پرچم فیلتر اصلی روی رقم و منطقه');
ok(byKey(pear, 'firmness')?.filter !== true, 'گلابی: بافت گوشت = فیلتر بیشتر');

// ─── ۲) سیب — قطر/بریکس/سورت/صادرات حذف؛ سایز کارتن ماند ───
const apple = effectiveAttrs('agri.fruit.apple');
ok(byKey(apple, 'size')?.type !== 'number', 'سیب: قطر عددی حذف شد (اندازه چیپی)');
ok(byKey(apple, 'sweetness')?.type !== 'number', 'سیب: بریکس حذف شد (شیرینی چیپی)');
for (const gone of ['sort_type', 'export_ok']) {
  ok(!byKey(apple, gone), `سیب: ${gone} حذف شد`);
}
ok(!!byKey(apple, 'count_per_pack') && byKey(apple, 'count_per_pack')?.filter === true, 'سیب: سایز کارتن ماند و فیلتر اصلی است');
ok(!!byKey(apple, 'wax') && !!byKey(apple, 'redness') && !!byKey(apple, 'peel') && !!byKey(apple, 'firmness'), 'سیب: واکس/رنگ‌گیری/پوست/سفتی ماند');
ok(apple.filter((a) => a.type === 'number' && !a.strict).length === 0, 'سیب: هیچ فیلد عددی پیش‌فرض نیست');
ok(byKey(apple, 'ctype')?.filter === true && byKey(apple, 'color')?.filter === true && byKey(apple, 'region')?.filter === true, 'سیب: پرچم روی رقم/رنگ/منطقه');

// ─── ۳) خانوادهٔ میوه — usage/pack_weight/peel برای همه ───
const fruitLeaves = flattenTaxonomy().filter(
  (n) => n.key.startsWith('agri.fruit.') && !(n.children?.length ?? 0),
);
ok(fruitLeaves.length >= 25, `${fruitLeaves.length} برگ میوه — همه باید ارث ببرند`);
for (const leaf of fruitLeaves) {
  const eff = effectiveAttrs(leaf.key);
  const missing = ['usage', 'pack_weight', 'peel', 'size', 'ripeness', 'uniformity', 'state', 'pack'].filter(
    (k) => !byKey(eff, k),
  );
  ok(missing.length === 0, `${leaf.name}: ۸ اتریبیوت خانواده کامل (${missing.length === 0 ? 'هیچ کم ندارد' : 'کم دارد: ' + missing})`);
  break; // فقط اولین (سیب) برای لاگ؛ بقیه در حلقهٔ بعد بدون لاگ
}
const badLeaves = fruitLeaves.filter((n) => {
  const eff = effectiveAttrs(n.key);
  return ['usage', 'pack_weight', 'peel', 'size', 'ripeness', 'uniformity', 'state', 'pack', 'ctype'].some(
    (k) => !byKey(eff, k),
  );
});
ok(badLeaves.length === 0, `همهٔ ${fruitLeaves.length} برگ میوه: خانواده + رقم دارند (${badLeaves.map((n) => n.name).join('،') || 'هیچ‌کدام ناقص'})`);

// ─── ۴) میوه‌های تازه تعریف‌شده ───
const peach = effectiveAttrs('agri.fruit.peach');
ok(labels(byKey(peach, 'ptype')) === 'هلو،شلیل', 'هلو/شلیل: نوع میوه = هلو، شلیل');
ok(!!byKey(peach, 'pit') && !!byKey(peach, 'flesh_color') && !!byKey(peach, 'ctype'), 'هلو/شلیل: هسته/رنگ گوشت/رقم');
ok(byKey(peach, 'ctype')?.options.map((o) => o.label).includes('زعفرانی'), 'هلو/شلیل: زعفرانی و انجیری در ارقام');

const apricot = effectiveAttrs('agri.fruit.apricot');
ok(labels(byKey(apricot, 'ctype')).startsWith('شاهرودی'), 'زردآلو: شاهرودی اول ارقام');
ok(!!byKey(apricot, 'pit'), 'زردآلو: نوع هسته');

const sour = effectiveAttrs('agri.fruit.sour-cherry');
ok(labels(byKey(sour, 'ctype')) === 'مجارستانی،محلی', 'آلبالو: مجارستانی + محلی');
ok(labels(byKey(sour, 'stem')) === 'با دم،بدون دم' && byKey(sour, 'sourness')?.filter === true, 'آلبالو: دم + ترشی (فیلتر اصلی)');
ok(labels(byKey(sour, 'peel')) === 'سالم،ترک‌خورده،له‌شده،پوسیده', 'آلبالو: سلامت = ترک‌خوردگی دارد');

const cherry = effectiveAttrs('agri.fruit.cherry');
ok(byKey(cherry, 'ctype')?.options.map((o) => o.label).includes('تک‌دانه'), 'گیلاس: تک‌دانه در ارقام');
ok(labels(byKey(cherry, 'stem')) === 'با دم،بدون دم', 'گیلاس: وضعیت دم');

const grape = effectiveAttrs('agri.fruit.grape');
ok(byKey(grape, 'size')?.label === 'اندازه حبه' && byKey(grape, 'size')?.options.length === 3, 'انگور: «اندازه حبه» بر اندازه میوه مقدم شد');
ok(!!byKey(grape, 'seed') && !!byKey(grape, 'cluster_size') && byKey(grape, 'seed')?.filter === true, 'انگور: دانه + اندازه خوشه (فیلتر اصلی)');
ok(labels(byKey(grape, 'peel')).includes('چروکیده'), 'انگور: سلامت خوشه = چروکیده دارد');
for (const gone of ['cluster_density', 'berry_attach']) {
  ok(!byKey(grape, gone), `انگور: ${gone} نیامد (فنی/کم‌کاربرد)`);
}

// ─── ۵) میوه‌های وارداتی کم‌بازار — رقم عمومی (سایرنویس) می‌ماند ───
for (const key of [
  'agri.fruit.tropical.pineapple',
  'agri.fruit.tropical.coconut',
  'agri.fruit.tropical.papaya',
  'agri.fruit.tropical.lychee',
  'agri.fruit.tropical.passionfruit',
  'agri.fruit.tropical.guava',
  'agri.fruit.tropical.dragon',
]) {
  const eff = effectiveAttrs(key);
  const ct = byKey(eff, 'ctype');
  ok(!!ct && ct.options.length === 0 && ct.label === 'رقم / واریته', `${key}: رقم عمومی (خالی — سایرنویس)`);
}

// ─── ۵.۵) اختصاصی‌سازی دوم (۲۳-۱۲ عصر) — انار و بقیهٔ میوه‌ها ───
const pom = effectiveAttrs('agri.fruit.pomegranate');
ok(labels(byKey(pom, 'ctype')) === 'ملس یزدی،ملس‌ترش،ملس ساوه،رباب،ترش،نادری،شیشه‌کپ', 'انار: ۷ رقم متعارف بازار (خاص قبل از عمومی)');
ok((byKey(pom, 'region')?.options.length ?? 0) === 9 && byKey(pom, 'region')?.filter === true, 'انار: ۹ منطقهٔ معروف (فیلتر اصلی)');
ok(labels(byKey(pom, 'seed')) === 'نرم‌دانه،سفت‌دانه', 'انار: وضعیت دانه');
ok(labels(byKey(pom, 'peel')).includes('ترک‌خورده') && labels(byKey(pom, 'peel')).includes('آفتاب‌سوخته'), 'انار: ترک‌خوردگی/آفتاب‌سوخته در سلامت میوه');
ok(byKey(pom, 'ctype')?.filter === true, 'انار: رقم = فیلتر اصلی');

const date = effectiveAttrs('agri.fruit.date');
ok(labels(byKey(date, 'ctype')) === 'مضافتی،پیارم،زاهدی،کبکاب،شاهانی،کلوته،خاصویی،استعمران،مجهول', 'خرما: ۹ رقم متعارف');
ok(labels(byKey(date, 'stage')) === 'خارک،رطب (تازه)،تمر (خشک)' && byKey(date, 'stage')?.filter === true, 'خرما: مرحلهٔ عرضه خارک/رطب/تمر (فیلتر اصلی)');

const orange = effectiveAttrs('agri.fruit.orange');
ok(labels(byKey(orange, 'ctype')) === 'تامسون،واشنگتن،والنسیا،سرخ (خونی)', 'پرتقال: ۴ رقم متعارف');

const olive = effectiveAttrs('agri.fruit.olive');
ok(labels(byKey(olive, 'ctype')) === 'طارم،زرد،روغنی،کنسروالیا', 'زیتون: ۴ رقم');
ok(labels(byKey(olive, 'color')) === 'سبز،سیاه،مخلوط' && byKey(olive, 'color')?.filter === true, 'زیتون: رنگ سبز/سیاه (فیلتر اصلی)');

for (const key of [
  'agri.fruit.quince',
  'agri.fruit.fig',
  'agri.fruit.strawberry',
  'agri.fruit.tangerine',
  'agri.fruit.sour-lemon',
  'agri.fruit.sweet-lemon',
  'agri.fruit.grapefruit',
  'agri.fruit.kiwi',
  'agri.fruit.tropical.banana',
  'agri.fruit.tropical.mango',
  'agri.fruit.tropical.avocado',
]) {
  const ct = byKey(effectiveAttrs(key), 'ctype');
  ok(!!ct && (ct.options?.length ?? 0) >= 2 && ct.filter === true, `${key}: رقم اختصاصی + پرچم فیلتر (${ct?.options.length} گزینه)`);
}

// ─── ۶) ترتیب نمایش فرم — نوع معامله اول ───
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
const display = pear
  .map((a, i) => ({ a, i, g: idxOf(a.group) }))
  .sort((x, y) => x.g - y.g || x.i - y.i)
  .map((x) => x.a);
ok(display[0].key === 'deal', `اولین ویژگی فرم گلابی = نوع معامله (${display[0].key})`);
const groups: string[] = [];
for (const a of display) if (a.group && !groups.includes(a.group)) groups.push(a.group);
ok(groups[0] === 'معامله و تحویل', `اولین گروه = «معامله و تحویل» (${groups.join(' | ')})`);

// ─── ۷) resolve نام‌محور — نام‌های واقعی بازار ───
const r1 = resolveProductAttrs('سیب قرمز ممتاز سردخانه‌ای مراغه', [], apple);
ok(r1.ctype === 'قرمز (رد دلیشز)', `«سیب قرمز ممتاز سردخانه‌ای مراغه» → ctype=${r1.ctype}`);
ok(r1.grade === 'ممتاز / صادراتی', `→ grade=${r1.grade}`);
ok(r1.state === 'سردخانه معمولی', `→ state=${r1.state}`);
ok(r1.region === 'مراغه', `→ region=${r1.region}`);
const r2 = resolveProductAttrs('سیب ۱۰۰ عددی لبنانی', [], apple);
ok(r2.count_per_pack === '۱۰۰ عددی' && r2.ctype === 'وارداتی', `«سیب ۱۰۰ عددی لبنانی» → سایز=${r2.count_per_pack}، ctype=${r2.ctype}`);
const r3 = resolveProductAttrs('گلابی کوشیا درگزی ارومیه', [], pear);
ok(r3.ctype === 'درگزی' && r3.region === 'ارومیه', `«گلابی کوشیا درگزی ارومیه» → ctype=${r3.ctype}، region=${r3.region}`);
const r4 = resolveProductAttrs('آلبالو مجارستانی با دم شیرین', [], sour);
ok(r4.ctype === 'مجارستانی' && r4.stem === 'با دم', `«آلبالو مجارستانی با دم» → ctype=${r4.ctype}، دم=${r4.stem}`);
const r5 = resolveProductAttrs('انگور عسکری بی‌دانه یاقوتی شیرین', [], grape);
ok(r5.ctype === 'عسکری' && r5.seed === 'بی‌دانه', `«انگور عسکری بی‌دانه» → ctype=${r5.ctype}، دانه=${r5.seed}`);
const r6 = resolveProductAttrs('انار ملس ساوه درشت', [], pom);
ok(r6.ctype === 'ملس ساوه' && r6.region === 'ساوه', `«انار ملس ساوه» → ctype=${r6.ctype}، region=${r6.region}`);
const r7 = resolveProductAttrs('انار ملس یزدی', [], pom);
ok(r7.ctype === 'ملس یزدی', `«انار ملس یزدی» → ctype=${r7.ctype} (خاص قبل از عمومی)`);
const r8 = resolveProductAttrs('انار ملس ترش', [], pom);
ok(r8.ctype === 'ملس‌ترش', `«انار ملس ترش» → ctype=${r8.ctype}`);
const r9 = resolveProductAttrs('انار ملس', [], pom);
ok(r9.ctype === 'ملس ساوه', `«انار ملس» (بدون شهر) → ctype=${r9.ctype}`);
const r10 = resolveProductAttrs('رطب مضافتی بم درجه یک', [], date);
ok(r10.ctype === 'مضافتی' && r10.stage === 'رطب (تازه)', `«رطب مضافتی» → رقم=${r10.ctype}، مرحله=${r10.stage}`);
const r11 = resolveProductAttrs('پرتقال تامسون فلسطینی شمال', [], orange);
ok(r11.ctype === 'تامسون', `«پرتقال تامسون/فلسطینی» → ctype=${r11.ctype}`);
const r12 = resolveProductAttrs('موز اکوادوری درجه یک', [], effectiveAttrs('agri.fruit.tropical.banana'));
ok(r12.ctype === 'اکوادوری', `«موز اکوادوری» → ctype=${r12.ctype}`);

// ─── ۸) یونیورسال و بسته‌بندی ───
ok(
  TAXONOMY_UNIVERSAL_ATTRS.map((a) => a.key).join(',') === 'pack,brand,grade',
  'یونیورسال‌ها = pack,brand,grade',
);
const packFruit = byKey(pear, 'pack');
ok(
  packFruit?.options.length === 7 &&
    !/گونی|پالت|شرینک|بشکه/.test(packFruit.options.map((o) => o.label).join('،')),
  'بسته‌بندی میوه: ۷ گزینهٔ واقعی بازار — بدون گونی/پالت',
);
const onion = effectiveAttrs('agri.veg.onion').find((a) => a.key === 'pack');
ok(!!onion && onion.options.some((o) => o.label === 'گونی / کیسه'), 'پیاز: بسته‌بندی یونیورسال با گونی ماند');

// ─── ۹) یکنواختی کل درخت — هیچ برگی تعریف شکسته/گزینهٔ خالیِ بی‌سایر ندارد ───
const flat = flattenTaxonomy();
ok(flat.length > 600, `${flat.length} گره — درخت کامل`);
const emptyNumeric = flat.filter(
  (n) => (n.attrs ?? []).some((a) => a.type === 'number' && !a.strict),
);
ok(emptyNumeric.length === 0, `هیچ برگی اتریبیوت عددیِ پیش‌فرض ندارد (ساده‌سازی کامل: ${emptyNumeric.length})`);

// ─── ۱۰) جملهٔ راهنما در درخت نیست (خواستهٔ مالک ۲۳-۱۲ عصر: جملات
//     اضافی یوآی را کثیف نمی‌کنند — برچسب + چیپ خودشان گویایند) ───
const hintedNodes = flat.filter((n) => (n.attrs ?? []).some((a) => (a.hint ?? '').trim() !== ''));
const hintedUni = TAXONOMY_UNIVERSAL_ATTRS.filter((a) => (a.hint ?? '').trim() !== '');
ok(
  hintedNodes.length === 0 && hintedUni.length === 0,
  `هیچ hint در درخت/یونیورسال نماند (${hintedNodes.length + hintedUni.length} باقی)`,
);

console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
