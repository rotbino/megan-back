/**
 * ─── اتریبیوت‌های شاخهٔ کشاورزی (agri) — ۲۹-۱۱ ──────────────────────────────
 *
 * تکمیل پوشش شاخهٔ کشاورزی طبق قانون کلی:
 *  • تعریف‌های درون‌خطی قبلی (میوه/صیفی/خشکبار/برنج/نخود/زعفران/…) در
 *    taxonomy-v2.ts سر جای خودشان ماندند — اینجا فقط گره‌های خالی می‌آیند؛
 *  • خانواده‌ها فقط اتریبیوت عمومیِ همهٔ فرزندان (غلات: دیم/آبی و کلشه/پاک؛
 *    ادویه: قلم/پودری؛ حبوبات: دانه کامل/پوست‌کنده)؛
 *  • برگ‌ها فقط اتریبیوت تخصصی خودشان (رقم/واریتهٔ واقعی بازار)؛
 *  • یونیورسال‌های ریشه (بسته‌بندی/برند/درجه/کشور مبدأ) همه را می‌پوشانند.
 *
 * گزینه‌ها از نام‌های واقعی آگهی‌های عمده در بازار ایران (باسکول/ایمچ) —
 * «match» توکن‌هایی است که در نام آزاد آگهی واقعاً می‌آید.
 */

import type { TaxonomyAttr } from '../taxonomy-v2';

export const AGRI_ATTRS: Record<string, TaxonomyAttr[]> = {
  // ─── میوه — برگ‌های بدون اتریبیوت (خانواده: grade/state/pack + یونیورسال‌ها) ──
  'agri.fruit.quince': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'سفید (ورامین)', match: ['سفید', 'ورامین'] },
        { label: 'زرد', match: ['زرد', 'وزرد'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.peach': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      hint: 'رقم هلو یا شلیل',
      options: [
        { label: 'هلو زرد', match: ['هلو زرد', 'زرد'] },
        { label: 'هلو سفید', match: ['هلو سفید', 'سفید'] },
        { label: 'انجیری', match: ['انجیری'] },
        { label: 'شلیل', match: ['شلیل', 'شيليل'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.apricot': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'سفید (قوزه)', match: ['سفید', 'قوزه'] },
        { label: 'زرد', match: ['زرد', 'وزرد'] },
        { label: 'قرمز / شاه', match: ['قرمز', 'شاه'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.sour-cherry': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'مجاری', match: ['مجاری', 'مجار'] },
        { label: 'مشکی / سیاه', match: ['مشکی', 'سیاه'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.cherry': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'تکدانه', match: ['تکدانه', 'تک دانه'] },
        { label: 'دودانه', match: ['دودانه', 'دو دانه'] },
        { label: 'وحشی / قره‌گیلاس', match: ['وحشی', 'قره گیلاس', 'قرهگیلاس'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.fig': [
    {
      key: 'proc',
      label: 'عمل‌آوری',
      options: [
        { label: 'تازه', match: ['تازه'] },
        { label: 'خشک', match: ['خشک'] },
      ],
    },
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'سیاه (استهبان)', match: ['سیاه', 'استهبان'] },
        { label: 'زرد', match: ['زرد', 'وزرد'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.strawberry': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'گلخانه‌ای', match: ['گلخانه'] },
        { label: 'فضای باز (دشت)', match: ['دشت', 'فضای باز', 'باز'] },
        { label: 'رعنا', match: ['رعنا'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.sweet-lemon': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'بی‌دانه', match: ['بی دانه', 'بیدانه'] },
        { label: 'دانه‌دار (معمولی)', match: ['دانه دار'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.grapefruit': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'قرمز', match: ['قرمز', 'وقرمز'] },
        { label: 'زرد / سفید', match: ['زرد', 'سفید'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.mango': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      hint: 'ارقام پاکستانی با انتخاب کشور=پاکستان هم‌خانواده می‌آیند',
      options: [
        { label: 'سندری', match: ['سندری', 'سندریی'], when: { key: 'country', any: ['پاکستان'] } },
        { label: 'چونزا', match: ['چونزا'], when: { key: 'country', any: ['پاکستان'] } },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.pineapple': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'تایلندی', match: ['تایلند', 'تایلندی'] },
        { label: 'فیلیپینی', match: ['فیلیپین', 'فیلیپینی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.fruit.olive': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'طارم', match: ['طارم'] },
        { label: 'زرد', match: ['زرد', 'وزرد'] },
        { label: 'روغنی', match: ['روغنی'] },
        { label: 'سایر', match: [] },
      ],
    },
    {
      key: 'proc',
      label: 'عمل‌آوری',
      options: [
        { label: 'سفرجی (تازه)', match: ['سفرجی', 'تازه'] },
        { label: 'عمل‌آورده (شور/کنسروی)', match: ['کنسروی', 'شور', 'عمل آورده'] },
      ],
    },
  ],

  // ─── صیفی — برگ‌های بدون اتریبیوت (خانواده: grade/state/pack) ──────────────
  'agri.veg.carrot': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'فرانسوی', match: ['فرانسوی', 'فرانسه'] },
        { label: 'ایرانی', match: ['ایرانی', 'ایران'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.pepper': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'قلمی', match: ['قلمی'] },
        { label: 'تند', match: ['تند'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.okra': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'ایرانی', match: ['ایرانی', 'ایران'] },
        { label: 'هندی (وارداتی)', match: ['هندی', 'هند'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.green-bean': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'فرانسوی', match: ['فرانسوی', 'فرانسه'] },
        { label: 'ایرانی', match: ['ایرانی', 'ایران'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.celery': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'دم‌برگ (صیفی)', match: ['دم برگ', 'دمبرگ', 'صیفی'] },
        { label: 'ولی‌جاه (کوهی)', match: ['ولی جاه', 'ولیجاه', 'کوهی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.turnip': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'سفید', match: ['سفید', 'وسفید'] },
        { label: 'بنفش / سرخابی', match: ['بنفش', 'سرخابی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.squash': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'حلوایی', match: ['حلوایی'] },
        { label: 'کدو سبز (صیفی)', match: ['کدو سبز', 'صیفی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.herbs': [
    {
      key: 'ctype',
      label: 'نوع سبزی',
      options: [
        { label: 'مخلوط (سبزی خوردن)', match: ['مخلوط', 'خوردن'] },
        { label: 'ریحان', match: ['ریحان'] },
        { label: 'جعفری', match: ['جعفری'] },
        { label: 'تره', match: ['تره'] },
        { label: 'نعنا', match: ['نعنا'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.veg.dill': [
    {
      key: 'proc',
      label: 'عمل‌آوری',
      options: [
        { label: 'تازه', match: ['تازه'] },
        { label: 'خشک', match: ['خشک'] },
      ],
    },
  ],
  'agri.veg.cantaloupe': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'مشهدی', match: ['مشهدی', 'مشهد'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],

  // ─── غلات — خانواده + برگ‌ها (برنج درون‌خطی دارد) ─────────────────────────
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
  ],
  'agri.grains.wheat': [
    {
      key: 'ctype',
      label: 'نوع کالا',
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
      label: 'نوع کالا',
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
      label: 'نوع کالا',
      options: [
        { label: 'دانه‌ای (خوراک/روغنی)', match: ['دانه ای', 'دانه‌ای', 'روغنی'] },
        { label: 'علوفه‌ای (سیلو)', match: ['علوفه', 'سیلو'] },
        { label: 'شیرین (مغزدار)', match: ['شیرین', 'مغز'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.grains.sesame': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'سفید', match: ['سفید', 'وسفید'] },
        { label: 'قهوه‌ای', match: ['قهوه ای', 'قهوه‌ای'] },
        { label: 'لکه (پوست‌کنده)', match: ['لکه'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],

  // ─── حبوبات — خانواده + برگ‌ها (نخود درون‌خطی دارد) ────────────────────────
  'agri.pulses': [
    {
      key: 'form',
      label: 'شکل دانه',
      options: [
        { label: 'دانه کامل', match: ['کامل'] },
        { label: 'پوست‌کنده / لپه', match: ['پوست کنده', 'لپه'] },
      ],
    },
  ],
  'agri.pulses.beans': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'چیتی', match: ['چیتی'] },
        { label: 'سرخ (قیزی)', match: ['سرخ', 'قیزی'] },
        { label: 'سفید', match: ['سفید', 'وسفید'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.pulses.lentil': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'کبلی (قهوه‌ای)', match: ['کبلی', 'قهوه ای', 'قهوه‌ای'] },
        { label: 'سرخ', match: ['سرخ'] },
        { label: 'سبز', match: ['سبز'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.pulses.soy': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'خوراکی (ایرانی)', match: ['خوراکی'] },
        { label: 'دانهٔ روغنی (وارداتی)', match: ['روغنی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.pulses.split': [
    {
      key: 'ctype',
      label: 'نوع لپه',
      options: [
        { label: 'نخودی', match: ['نخودی'] },
        { label: 'عدسی', match: ['عدسی'] },
        { label: 'باقلایی', match: ['باقلایی'] },
        { label: 'مکس (مخلوط)', match: ['مکس'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.pulses.faba': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'پوست‌دار (خشک)', match: ['پوست دار', 'خشک'] },
        { label: 'پوست‌کنده (لپه)', match: ['پوست کنده'] },
        { label: 'خرد (نیم‌دانه)', match: ['خرد'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],

  // ─── خشکبار — برگ‌های بدون اتریبیوت (خانواده: grade/harvest/pack درون‌خطی) ──
  'agri.nuts.hazelnut': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'دوپوست', match: ['دوپوست', 'دو پوست'] },
        { label: 'تک‌پوست', match: ['تک پوست', 'تکپوست'] },
        { label: 'ریز (جنگلی)', match: ['ریز', 'جنگلی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.nuts.barberry': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'دانه‌اناری', match: ['اناری', 'دانه انار'] },
        { label: 'پامچل', match: ['پامچل', 'پامچال'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.nuts.dried-herbs': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'نعنا خشک', match: ['نعنا'] },
        { label: 'آویشن خشک', match: ['آویشن'] },
        { label: 'جعفری خشک', match: ['جعفری'] },
        { label: 'سایر', match: [] },
      ],
    },
    {
      key: 'proc',
      label: 'عمل‌آوری',
      options: [
        { label: 'آفتاب‌خشک', match: ['آفتاب'] },
        { label: 'سایه‌خشک', match: ['سایه'] },
      ],
    },
  ],

  // ─── ادویه و گیاهان دارویی — خانواده + برگ‌ها (زعفران درون‌خطی) ───────────
  'agri.spices': [
    {
      key: 'form',
      label: 'شکل عرضه',
      options: [
        { label: 'قلم / دانه‌ای', match: ['قلم', 'دانه'] },
        { label: 'پودری', match: ['پودر', 'پودری'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.spices.cinnamon': [
    {
      key: 'ctype',
      label: 'نوع کالا',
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
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'هندی (مالابار)', match: ['هندی', 'مالابار'] },
        { label: 'ویتنامی', match: ['ویتنامی', 'ویتنام'] },
        { label: 'برزیلی', match: ['برزیلی', 'برزیل'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.spices.cardamom': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'سبز', match: ['سبز'] },
        { label: 'سفید (بلیچ)', match: ['سفید', 'بلیچ'] },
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
        { label: 'خشک (سوخته)', match: ['خشک', 'سوخته'] },
      ],
    },
  ],
  'agri.spices.thyme': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'شیرازی', match: ['شیرازی'] },
        { label: 'کوهی', match: ['کوهی'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.spices.chili-powder': [
    {
      key: 'ctype',
      label: 'نوع کالا',
      options: [
        { label: 'قرمز', match: ['قرمز', 'وقرمز'] },
        { label: 'سفید', match: ['سفید', 'وسفید'] },
        { label: 'کایین (تند)', match: ['کایین', 'تند'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.spices.medicinal': [
    {
      key: 'ctype',
      label: 'نوع گیاه',
      options: [
        { label: 'اسطوخودوس', match: ['اسطوخودوس'] },
        { label: 'بابونه', match: ['بابونه'] },
        { label: 'گل محمدی', match: ['گل محمدی', 'گلاب'] },
        { label: 'سنبل‌الطیب', match: ['سنبل الطیب', 'سنبل'] },
        { label: 'سایر', match: [] },
      ],
    },
    {
      key: 'proc',
      label: 'عمل‌آوری',
      options: [
        { label: 'تازه', match: ['تازه'] },
        { label: 'خشک', match: ['خشک'] },
      ],
    },
  ],

  // ─── گل و گیاه ──────────────────────────────────────────────────────────────
  'agri.flowers.cut-flowers': [
    {
      key: 'ctype',
      label: 'نوع گل',
      options: [
        { label: 'رز', match: ['رز', 'گل رز'] },
        { label: 'ژربرا', match: ['ژربرا'] },
        { label: 'لیلیوم', match: ['لیلیوم'] },
        { label: 'میخک (کارنیشن)', match: ['میخک', 'کارنیشن'] },
        { label: 'سایر', match: [] },
      ],
    },
    {
      key: 'country',
      label: 'مبدأ گل',
      options: [
        { label: 'ایرانی', match: ['ایرانی', 'ایران'] },
        { label: 'هلندی', match: ['هلندی', 'هلند'] },
        { label: 'سایر', match: [] },
      ],
    },
  ],
  'agri.flowers.houseplants': [
    {
      key: 'ctype',
      label: 'نوع گیاه',
      options: [
        { label: 'سانسوریا', match: ['سانسوریا'] },
        { label: 'زاموفیلیا', match: ['زاموفیلیا'] },
        { label: 'برگ انجیری', match: ['برگ انجیری', 'انجیری'] },
        { label: 'فیکوس (بنجامین)', match: ['فیکوس', 'بنجامین'] },
        { label: 'کاکتوس', match: ['کاکتوس'] },
        { label: 'سایر', match: [] },
      ],
    },
    {
      key: 'size',
      label: 'اندازه گلدان',
      options: [
        { label: 'کوچک (تا سایز ۲۰)', match: ['سایز 20', '۲۰', 'کوچک'] },
        { label: 'متوسط (سایز ۲۰ تا ۳۵)', match: ['سایز 30', '۳۰', 'متوسط'] },
        { label: 'بزرگ (بالای سایز ۳۵)', match: ['سایز 40', '۴۰', 'بزرگ'] },
      ],
    },
  ],
};
