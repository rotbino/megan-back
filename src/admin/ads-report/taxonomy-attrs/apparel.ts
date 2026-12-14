/**
 * ─── اتریبیوت‌های شاخهٔ پوشاک، منسوجات و چرم (apparel) — ۲۹-۱۱ ──────────────────────
 *
 * 37 گره / 72 اتریبیوت / 314 گزینه — طبق قانون کلی
 * (خواستهٔ مالک): خانواده اتریبیوت عمومیِ همهٔ فرزندان، برگ فقط تخصصی خودش؛
 * یونیورسال‌های ریشه (بسته‌بندی/برند/درجه/کشور مبدأ) به‌ارث رسیده و تکرار
 * نشده‌اند مگر نسخهٔ تخصصی همان کلید. گزینه‌ها/مترادف‌های match از نام‌های
 * واقعی آگهی‌های بازار (تحقیق وب ۲۹-۱۱) — بدون دادهٔ الکی.
 */

import type { TaxonomyAttr } from '../taxonomy-v2';
import { TAXONOMY_UNIVERSAL_ATTRS } from './universal';

export const APPAREL_ATTRS: Record<string, TaxonomyAttr[]> = {
  "apparel": [
    ...TAXONOMY_UNIVERSAL_ATTRS,
    {
      "key": "usage",
      "label": "بازار مصرف",
      "options": [
        { "label": "عمده / بستهٔ داکی", "match": ["عمده", "داکی"] },
        { "label": "مغازه / برند", "match": ["مغازه", "برند"] },
        { "label": "صادراتی", "match": ["صادرات"] }
      ]
    }
,    {
      "key": "size",
      "label": "سایز بندی",
      "options": [
        { "label": "سایز ایرانی (رایج)", "match": ["ایرانی"] },
        { "label": "سایز اروپایی", "match": ["اروپایی"] },
        { "label": "فری‌سایز", "match": ["فری سایز"] }
      ]
    },
    {
      "key": "usage",
      "label": "بازار مصرف",
      "options": [
        { "label": "عمده", "match": ["عمده"] },
        { "label": "مغازه", "match": ["مغازه"] },
        { "label": "صادرات", "match": ["صادرات"] }
      ]
    }
  ],
  "apparel.fabric": [
    {
      "key": "material",
      "label": "جنس الیاف",
      "hint": "ترکیب الیاف اصلی کالا",
      "options": [
        {
          "label": "نخی (پنبه‌ای)",
          "match": [
            "نخی",
            "پنبه"
          ]
        },
        {
          "label": "پلی‌استر",
          "match": [
            "پلی استر",
            "پلی‌استر",
            "polyester"
          ]
        },
        {
          "label": "ویسکوز",
          "match": [
            "ویسکوز",
            "ویسکوزن"
          ]
        },
        {
          "label": "مخلوط",
          "match": [
            "مخلوط"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربرد",
      "hint": "کاربرد نهایی نسجه",
      "options": [
        {
          "label": "پوشاکی",
          "match": [
            "پوشاکی",
            "پیراهنی",
            "مانتویی"
          ]
        },
        {
          "label": "فرشی (قالی)",
          "match": [
            "فرشی",
            "فرش",
            "قالی"
          ]
        },
        {
          "label": "منسوجات خانگی",
          "match": [
            "پرده",
            "مبل",
            "رومیزی",
            "ملحفه"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.fabric.fabric": [
    {
      "key": "ctype",
      "label": "نوع پارچه",
      "options": [
        {
          "label": "کرپ",
          "match": [
            "کرپ"
          ]
        },
        {
          "label": "ساتن",
          "match": [
            "ساتن"
          ]
        },
        {
          "label": "ژاکارد",
          "match": [
            "ژاکارد"
          ]
        },
        {
          "label": "مخمل",
          "match": [
            "مخمل"
          ]
        },
        {
          "label": "فوتر",
          "match": [
            "فوتر"
          ]
        },
        {
          "label": "جرسی",
          "match": [
            "جرسی",
            "jersey"
          ]
        },
        {
          "label": "شیفون و حریر",
          "match": [
            "شیفون",
            "حریر"
          ]
        },
        {
          "label": "ماشویی",
          "match": [
            "ماشویی"
          ]
        },
        {
          "label": "تریکو",
          "match": [
            "تریکو",
            "تریکت"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "عرض پارچه",
      "hint": "شیت یعنی عرض ۱۵۰ سانتی‌متر",
      "options": [
        {
          "label": "۱۵۰ سانتی (شیت)",
          "match": [
            "شیت",
            "150"
          ]
        },
        {
          "label": "۲۸۰ سانتی و بیشتر (رولی)",
          "match": [
            "280",
            "300",
            "رولی"
          ]
        },
        {
          "label": "عرض‌های دیگر",
          "match": []
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربرد",
      "options": [
        {
          "label": "مانتویی",
          "match": [
            "مانتویی",
            "مانتو"
          ]
        },
        {
          "label": "پیراهنی",
          "match": [
            "پیراهنی"
          ]
        },
        {
          "label": "شلوارکی",
          "match": [
            "شلوارکی"
          ]
        },
        {
          "label": "پرده‌ای",
          "match": [
            "پرده"
          ]
        },
        {
          "label": "مبل‌کاری",
          "match": [
            "مبل",
            "مبلمان"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.fabric.yarn": [
    {
      "key": "ctype",
      "label": "نوع نخ",
      "options": [
        {
          "label": "ریسمانی",
          "match": [
            "ریسمانی",
            "ریسمان"
          ]
        },
        {
          "label": "فرشی",
          "match": [
            "فرشی"
          ]
        },
        {
          "label": "روسری",
          "match": [
            "روسری"
          ]
        },
        {
          "label": "اسپان",
          "match": [
            "اسپان"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "weight",
      "label": "شمار نخ",
      "hint": "نمره نخ، مثل ۳۰/۱ یا ۴۰/۲",
      "options": [
        {
          "label": "۲۰/۱",
          "match": [
            "20/1",
            "۲۰/۱"
          ]
        },
        {
          "label": "۳۰/۱",
          "match": [
            "30/1",
            "۳۰/۱",
            "۱/۳۰",
            "1/30"
          ]
        },
        {
          "label": "۴۰/۱",
          "match": [
            "40/1",
            "۴۰/۱"
          ]
        },
        {
          "label": "۴۰/۲",
          "match": [
            "40/2",
            "۴۰/۲"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.fabric.cotton": [
    {
      "key": "ctype",
      "label": "نوع پنبه",
      "options": [
        {
          "label": "خام",
          "match": [
            "خام"
          ]
        },
        {
          "label": "جاروشده",
          "match": [
            "جارو شده",
            "جاروشده"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.fabric.textile-trims": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "آستر",
          "match": [
            "آستر"
          ]
        },
        {
          "label": "لایی",
          "match": [
            "لایی"
          ]
        },
        {
          "label": "لیبل و تگ",
          "match": [
            "لیبل",
            "تگ"
          ]
        },
        {
          "label": "لیسه",
          "match": [
            "لیسه"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "pack",
      "label": "بسته‌بندی",
      "options": [
        {
          "label": "رول",
          "match": [
            "رول",
            "رولی"
          ]
        },
        {
          "label": "کارتن",
          "match": [
            "کارتن"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.fabric.apparel-trims": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "دکمه",
          "match": [
            "دکمه",
            "دگمه"
          ]
        },
        {
          "label": "زیپ",
          "match": [
            "زیپ",
            "زیپر",
            "fermuar"
          ]
        },
        {
          "label": "سگک",
          "match": [
            "سگک"
          ]
        },
        {
          "label": "بند و قیطان",
          "match": [
            "بند",
            "قیطان"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "پلاستیکی",
          "match": [
            "پلاستیکی",
            "پلاستیک"
          ]
        },
        {
          "label": "فلزی",
          "match": [
            "فلزی",
            "برنجی",
            "استیل"
          ]
        },
        {
          "label": "صدفی",
          "match": [
            "صدفی",
            "صدف"
          ]
        },
        {
          "label": "چرمی",
          "match": [
            "چرمی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.clothing": [
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "نخی",
          "match": [
            "نخی"
          ]
        },
        {
          "label": "پلی‌استر",
          "match": [
            "پلی استر",
            "پلی‌استر"
          ]
        },
        {
          "label": "ویسکوز",
          "match": [
            "ویسکوز"
          ]
        },
        {
          "label": "مخلوط",
          "match": [
            "مخلوط"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "season",
      "label": "فصل",
      "options": [
        {
          "label": "تابستانی",
          "match": [
            "تابستانی",
            "بهاره"
          ]
        },
        {
          "label": "زمستانی",
          "match": [
            "زمستانی",
            "پاییزه"
          ]
        },
        {
          "label": "چهارفصل",
          "match": [
            "چهارفصل"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "بازار مصرف",
      "options": [
        { "label": "عمده‌فروشی بازار", "match": ["عمده"] },
        { "label": "صادراتی", "match": ["صادرات"] },
        { "label": "مغازه/برند", "match": ["مغازه", "برند"] }
      ]
    }
  ],
  "apparel.clothing.men": [
    {
      "key": "ctype",
      "label": "نوع لباس",
      "options": [
        {
          "label": "تیشرت و پولوشرت",
          "match": [
            "تیشرت",
            "تی شرت",
            "پولوشرت",
            "t-shirt"
          ]
        },
        {
          "label": "پیراهن",
          "match": [
            "پیراهن"
          ]
        },
        {
          "label": "شلوار",
          "match": [
            "شلوار"
          ]
        },
        {
          "label": "سویشرت و هودی",
          "match": [
            "سویشرت",
            "سوئیشرت",
            "هودی"
          ]
        },
        {
          "label": "شلوارک",
          "match": [
            "شلوارک"
          ]
        },
        {
          "label": "کت و ژاکت",
          "match": [
            "کت",
            "ژاکت"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "S",
          "match": [
            "S"
          ]
        },
        {
          "label": "M",
          "match": [
            "M"
          ]
        },
        {
          "label": "L",
          "match": [
            "L"
          ]
        },
        {
          "label": "XL",
          "match": [
            "XL",
            "ایکس ال"
          ]
        },
        {
          "label": "XXL",
          "match": [
            "XXL",
            "2XL"
          ]
        },
        {
          "label": "۳XL و بالاتر",
          "match": [
            "3XL",
            "XXXL"
          ]
        }
      ]
    }
  ],
  "apparel.clothing.women": [
    {
      "key": "ctype",
      "label": "نوع لباس",
      "options": [
        {
          "label": "مانتو",
          "match": [
            "مانتو"
          ]
        },
        {
          "label": "شومیز",
          "match": [
            "شومیز"
          ]
        },
        {
          "label": "پیراهن و سارافون",
          "match": [
            "پیراهن",
            "سارافون"
          ]
        },
        {
          "label": "شلوار",
          "match": [
            "شلوار"
          ]
        },
        {
          "label": "دامن",
          "match": [
            "دامن"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "S",
          "match": [
            "S"
          ]
        },
        {
          "label": "M",
          "match": [
            "M"
          ]
        },
        {
          "label": "L",
          "match": [
            "L"
          ]
        },
        {
          "label": "XL",
          "match": [
            "XL",
            "ایکس ال"
          ]
        },
        {
          "label": "XXL",
          "match": [
            "XXL",
            "2XL"
          ]
        },
        {
          "label": "فری‌سایز",
          "match": [
            "فری سایز",
            "free size"
          ]
        }
      ]
    }
  ],
  "apparel.clothing.kids": [
    {
      "key": "ctype",
      "label": "نوع لباس",
      "options": [
        {
          "label": "ست بچگانه",
          "match": [
            "ست بچگانه",
            "ست دو تکه",
            "ست سه تکه"
          ]
        },
        {
          "label": "پیراهن",
          "match": [
            "پیراهن"
          ]
        },
        {
          "label": "شلوار و شلوارک",
          "match": [
            "شلوار"
          ]
        },
        {
          "label": "دامن و سارافون",
          "match": [
            "دامن",
            "سارافون"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز (سن)",
      "options": [
        {
          "label": "نوزادی (۰ تا ۲ سال)",
          "match": [
            "نوزادی",
            "نوزاد"
          ]
        },
        {
          "label": "۲ تا ۳ سال",
          "match": [
            "2 سال",
            "3 سال",
            "2 ساله",
            "3 ساله"
          ]
        },
        {
          "label": "۴ تا ۵ سال",
          "match": [
            "4 سال",
            "5 سال",
            "4 ساله",
            "5 ساله"
          ]
        },
        {
          "label": "۶ تا ۷ سال",
          "match": [
            "6 سال",
            "7 سال",
            "6 ساله",
            "7 ساله"
          ]
        },
        {
          "label": "۸ تا ۱۰ سال",
          "match": [
            "8 سال",
            "9 سال",
            "10 سال",
            "10 ساله"
          ]
        },
        {
          "label": "۱۱ تا ۱۲ سال",
          "match": [
            "11 سال",
            "12 سال",
            "12 ساله"
          ]
        }
      ]
    },
    {
      "key": "gender",
      "label": "جنسیت",
      "options": [
        {
          "label": "پسرانه",
          "match": [
            "پسرانه"
          ]
        },
        {
          "label": "دخترانه",
          "match": [
            "دخترانه"
          ]
        },
        {
          "label": "یونیسکس",
          "match": [
            "یونیسکس",
            "unisex"
          ]
        }
      ]
    }
  ],
  "apparel.clothing.underwear": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "لباس زیر مردانه",
          "match": [
            "لباس زیر مردانه",
            "شورت مردانه"
          ]
        },
        {
          "label": "لباس زیر زنانه",
          "match": [
            "لباس زیر زنانه",
            "شورت زنانه"
          ]
        },
        {
          "label": "سوتین (سینه‌بند)",
          "match": [
            "سوتین",
            "سینه بند"
          ]
        },
        {
          "label": "ست زنانه",
          "match": [
            "ست"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "نخی",
          "match": [
            "نخی"
          ]
        },
        {
          "label": "مودال",
          "match": [
            "مودال"
          ]
        },
        {
          "label": "پلی‌استر و لایکرا",
          "match": [
            "لایکرا",
            "پلی استر",
            "اسپندکس"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "pack",
      "label": "بسته‌بندی",
      "hint": "عمدهٔ لباس زیر معمولاً بسته‌ای عرضه می‌شود",
      "options": [
        {
          "label": "بسته ۳ عددی",
          "match": [
            "بسته 3",
            "3 عددی",
            "سه عددی"
          ]
        },
        {
          "label": "بسته ۶ عددی",
          "match": [
            "بسته 6",
            "6 عددی",
            "شش عددی"
          ]
        },
        {
          "label": "بسته ۱۲ عددی",
          "match": [
            "بسته 12",
            "12 عددی",
            "دوازده عددی"
          ]
        },
        {
          "label": "فله",
          "match": [
            "فله"
          ]
        }
      ]
    }
  ],
  "apparel.clothing.sport": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "گرمکن و سویشرت",
          "match": [
            "گرمکن",
            "سویشرت",
            "هودی"
          ]
        },
        {
          "label": "ست ورزشی",
          "match": [
            "ست ورزشی"
          ]
        },
        {
          "label": "شلوار ورزشی",
          "match": [
            "شلوار ورزشی"
          ]
        },
        {
          "label": "تیشرت ورزشی",
          "match": [
            "تیشرت ورزشی",
            "تی شرت"
          ]
        },
        {
          "label": "شلوارک ورزشی",
          "match": [
            "شلوارک"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "S",
          "match": [
            "S"
          ]
        },
        {
          "label": "M",
          "match": [
            "M"
          ]
        },
        {
          "label": "L",
          "match": [
            "L"
          ]
        },
        {
          "label": "XL",
          "match": [
            "XL",
            "ایکس ال"
          ]
        },
        {
          "label": "XXL",
          "match": [
            "XXL",
            "2XL"
          ]
        }
      ]
    }
  ],
  "apparel.clothing.corporate": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "ست سازمانی",
          "match": [
            "ست سازمانی"
          ]
        },
        {
          "label": "یونیفرم اداری",
          "match": [
            "یونیفرم",
            "اداری"
          ]
        },
        {
          "label": "لباس کار و کاورال",
          "match": [
            "لباس کار",
            "کاورال",
            "سرهمی"
          ]
        },
        {
          "label": "روپوش",
          "match": [
            "روپوش"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "S",
          "match": [
            "S"
          ]
        },
        {
          "label": "M",
          "match": [
            "M"
          ]
        },
        {
          "label": "L",
          "match": [
            "L"
          ]
        },
        {
          "label": "XL",
          "match": [
            "XL",
            "ایکس ال"
          ]
        },
        {
          "label": "XXL",
          "match": [
            "XXL",
            "2XL"
          ]
        }
      ]
    }
  ],
  "apparel.leather": [
    {
      "key": "usage",
      "label": "کاربرد",
      "options": [
        {
          "label": "کیف و کفش",
          "match": [
            "کیف",
            "کفش"
          ]
        },
        {
          "label": "پوشاک",
          "match": [
            "پوشاک",
            "لباس"
          ]
        },
        {
          "label": "صنایع دستی",
          "match": [
            "صنایع دستی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ",
      "options": [
        {
          "label": "مشکی",
          "match": [
            "مشکی"
          ]
        },
        {
          "label": "قهوه‌ای",
          "match": [
            "قهوه ای",
            "قهوه‌ای"
          ]
        },
        {
          "label": "کرم و سفید",
          "match": [
            "کرم",
            "سفید"
          ]
        },
        {
          "label": "رنگی",
          "match": []
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.leather.natural": [
    {
      "key": "ctype",
      "label": "نوع چرم",
      "options": [
        {
          "label": "گاوی",
          "match": [
            "گاوی",
            "گاو"
          ]
        },
        {
          "label": "گوسفندی",
          "match": [
            "گوسفندی",
            "گوسفند"
          ]
        },
        {
          "label": "بزی",
          "match": [
            "بزی",
            "بز"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "نازک (پوشاکی)",
          "match": [
            "نازک"
          ]
        },
        {
          "label": "متوسط (کیفی)",
          "match": [
            "متوسط"
          ]
        },
        {
          "label": "ضخیم (کمربند و زیره)",
          "match": [
            "ضخیم"
          ]
        }
      ]
    }
  ],
  "apparel.leather.synthetic": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "PVC",
          "match": [
            "PVC",
            "پی وی سی"
          ]
        },
        {
          "label": "PU",
          "match": [
            "PU",
            "پی یو"
          ]
        },
        {
          "label": "جیر",
          "match": [
            "جیر"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "form",
      "label": "شکل عرضه",
      "options": [
        {
          "label": "رول",
          "match": [
            "رول",
            "رولی"
          ]
        },
        {
          "label": "تکه و برش",
          "match": [
            "تکه",
            "برش"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.leather.sole": [
    {
      "key": "ctype",
      "label": "نوع زیره",
      "options": [
        {
          "label": "پلی‌اورتان",
          "match": [
            "پلی اورتان",
            "پلی اورتهان",
            "PU"
          ]
        },
        {
          "label": "TR",
          "match": [
            "TR"
          ]
        },
        {
          "label": "لاستیکی",
          "match": [
            "لاستیک",
            "لاستیکی"
          ]
        },
        {
          "label": "پلاست",
          "match": [
            "پلاست",
            "کف پلاست"
          ]
        },
        {
          "label": "چرمی",
          "match": [
            "چرمی"
          ]
        },
        {
          "label": "فوم (EVA)",
          "match": [
            "فوم",
            "EVA",
            "ایوا"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز زیره",
      "options": [
        {
          "label": "۳۵ تا ۳۹",
          "match": [
            "35",
            "36",
            "37",
            "38",
            "39"
          ]
        },
        {
          "label": "۴۰ تا ۴۵",
          "match": [
            "40",
            "41",
            "42",
            "43",
            "44",
            "45"
          ]
        },
        {
          "label": "۲۴ تا ۳۴ (بچگانه)",
          "match": [
            "24",
            "30",
            "34"
          ]
        }
      ]
    }
  ],
  "apparel.bags-shoes": [
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "چرم طبیعی",
          "match": [
            "چرم طبیعی",
            "طبیعی"
          ]
        },
        {
          "label": "چرم تولیدی (مصنوعی)",
          "match": [
            "تولیدی",
            "چرم تولیدی",
            "مصنوعی"
          ]
        },
        {
          "label": "پارچه‌ای",
          "match": [
            "پارچه ای",
            "پارچه‌ای"
          ]
        },
        {
          "label": "نئوپان",
          "match": [
            "نئوپان"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "روزمره",
          "match": [
            "روزمره"
          ]
        },
        {
          "label": "اداری",
          "match": [
            "اداری"
          ]
        },
        {
          "label": "ورزشی",
          "match": [
            "ورزشی"
          ]
        },
        {
          "label": "سفر",
          "match": [
            "سفر",
            "سفری"
          ]
        },
        {
          "label": "مدرسه",
          "match": [
            "مدرسه"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز بندی",
      "options": [
        { "label": "فری‌سایز", "match": ["فری سایز"] },
        { "label": "۳۵-۴۱ (خانم)", "match": ["35", "40"] },
        { "label": "۴۱-۴۶ (مرد)", "match": ["41", "46"] }
      ]
    }
  ],
  "apparel.bags-shoes.bag": [
    {
      "key": "ctype",
      "label": "نوع کیف",
      "options": [
        {
          "label": "دستی",
          "match": [
            "دستی"
          ]
        },
        {
          "label": "دوشی",
          "match": [
            "دوشی"
          ]
        },
        {
          "label": "لپ‌تاپی و اداری",
          "match": [
            "لپ تاپ",
            "لپتاپ",
            "اداری"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "gender",
      "label": "جنسیت",
      "options": [
        {
          "label": "زنانه",
          "match": [
            "زنانه"
          ]
        },
        {
          "label": "مردانه",
          "match": [
            "مردانه"
          ]
        },
        {
          "label": "یونیسکس",
          "match": [
            "یونیسکس",
            "unisex"
          ]
        }
      ]
    }
  ],
  "apparel.bags-shoes.suitcase": [
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "۱۸ اینچ",
          "match": [
            "18"
          ]
        },
        {
          "label": "۲۰ اینچ",
          "match": [
            "20"
          ]
        },
        {
          "label": "۲۴ اینچ",
          "match": [
            "24"
          ]
        },
        {
          "label": "۲۸ اینچ",
          "match": [
            "28"
          ]
        },
        {
          "label": "ست چندسایزه",
          "match": [
            "ست"
          ]
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "ABS و پلی‌کربنات (سخت)",
          "match": [
            "ABS",
            "پلی کربنات",
            "پلی‌کربنات"
          ]
        },
        {
          "label": "پارچه‌ای (نرم)",
          "match": [
            "پارچه ای",
            "پارچه‌ای"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.bags-shoes.backpack": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "کوهنوردی",
          "match": [
            "کوهنوردی"
          ]
        },
        {
          "label": "لپ‌تاپ",
          "match": [
            "لپ تاپ",
            "لپتاپ"
          ]
        },
        {
          "label": "مدرسه",
          "match": [
            "مدرسه"
          ]
        },
        {
          "label": "شهری",
          "match": [
            "شهری"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "capacity",
      "label": "حجم",
      "options": [
        {
          "label": "زیر ۳۰ لیتر",
          "match": [
            "20 لیتر",
            "25 لیتر"
          ]
        },
        {
          "label": "۳۰ تا ۴۵ لیتر",
          "match": [
            "30 لیتر",
            "35 لیتر",
            "40 لیتر",
            "45 لیتر"
          ]
        },
        {
          "label": "۴۵ تا ۶۰ لیتر",
          "match": [
            "50 لیتر",
            "55 لیتر",
            "60 لیتر"
          ]
        },
        {
          "label": "بالای ۶۰ لیتر",
          "match": [
            "70 لیتر",
            "80 لیتر",
            "90 لیتر"
          ]
        }
      ]
    }
  ],
  "apparel.bags-shoes.wallet": [
    {
      "key": "gender",
      "label": "جنسیت",
      "options": [
        {
          "label": "زنانه",
          "match": [
            "زنانه"
          ]
        },
        {
          "label": "مردانه",
          "match": [
            "مردانه"
          ]
        },
        {
          "label": "یونیسکس",
          "match": [
            "یونیسکس",
            "unisex"
          ]
        }
      ]
    },
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "کارت‌خور (باریک)",
          "match": [
            "کارت خور",
            "کارت‌خور"
          ]
        },
        {
          "label": "کلیپس اسکناسی",
          "match": [
            "کلیپس",
            "اسکناسی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.bags-shoes.sport-bag": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "دوشی",
          "match": [
            "دوشی"
          ]
        },
        {
          "label": "دستی",
          "match": [
            "دستی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "کوچک",
          "match": [
            "کوچک"
          ]
        },
        {
          "label": "متوسط",
          "match": [
            "متوسط"
          ]
        },
        {
          "label": "بزرگ",
          "match": [
            "بزرگ"
          ]
        }
      ]
    }
  ],
  "apparel.bags-shoes.cosmetic-bag": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "تکی",
          "match": [
            "تکی"
          ]
        },
        {
          "label": "ست چندتکه",
          "match": [
            "ست"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "کوچک",
          "match": [
            "کوچک"
          ]
        },
        {
          "label": "متوسط",
          "match": [
            "متوسط"
          ]
        },
        {
          "label": "بزرگ",
          "match": [
            "بزرگ"
          ]
        }
      ]
    }
  ],
  "apparel.bags-shoes.women": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "مجلسی (پامپ)",
          "match": [
            "مجلسی",
            "پامپ"
          ]
        },
        {
          "label": "راحتی",
          "match": [
            "راحتی"
          ]
        },
        {
          "label": "کتانی",
          "match": [
            "کتانی"
          ]
        },
        {
          "label": "صندل",
          "match": [
            "صندل"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "۳۵ تا ۳۷",
          "match": [
            "35",
            "36",
            "37"
          ]
        },
        {
          "label": "۳۸ تا ۴۰",
          "match": [
            "38",
            "39",
            "40"
          ]
        },
        {
          "label": "۴۱ و بالاتر",
          "match": [
            "41",
            "42"
          ]
        }
      ]
    }
  ],
  "apparel.bags-shoes.men": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "اداری و مجلسی",
          "match": [
            "اداری",
            "مجلسی"
          ]
        },
        {
          "label": "راحتی",
          "match": [
            "راحتی"
          ]
        },
        {
          "label": "کتانی",
          "match": [
            "کتانی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "۴۰ تا ۴۲",
          "match": [
            "40",
            "41",
            "42"
          ]
        },
        {
          "label": "۴۳ تا ۴۵",
          "match": [
            "43",
            "44",
            "45"
          ]
        },
        {
          "label": "۴۶ و بالاتر",
          "match": [
            "46",
            "47"
          ]
        }
      ]
    }
  ],
  "apparel.bags-shoes.sport": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "فوتبال",
          "match": [
            "فوتبال",
            "سالی"
          ]
        },
        {
          "label": "دو و پیاده‌روی",
          "match": [
            "پیاده روی",
            "دو و میدانی"
          ]
        },
        {
          "label": "کتانی روزمره",
          "match": [
            "کتانی",
            "اسپرت"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "۳۵ تا ۳۹ (زنانه)",
          "match": [
            "35",
            "36",
            "37",
            "38",
            "39"
          ]
        },
        {
          "label": "۴۰ تا ۴۵ (مردانه)",
          "match": [
            "40",
            "41",
            "42",
            "43",
            "44",
            "45"
          ]
        },
        {
          "label": "۲۴ تا ۳۴ (بچگانه)",
          "match": [
            "24",
            "30",
            "34"
          ]
        }
      ]
    }
  ],
  "apparel.bags-shoes.kids": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "کتانی و اسپرت",
          "match": [
            "کتانی",
            "اسپرت"
          ]
        },
        {
          "label": "مجلسی",
          "match": [
            "مجلسی"
          ]
        },
        {
          "label": "صندل",
          "match": [
            "صندل"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "۲۴ تا ۲۹",
          "match": [
            "24",
            "25",
            "26",
            "27",
            "28",
            "29"
          ]
        },
        {
          "label": "۳۰ تا ۳۵",
          "match": [
            "30",
            "31",
            "32",
            "33",
            "34",
            "35"
          ]
        },
        {
          "label": "۳۶ تا ۳۸",
          "match": [
            "36",
            "37",
            "38"
          ]
        }
      ]
    }
  ],
  "apparel.accessories": [
    {
      "key": "gender",
      "label": "جنسیت",
      "options": [
        {
          "label": "مردانه",
          "match": [
            "مردانه"
          ]
        },
        {
          "label": "زنانه",
          "match": [
            "زنانه"
          ]
        },
        {
          "label": "یونیسکس",
          "match": [
            "یونیسکس",
            "unisex"
          ]
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "چرم",
          "match": [
            "چرم",
            "چرمی"
          ]
        },
        {
          "label": "پارچه‌ای و بافتنی",
          "match": [
            "پارچه ای",
            "بافتنی",
            "بافت"
          ]
        },
        {
          "label": "فلزی (استیل)",
          "match": [
            "استیل",
            "فلزی"
          ]
        },
        {
          "label": "پلاستیکی",
          "match": [
            "پلاستیکی",
            "پلاستیک"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "usage",
      "label": "بازار مصرف",
      "options": [
        { "label": "عمده/مغازه", "match": ["عمده"] },
        { "label": "صادراتی", "match": ["صادرات"] }
      ]
    }
  ],
  "apparel.accessories.hair": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "گل سر",
          "match": [
            "گل سر",
            "گلسر"
          ]
        },
        {
          "label": "بند و گیر مو",
          "match": [
            "گیر مو",
            "بند مو"
          ]
        },
        {
          "label": "سنجاق و کلیپس",
          "match": [
            "سنجاق",
            "کلیپس"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.accessories.scarf": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "روسری",
          "match": [
            "روسری"
          ]
        },
        {
          "label": "شال",
          "match": [
            "شال"
          ]
        },
        {
          "label": "شال‌گردن و اسکارف",
          "match": [
            "اسکارف",
            "شال گردن"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "حریر",
          "match": [
            "حریر"
          ]
        },
        {
          "label": "کرپ",
          "match": [
            "کرپ"
          ]
        },
        {
          "label": "ساتن",
          "match": [
            "ساتن"
          ]
        },
        {
          "label": "نخی",
          "match": [
            "نخی"
          ]
        },
        {
          "label": "مخمل",
          "match": [
            "مخمل"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.accessories.hat": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "بافتنی",
          "match": [
            "بافتنی"
          ]
        },
        {
          "label": "کپ",
          "match": [
            "کپ"
          ]
        },
        {
          "label": "شاپو",
          "match": [
            "شاپو"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.accessories.glove": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "بافتنی",
          "match": [
            "بافتنی"
          ]
        },
        {
          "label": "چرمی",
          "match": [
            "چرمی"
          ]
        },
        {
          "label": "اپراتوری (کار)",
          "match": [
            "اپراتوری"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.accessories.belt": [
    {
      "key": "size",
      "label": "طول",
      "options": [
        {
          "label": "کوتاه (تا ۱۰۵ سانت)",
          "match": []
        },
        {
          "label": "متوسط (۱۰۵ تا ۱۱۵ سانت)",
          "match": []
        },
        {
          "label": "بلند (بالای ۱۱۵ سانت)",
          "match": []
        }
      ]
    }
  ],
  "apparel.accessories.watch": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "رومی (کپی برند)",
          "match": [
            "رومی"
          ]
        },
        {
          "label": "کلاسیک عقربه‌ای",
          "match": [
            "کلاسیک",
            "عقربه"
          ]
        },
        {
          "label": "اسپرت",
          "match": [
            "اسپرت"
          ]
        },
        {
          "label": "دیجیتال",
          "match": [
            "دیجیتال"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس بدنه و بند",
      "options": [
        {
          "label": "استیل",
          "match": [
            "استیل"
          ]
        },
        {
          "label": "چرم",
          "match": [
            "چرم"
          ]
        },
        {
          "label": "رابری و سیلیکونی",
          "match": [
            "رابری",
            "سیلیکونی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.accessories.glasses": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "آفتابی",
          "match": [
            "آفتابی"
          ]
        },
        {
          "label": "طبی (فریم)",
          "match": [
            "طبی",
            "فریم"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "پلی‌کربنات (لنز)",
          "match": [
            "پلی کربنات",
            "پلی‌کربنات"
          ]
        },
        {
          "label": "استیل (فریم)",
          "match": [
            "استیل",
            "فلزی"
          ]
        },
        {
          "label": "پلاستیکی (فریم)",
          "match": [
            "پلاستیکی",
            "پلاستیک"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "apparel.accessories.jewelry": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "گردنبند",
          "match": [
            "گردنبند"
          ]
        },
        {
          "label": "دستبند",
          "match": [
            "دستبند"
          ]
        },
        {
          "label": "گوشواره",
          "match": [
            "گوشواره"
          ]
        },
        {
          "label": "انگشتری",
          "match": [
            "انگشتری"
          ]
        },
        {
          "label": "ست کامل",
          "match": [
            "ست"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "استیل",
          "match": [
            "استیل"
          ]
        },
        {
          "label": "نقره",
          "match": [
            "نقره"
          ]
        },
        {
          "label": "برنج و آلیاژ",
          "match": [
            "برنجی",
            "آلیاژ"
          ]
        },
        {
          "label": "فانتزی",
          "match": [
            "فانتزی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ]
} as const;
