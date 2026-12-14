/**
 * ─── اتریبیوت‌های شاخهٔ کشاورزی (agri) — بازنگری عمیق (۱۴-۱۲) ────────────────
 *
 * هدف: عمده‌خر در هر زیرشاخه فیلترهای تخصصی همان بازار را ببیند —
 * انگار سال‌ها روی هر دسته جدا کار شده باشد. قواعد:
 *  • تعریف‌های درون‌خطی برگ‌های پایلوت (سیب/پسته/خرما/زعفران/برنج/…) در
 *    taxonomy-v2.ts سر جای خودشان ماندند — اینجا گره‌های تکمیلی و خانواده‌ها؛
 *  • خانواده‌ها attr عمومیِ همهٔ فرزندان (میوه: سورت/کاربرد؛ صیفی: کشت/بازار
 *    مصرف؛ خشکبار: سال برداشت/بازار؛ غلات: دیم/آبی + کلشه/پاک + انبار)؛
 *  • برگ‌ها فقط attr تخصصی خودشان (رقم/واریتهٔ واقعی بازار ایران)؛
 *  • یونیورسال‌های ریشه (بسته‌بندی/برند/درجه/کشور مبدأ) به‌ارث رسیده و تکرار نشده‌اند.
 *
 * گزینه‌ها از نام‌های واقعی آگهی‌های عمده در بازار ایران (باسکول/ایمچ) —
 * «match» توکن‌هایی است که در نام آزاد آگهی واقعاً می‌آید.
 */

import type { TaxonomyAttr } from '../taxonomy-v2';
import { TAXONOMY_UNIVERSAL_ATTRS } from './universal';

export const AGRI_ATTRS: Record<string, TaxonomyAttr[]> = {
  "agri": [
    ...TAXONOMY_UNIVERSAL_ATTRS,
    {
      "key": "season",
      "label": "فصل برداشت",
      "options": [
        { "label": "بهار", "match": ["بهار"] },
        { "label": "تابستان", "match": ["تابستان"] },
        { "label": "پاییز", "match": ["پاییز"] },
        { "label": "زمستان / انبار", "match": ["زمستان", "انبار"] }
      ]
    }
,    {
      "key": "origin",
      "label": "خاستگاه",
      "options": [
        { "label": "شمال (گیلان/مازندران)", "match": ["گیلان", "مازندران"] },
        { "label": "جنوب (هرمزگان/خوزستان)", "match": ["هرمزگان", "خوزستان"] },
        { "label": "وسط (اصفهان/یزد)", "match": ["اصفهان", "یزد"] },
        { "label": "آذربایجان", "match": ["آذربایجان", "تبریز"] }
      ]
    }
,    {
      "key": "usage",
      "label": "بازار مصرف",
      "options": [
        { "label": "مصرف تازه", "match": ["مصرفی", "تازه"] },
        { "label": "صنایع غذایی", "match": ["صنایع غذایی"] },
        { "label": "صادرات", "match": ["صادرات", "صادراتی"] }
      ]
    }
  ],
  // ─── میوه — فیلترهای عمده‌فروشی سبد خرید عمده‌خر ─────────────────────────────
  'agri.fruit': [
    {
      key: 'size',
      label: 'سورت / اندازه',
      hint: 'در بازار عمده، سورت‌بندی قیمتمحور است',
      options: [
        { label: 'سورت ۱ (درشت)', match: ['سورت 1', 'سورت یک', 'درشت'] },
        { label: 'سورت ۲ (متوسط)', match: ['سورت 2', 'سورت دو', 'متوسط'] },
        { label: 'سورت ۳ (ریز / دوپیچ)', match: ['سورت 3', 'ریز', 'دوپیچ'] },
        { label: 'کنسولی (بی‌سورت)', match: ['کنسولی', 'کنسول'] },
      ],
    },
    {
      key: 'usage',
      label: 'بازار مصرف',
      hint: 'مقصد بار: مصرف تازه، صنایع یا صادرات',
      options: [
        { label: 'مصرف تازه (بازار داخلی)', match: ['مصرفی', 'بازار داخلی', 'تازه خوری'] },
        { label: 'صادراتی', match: ['صادرات', 'صادراتی'] },
        { label: 'صنایع (آبگیری / کنسانتره)', match: ['کارخانهای', 'صنایع', 'آبگیری'] },
        { label: 'فرآوری / خشکبار', match: ['فرآوری'] },
      ],
    },
  ],
  'agri.fruit.pear': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'نیشاپوری', match: ['نیشاپوری'] },
        { label: 'هندی', match: ['هندی'] },
        { label: 'لئونتی (علفی)', match: ['لئونتی', 'علفی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.quince': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'سفید (ورامین)', match: ['سفید', 'ورامین'] },
        { label: 'زرد (ماه‌دمی)', match: ['زرد', 'وزرد'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.peach': [
    {
      key: 'ctype',
      label: 'رقم / نوع',
      options: [
        { label: 'هلو زرد', match: ['هلو زرد', 'زرد'] },
        { label: 'هلو سفید', match: ['هلو سفید', 'سفید'] },
        { label: 'انجیری', match: ['انجیری'] },
        { label: 'شلیل', match: ['شلیل'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.apricot': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'شهربانی', match: ['شهربانی'] },
        { label: 'قوییج (علینقط)', match: ['قوییج', 'علینقط'] },
        { label: 'نورانی', match: ['نورانی'] },
        { label: 'سایر', match: [] },
      ],
    },
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'تازه‌خوری', match: ['تازه'] },
        { label: 'قیسی / خشکبار', match: ['قیسی', 'خشکبار', 'خشک'] },
      ],
    },
  ],
  'agri.fruit.sour-cherry': [
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'آلبالو (مربا / آبگیری)', match: ['آلبالو', 'مربا', 'آبگیری'] },
        { label: 'مصرف تازه', match: ['تازه'] },
      ],
    },
  ],
  'agri.fruit.cherry': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'تالار (شیرین)', match: ['تالار'] },
        { label: 'مشتکی (تیره)', match: ['مشتکی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.grape': [
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'مصرف تازه (خوراکی)', match: ['تازه'] },
        { label: 'شیره / دوشاب', match: ['شیره', 'دوشاب'] },
        { label: 'کشمش / فرآینی', match: ['کشمش', 'فرآینی'] },
      ],
    },
  ],
  'agri.fruit.pomegranate': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'ملس ساوه', match: ['ملس', 'ساوه'] },
        { label: 'رب (ترش)', match: ['رب', 'ترش'] },
        { label: 'شیشه‌سفید', match: ['شیشه', 'سفید'] },
        { label: 'برساوک (سرخ)', match: ['برساوک'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.strawberry': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'کاماروسا', match: ['کاماروسا'] },
        { label: 'سلوا', match: ['سلوا'] },
        { label: 'گاویوتا', match: ['گاویوتا'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.orange': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'تامسون', match: ['تامسون'] },
        { label: 'واشنگتن ناول', match: ['واشنگتن', 'ناول'] },
        { label: 'بلاد (خونی)', match: ['بلاد', 'خونی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.tangerine': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'تنگرین (شکرخورما)', match: ['شکرخورما', 'تنگرین'] },
        { label: 'نابل', match: ['نابل'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.sour-lemon': [
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'آبلیمو / آبگیری', match: ['آبلیمو', 'آبگیری'] },
        { label: 'مصرف تازه', match: ['تازه'] },
      ],
    },
  ],
  'agri.fruit.sweet-lemon': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'معطر (سراوان)', match: ['معطر', 'سراوان'] },
        { label: 'عادی', match: ['عادی'] },
      ],
    },
  ],
  'agri.fruit.grapefruit': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'سرخ (روبی)', match: ['سرخ', 'روبی', 'قرمز'] },
        { label: 'سفید', match: ['سفید'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.kiwi': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'سبز (هیوارد)', match: ['هیوارد', 'سبز'] },
        { label: 'طلایی', match: ['طلایی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.banana': [
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'بازار آزاد (وارداتی)', match: ['وارداتی', 'آزاد'] },
        { label: 'موز دخترانه', match: ['دخترانه'] },
      ],
    },
  ],
  // ─── صیفی و سبزی — فیلترهای بار میوه‌و‌سبزی ──────────────────────────────
  'agri.veg': [
    {
      key: 'state',
      label: 'وضعیت بار',
      options: [
        { label: 'تازه (نوبر)', match: ['تازه', 'نوبر'] },
        { label: 'سردخانه‌ای', match: ['سردخانه', 'سردخانه ای'] },
      ],
    },
    {
      key: 'farm',
      label: 'کشت',
      options: [
        { label: 'گلخانه‌ای', match: ['گلخانه'] },
        { label: 'کرت باز', match: ['کرت باز', 'دشت'] },
        { label: 'هیدروپونیک', match: ['هیدروپونیک'] },
      ],
    },
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'مصرف تازه', match: ['مصرفی', 'تازه'] },
        { label: 'صنایع (کنسرو / رب)', match: ['کنسرو', 'رب', 'کارخانهای'] },
        { label: 'صادراتی', match: ['صادرات', 'صادراتی'] },
      ],
    },
  ],
  'agri.veg.tomato': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'گلخانه‌ای (ریحانی)', match: ['گلخانه', 'ریحانی'] },
        { label: 'کرت باز', match: ['کرت باز', 'دشتی'] },
        { label: 'پاستایی (صنایع رب)', match: ['پاستا', 'صنایع'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.onion': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'قرمز (آذرشهر)', match: ['قرمز', 'آذرشهر'] },
        { label: 'سفید (کاشان)', match: ['سفید', 'کاشان'] },
        { label: 'زرد (میشان)', match: ['زرد', 'میشان'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.potato': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'سفید (آگریا)', match: ['آگریا', 'سفید'] },
        { label: 'زرد (بونتی)', match: ['بونتی', 'زرد'] },
        { label: 'قرمز', match: ['قرمز'] },
        { label: 'چیپسی (صنایع)', match: ['چیپسی', 'صنایع'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.carrot': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'فرانسوی (ناجودی)', match: ['ناجودی', 'فرانسوی'] },
        { label: 'هولندی', match: ['هولندی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.cucumber': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'گلخانه‌ای (ریحانی)', match: ['گلخانه', 'ریحانی'] },
        { label: 'خیار خزری (قبل‌زمان)', match: ['خزری', 'قبل زمان'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.eggplant': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'محلی (رجی)', match: ['محلی', 'رجی'] },
        { label: 'وکی‌کی (گلخانه‌ای)', match: ['وکیکی', 'گلخانه'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.pepper': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'دلمه‌ای (رنگی)', match: ['دلمهای'] },
        { label: 'فلفل تند (چیلی)', match: ['تند', 'چیلی'] },
        { label: 'دُم کاسکاده', match: ['کاسکاده'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.bell-pepper': [
    {
      key: 'color',
      label: 'رنگ',
      options: [
        { label: 'قرمز', match: ['قرمز'] },
        { label: 'زرد', match: ['زرد'] },
        { label: 'سبز', match: ['سبز'] },
        { label: 'مخلوط (رنگی)', match: ['رنگی', 'مخلوط'] },
      ],
    },
  ],
  'agri.veg.cabbage': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'سفید (پیازی)', match: ['سفید'] },
        { label: 'قرمز', match: ['قرمز'] },
        { label: 'بروکلی', match: ['بروکلی'] },
        { label: 'کلم قمری', match: ['قمری'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.lettuce': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'آیسبرگ', match: ['آیسبرگ'] },
        { label: 'محلی', match: ['محلی'] },
        { label: 'رومین', match: ['رومین'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.mushroom': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'دکمه‌ای', match: ['دکمهای'] },
        { label: 'استروگاریتی', match: ['استروگاریتی'] },
        { label: 'شیتاکی', match: ['شیتاکی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.okra': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'بامیه قم (ریز)', match: ['قم'] },
        { label: 'بامیه خوزستانی (درشت)', match: ['خوزستان'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.green-bean': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'فرانسوی', match: ['فرانسوی'] },
        { label: 'لوکی', match: ['لوکی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.celery': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'محلی (معطر)', match: ['محلی', 'معطر'] },
        { label: 'فرانسوی', match: ['فرانسوی'] },
      ],
    },
  ],
  'agri.veg.turnip': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'شلغم سفید', match: ['سفید'] },
        { label: 'شلغم بنفش', match: ['بنفش'] },
      ],
    },
  ],
  'agri.veg.squash': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'کدو سبز (تُرکی)', match: ['کدو سبز', 'ترکی'] },
        { label: 'کدو حلوایی', match: ['حلوایی'] },
        { label: 'کدو مسما', match: ['مسما'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.herbs': [
    {
      key: 'form',
      label: 'شکل عرضه',
      options: [
        { label: 'تازه (سبدی)', match: ['تازه', 'سبدی'] },
        { label: 'خشک', match: ['خشک'] },
        { label: 'زعفرانی سبزی (ترکیبی)', match: ['زعفرانی'] },
      ],
    },
  ],
  'agri.veg.dill': [
    {
      key: 'proc',
      label: 'عمل‌آوری',
      options: [
        { label: 'تازه (سبدی)', match: ['تازه', 'سبدی'] },
        { label: 'خشک', match: ['خشک'] },
      ],
    },
  ],
  'agri.veg.watermelon': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'دیپلومات', match: ['دیپلومات'] },
        { label: 'کریسمسون', match: ['کریسمسون'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.melon': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'قندی (گرجی)', match: ['قندی', 'گرجی'] },
        { label: 'خَرَّکی', match: ['خرکی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.cantaloupe': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'طالبی مشهدی (سوری)', match: ['مشهدی', 'سوری'] },
        { label: 'طالبی اصفهانی', match: ['اصفهانی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  // ─── غلات — فیلترهای بازار خرید غله ─────────────────────────────────────
  'agri.grains': [
    {
      key: 'farm',
      label: 'کشت',
      options: [
        { label: 'دیم', match: ['دیم'] },
        { label: 'آبی', match: ['آبی'] },
      ],
    },
    {
      key: 'proc',
      label: 'عمل‌آوری',
      hint: 'کلشه = با کاه و ناخالصی؛ پاک‌شده = تمیز و بوجار',
      options: [
        { label: 'کلشه (ناخالص)', match: ['کلشه', 'کالشه'] },
        { label: 'پاک‌شده (تمیز)', match: ['پاک شده', 'تمیز', 'بوجار'] },
        { label: 'خرده (شکسته)', match: ['خرده', 'شکسته'] },
      ],
    },
    {
      key: 'storage',
      label: 'انبار / محصول',
      hint: 'سال برداشت در خرید عمده غله حرف اول را می‌زند',
      options: [
        { label: 'محصول امسال', match: ['امسال', 'تازه برداشت'] },
        { label: 'انبار (پارسال)', match: ['انبار', 'پارسال'] },
      ],
    },
  ],
  'agri.grains.wheat': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'نان (آردی)', match: ['نان', 'آردی'] },
        { label: 'ماکارونی (دوروم)', match: ['ماکارونی', 'دوروم'] },
        { label: 'ضعیفه (علوفه‌ای)', match: ['ضعیفه', 'علوفه'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.grains.barley': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'علوفه‌ای (دامی)', match: ['علوفه', 'دامی'] },
        { label: 'مالت (جوانه‌دار)', match: ['مالت', 'جوانه'] },
        { label: 'دوسر (جو پر)', match: ['دوسر'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.grains.corn': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'دان (خوراکی)', match: ['دان', 'خوراکی'] },
        { label: 'علوفه‌ای (سیلو)', match: ['علوفه', 'سیلو'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.grains.sesame': [
    {
      key: 'usage',
      label: 'کاربرد عمده',
      options: [
        { label: 'ارده / حلیم', match: ['ارده', 'حلیم'] },
        { label: 'شیرینی / نان', match: ['شیرینی', 'نان'] },
      ],
    },
  ],
  // ─── حبوبات ──────────────────────────────────────────────────────────────
  'agri.pulses': [
    {
      key: 'form',
      label: 'شکل عرضه',
      options: [
        { label: 'دانه کامل', match: ['کامل'] },
        { label: 'پوست‌کنده (لویی)', match: ['پوست کنده', 'لویی'] },
        { label: 'خردشده', match: ['خرد', 'شکسته'] },
      ],
    },
    {
      key: 'proc',
      label: 'عمل‌آوری',
      options: [
        { label: 'بوجار (تمیز)', match: ['بوجار', 'تمیز'] },
        { label: 'ناخالص (خاک‌دار)', match: ['ناخالص', 'خاک'] },
      ],
    },
    {
      key: 'storage',
      label: 'انبار/محصول',
      options: [
        { label: 'محصول امسال', match: ["امسال", "تازه"] },
        { label: 'انبار (پارسال)', match: ["انبار", "پارسال"] }
      ],
    }
  ],
  'agri.pulses.beans': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'چیتی', match: ['چیتی'] },
        { label: 'سرخ (فلفزی)', match: ['سرخ', 'فلفزی'] },
        { label: 'سفید (کاشی)', match: ['کاشی'] },
        { label: 'عناب', match: ['عناب'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.pulses.lentil': [
    {
      key: 'ctype',
      label: 'رقم',
      options: [
        { label: 'قرمز', match: ['قرمز'] },
        { label: 'فیله (قهوه‌ای)', match: ['فیله'] },
        { label: 'سبز', match: ['سبز'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.pulses.soy': [
    {
      key: 'usage',
      label: 'کاربرد عمده',
      options: [
        { label: 'روغن‌کشی', match: ['روغن'] },
        { label: 'کنجاله دام', match: ['کنجاله'] },
      ],
    },
  ],
  'agri.pulses.split': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'لپه زرد', match: ['زرد'] },
        { label: 'لپه سرخ (دودی)', match: ['سرخ', 'دودی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.pulses.faba': [
    {
      key: 'form',
      label: 'شکل عرضه',
      options: [
        { label: 'با پوست (کله‌غازی)', match: ['با پوست', 'کله غازی'] },
        { label: 'پوست‌کنده', match: ['پوست کنده'] },
      ],
    },
  ],
  // ─── خشکبار — فیلترهای کلیدی صادرات ────────────────────────────────────
  'agri.nuts': [
    {
      key: 'harvest',
      label: 'سال برداشت',
      options: [
        { label: 'محصول امسال (تازه)', match: ['امسال', 'تازه برداشت', 'نوبر'] },
        { label: 'انبار (پارسال)', match: ['پارسال', 'انبار'] },
      ],
    },
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'مصرف داخلی', match: ['داخلی'] },
        { label: 'صادراتی', match: ['صادرات', 'صادراتی'] },
      ],
    },
    {
      key: 'storage',
      label: 'انبار/محصول',
      options: [
        { label: 'محصول امسال', match: ["امسال", "نوبر"] },
        { label: 'انبار (پارسال)', match: ["پارسال", "انبار"] }
      ],
    }
  ],
  'agri.nuts.hazelnut': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'دوپوست', match: ['دوپوست', 'دو پوست'] },
        { label: 'تک‌پوست', match: ['تک پوست', 'تکپوست'] },
        { label: 'ریز (جنگلی)', match: ['ریز', 'جنگلی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.nuts.raisin': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'سبز (شمبی)', match: ['شمبی', 'سبز'] },
        { label: 'تِمِسِه (آفتابی)', match: ['تمسه', 'آفتابی'] },
        { label: 'طلایی (گوگردی)', match: ['طلایی', 'گوگردی'] },
        { label: 'کشمش سلطانی', match: ['سلطانی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.nuts.barberry': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'پلیسه‌ای (دانه‌ریز)', match: ['پلیسه', 'دانه ریز'] },
        { label: 'مشهدی (دانه‌درشت)', match: ['مشهدی', 'دانه درشت'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.nuts.dried-fruit': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'آلوخشک', match: ['آلو'] },
        { label: 'قیسی (زردآلو)', match: ['قیسی'] },
        { label: 'سیب / گلابی خشک', match: ['سیب خشک', 'گلابی خشک'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  // ─── ادویه و گیاهان دارویی ──────────────────────────────────────────────
  'agri.spices': [
    {
      key: 'form',
      label: 'شکل عرضه',
      options: [
        { label: 'سله (خردنشده)', match: ['سله'] },
        { label: 'پودر', match: ['پودر'] },
        { label: 'برشته', match: ['برشته'] },
      ],
    },
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'خوراکی / رستوران', match: ['رستوران', 'خوراکی'] },
        { label: 'دارویی', match: ['دارویی'] },
      ],
    },
    {
      key: 'origin',
      label: 'مبدا',
      options: [
        { label: 'ایرانی', match: ["ایرانی"] },
        { label: 'وارداتی', match: ["وارداتی"] }
      ],
    }
  ],
  'agri.spices.turmeric': [
    {
      key: 'ctype',
      label: 'مبدا',
      options: [
        { label: 'هند (رامس)', match: ['رامس'] },
        { label: 'چین', match: ['چین', 'چینی'] },
        { label: 'ایرانی', match: ['ایرانی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.spices.cinnamon': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'چینی (کاسیا)', match: ['چینی'] },
        { label: 'سریلانکا', match: ['سریلانکا', 'سریلانکی'] },
        { label: 'ویتنامی', match: ['ویتنامی', 'ویتنام'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.spices.black-pepper': [
    {
      key: 'form',
      label: 'شکل عرضه',
      options: [
        { label: 'دانه سیاه', match: ['دانه', 'سیاه'] },
        { label: 'سفید (پوست‌کنده)', match: ['سفید'] },
        { label: 'پودر', match: ['پودر'] },
      ],
    },
  ],
  'agri.spices.cardamom': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'سبز', match: ['سبز'] },
        { label: 'قهوه‌ای (سقی)', match: ['سقی', 'قهوهای'] },
        { label: 'سفید (سنگاپوری)', match: ['سفید'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.spices.ginger': [
    {
      key: 'proc',
      label: 'عمل‌آوری',
      options: [
        { label: 'تازه', match: ['تازه'] },
        { label: 'خشک', match: ['خشک'] },
        { label: 'پودر', match: ['پودر'] },
      ],
    },
  ],
  'agri.spices.thyme': [
    {
      key: 'ctype',
      label: 'مبدا',
      options: [
        { label: 'ایرانی (کاخکی)', match: ['کاخکی'] },
        { label: 'وارداتی', match: ['وارداتی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.spices.garlic-powder': [
    {
      key: 'usage',
      label: 'کاربرد عمده',
      options: [
        { label: 'صنایع غذایی', match: ['صنایع'] },
        { label: 'رستوران / فست‌فود', match: ['رستوران', 'فست'] },
      ],
    },
  ],
  'agri.spices.chili-powder': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'قرمز تند', match: ['تند'] },
        { label: 'پاپریکا (شیرین)', match: ['پاپریکا', 'شیرین'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  // ─── گل و گیاه ──────────────────────────────────────────────────────────
  'agri.flowers': [
    {
      key: 'usage',
      label: 'بازار مصرف',
      options: [
        { label: 'عمده‌فروشی گلدان', match: ['گلدان'] },
        { label: 'شاخه بریده', match: ['شاخه'] },
        { label: 'نهالستان / کشت', match: ['نهالستان', 'کشت'] },
      ],
    },
    {
      key: 'packtype',
      label: 'نوع عرضه',
      options: [
        { label: 'گلدان/خاک', match: ["گلدان"] },
        { label: 'شاخه (دوجین)', match: ["دوجین", "بسته"] },
        { label: 'نهال (بسته)', match: ["نهال"] }
      ],
    }
  ],
  'agri.flowers.cut-flowers': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'رز (هلندی)', match: ['رز', 'هلندی'] },
        { label: 'گل محمدی', match: ['گل محمدی'] },
        { label: 'میخک', match: ['میخک'] },
        { label: 'ژیپسو', match: ['ژیپسو'] },
        { label: 'سایر', match: [] },
      ],
    },
    {
      key: 'size',
      label: 'قد / درجه',
      options: [
        { label: 'سوپر (بالای ۶۰ سانت)', match: ['سوپر'] },
        { label: 'استاندارد (۴۰ تا ۶۰)', match: ['استاندارد'] },
        { label: 'کوتاه (زیر ۴۰)', match: ['کوتاه'] },
      ],
    },
  ],
  'agri.flowers.houseplants': [
    {
      key: 'ctype',
      label: 'نوع',
      options: [
        { label: 'گلدان آپارتمانی', match: ['آپارتمانی'] },
        { label: 'کاکتوس / ساکولنت', match: ['کاکتوس', 'ساکولنت'] },
        { label: 'سایر', match: [] },
      ],
    },
    {
      key: 'size',
      label: 'اندازه گلدان',
      options: [
        { label: 'کوچک (تا سایز ۲۰)', match: ['سایز 20', 'کوچک'] },
        { label: 'متوسط (سایز ۲۰ تا ۳۵)', match: ['سایز 30', 'متوسط'] },
        { label: 'بزرگ (بالای سایز ۳۵)', match: ['سایز 40', 'بزرگ'] },
      ],
    },
  ],
};
