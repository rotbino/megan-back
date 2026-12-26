#!/usr/bin/env node
/**
 * test:buy-request-location (۲۷-۱۲ — خواستهٔ مالک): «شهر بصورت پیشفرض همان
 * شهر خریدار هست؛ اگرم به هر دلیل ثبت نشده همان رو بهش بده»
 *
 * تست واحدِ منطق مکان درخواست خرید — بدون دیتابیس (Prisma موک):
 *   ۱) ثبت بدون مکان + پروفایل خریدار دارای استان/شهر → رکورد با شهر خریدار
 *   ۲) ثبت بدون مکان + پروفایل بی‌مکان → رکورد بی‌مکان (بدون خطا)
 *   ۳) ثبت با جفت ناقص → همان خطای CITY_REQUIRED قبل
 *   ۴) ثبت با مکان صریح → همان مکان صریح
 *   ۵) فالبک پروفایلِ نامعتبر (شهر حذف/غیرفعال) → بی‌مکان، بدون بستن ثبت
 *   ۶) toDto: درخواست بی‌مکان → شهر/استان/شناسه‌های خودِ خریدار
 *   ۷) toDto: درخواست دارای مکان → مکان خودش
 *   ۸) hydrateNames: نام شهر خریدار در نقشه‌ها هست (فالبک نام پیدا می‌کند)
 *   ۹) getSuggestedBuyers: درخواست بی‌مکان امتیاز مکانِ شهر خریدار می‌گیرد
 *
 * اجرا: npx nest build && node scripts/test-buy-request-location.mjs
 */
import { BuyRequestsService } from '../dist/buy-requests/buy-requests.service.js';

// ── موک‌ها ──────────────────────────────────────────────────────────────────
const created = [];
let nextId = 4242;

const cityDB = {
  77: { id: 77, province_id: 7, city_name: 'کرج', is_active: true },
  78: { id: 78, province_id: 7, city_name: 'قدیم‌شده', is_active: false }, // نامعتبر
};
const provinceDB = {
  7: { id: 7, province_name: 'البرز', is_active: true },
};

const prisma = {
  user: {
    findUnique: async ({ where }) =>
      where.id === 'u-buyer-ok'
        ? { id: 'u-buyer-ok', provinceId: 7, cityId: 77 }
        : where.id === 'u-buyer-deadcity'
          ? { id: 'u-buyer-deadcity', provinceId: 7, cityId: 78 }
          : { id: where.id, provinceId: null, cityId: null },
    findMany: async ({ where }) => {
      const all = [
        { id: 'u-buyer-ok', firstName: 'علی', lastName: 'یک', isVerified: true, userName: 'buyer_ok', provinceId: 7, cityId: 77 },
        { id: 'u-buyer-no', firstName: 'بد', lastName: 'مکان', isVerified: false, userName: 'buyer_no', provinceId: null, cityId: null },
      ];
      return all.filter((u) => where.id.in.includes(u.id));
    },
  },
  good: { findFirst: async () => null },
  counter: { upsert: async () => ({ seq: nextId++ }) },
  buyRequest: {
    create: async ({ data }) => {
      created.push(data);
      return { ...data, createdAt: new Date(), status: data.status };
    },
  },
};

const cache = { invalidateTag: () => undefined };
const categories = {
  representativeBuskolId: async () => 1035,
  getCategoryById: async () => ({ id: 1035, category_name: 'پسته', unit: 'کیلوگرم' }),
  getNameMap: async () =>
    new Map([
      [1035, { category_name: 'پسته', slug: 'pistachio' }],
    ]),
  getAllCategories: async () => [{ id: 1035, parent_id: null, children: [] }],
  getSubtreeIds: async () => [1035],
  searchCategoryIds: async () => [],
};
const locations = {
  getCityById: async (id) => cityDB[id] ?? null,
  getProvinceById: async (id) => provinceDB[id] ?? null,
  getNames: async (provinceIds, cityIds) => ({
    provinces: new Map(provinceIds.map((id) => [id, provinceDB[id]?.province_name ?? `استان?${id}`])),
    cities: new Map(cityIds.map((id) => [id, cityDB[id]?.city_name ?? `شهر?${id}`])),
  }),
};
const activeUsers = { activeUserWhere: async () => ({ userId: { notIn: [] } }) };
const svc = new BuyRequestsService(prisma, cache, categories, locations, {}, {}, activeUsers);

let pass = 0;
let fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) {
    pass++;
    console.log(`  ✔ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ''}`);
  }
};

// ── ۱) پیش‌فرض شهر خریدار ──────────────────────────────────────────────────
created.length = 0;
await svc.createBuyRequest({ id: 'u-buyer-ok', phone: '09', role: 'USER' }, {
  v2Key: 'x', requirementAmount: 500,
});
check('۱) ثبت بدون مکان → استان/شهر پروفایل خریدار روی رکورد', created[0]?.provinceId === 7 && created[0]?.cityId === 77,
  JSON.stringify(created[0]));

// ── ۲) خریدار بی‌مکان → بی‌مکان، بدون خطا ──────────────────────────────────
created.length = 0;
await svc.createBuyRequest({ id: 'u-buyer-no', phone: '09', role: 'USER' }, {
  v2Key: 'x', requirementAmount: 100,
});
check('۲) پروفایل بی‌مکان → رکورد بی‌مکان (بدون خطا)', created[0]?.provinceId == null && created[0]?.cityId == null,
  JSON.stringify(created[0]));

// ── ۳) جفت ناقص → همان خطای قبلی ───────────────────────────────────────────
let threw = null;
try {
  await svc.createBuyRequest({ id: 'u-buyer-ok', phone: '09', role: 'USER' }, {
    v2Key: 'x', requirementAmount: 5, cityId: 77,
  });
} catch (e) {
  threw = e;
}
check('۳) جفت ناقص → خطای CITY_REQUIRED', threw?.response?.code === 'CITY_REQUIRED' || /کامل انتخاب/.test(String(thrown?.message)),
  String(threw?.message ?? threw));

// ── ۴) مکان صریح → همان مکان ───────────────────────────────────────────────
created.length = 0;
await svc.createBuyRequest({ id: 'u-buyer-no', phone: '09', role: 'USER' }, {
  v2Key: 'x', requirementAmount: 5, provinceId: 7, cityId: 77,
});
check('۴) مکان صریح → همان مکان روی رکورد', created[0]?.provinceId === 7 && created[0]?.cityId === 77);

// ── ۵) پروفایل نامعتبر (شهر غیرفعال) → بی‌مکان، ثبت باز می‌ماند ─────────────
created.length = 0;
await svc.createBuyRequest({ id: 'u-buyer-deadcity', phone: '09', role: 'USER' }, {
  v2Key: 'x', requirementAmount: 5,
});
check('۵) شهر غیرفعالِ پروفایل → بی‌مکان (ثبت نبسته شد)', created[0]?.provinceId == null && created[0]?.cityId == null,
  JSON.stringify(created[0]));

// ── ۶/۷/۸) toDto + hydrateNames ─────────────────────────────────────────────
const rows = [
  { id: 1, name: 'اکبری', categoryId: 1035, requirementAmount: 5, unit: 'کیلوگرم', userId: 'u-buyer-ok', provinceId: null, cityId: null, createdAt: new Date() },
  { id: 2, name: 'فندقی', categoryId: 1035, requirementAmount: 5, unit: 'کیلوگرم', userId: 'u-buyer-no', provinceId: 8, cityId: 88, createdAt: new Date() },
];
const names = await svc.hydrateNames(rows);
const dto1 = svc.toDto(rows[0], names);
const dto2 = svc.toDto(rows[1], names);
check('۶) درخواست بی‌مکان → شهر خودِ خریدار (کرج)', dto1.city === 'کرج' && dto1.province === 'البرز', JSON.stringify({ city: dto1.city, province: dto1.province }));
check('۶b) شناسه‌های فالبک هم شهر خریدارند', dto1.provinceId === 7 && dto1.cityId === 77);
check('۷) درخواست دارای مکان → مکان خودش', dto2.city === `شهر?88` && dto2.province === `استان?8`, JSON.stringify({ city: dto2.city, province: dto2.province }));
check('۸) نقشهٔ نام‌ها شهر خریدار را دارد', names.cities.get(77) === 'کرج' && names.provinces.get(7) === 'البرز');

// ── ۹) امتیاز مکانِ خریداران پیشنهادی ───────────────────────────────────────
const flat = new Map([[1035, { parent: null }]]);
const productSameCity = {
  productName: 'پسته اکبری', subCategoryId: 1035, stock: 900, minSaleAmount: 100,
  provinceId: 7, cityId: 77, unit: 'کیلوگرم',
};
const scoreWithLoc = svc.scoreRequestMatch(productSameCity, {
  name: 'اکبری', categoryId: 1035, requirementAmount: 500, unit: 'کیلوگرم',
  provinceId: 7, cityId: 77, // فالبکِ سرویس در getSuggestedBuyers همین جفت را می‌سازد
}, flat);
const scoreNoLoc = svc.scoreRequestMatch(productSameCity, {
  name: 'اکبری', categoryId: 1035, requirementAmount: 500, unit: 'کیلوگرم',
  provinceId: null, cityId: null,
}, flat);
check('۹) امتیاز مکان با فالبک: ۱۵ (هم‌شهر) — قبلاً بدون فالبک ۰ می‌شد',
  scoreWithLoc.score - scoreNoLoc.score === 15,
  `${scoreWithLoc.score} vs ${scoreNoLoc.score}`);

console.log(`\nنتیجه: ${pass} ✔ / ${fail} ✗`);
process.exit(fail ? 1 : 0);
