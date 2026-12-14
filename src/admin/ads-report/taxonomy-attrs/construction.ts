/**
 * ─── اتریبیوت‌های شاخهٔ مصالح و تجهیزات ساختمان (construction) — ۲۹-۱۱ ──────────────────────
 *
 * 44 گره / 88 اتریبیوت / 339 گزینه — طبق قانون کلی
 * (خواستهٔ مالک): خانواده اتریبیوت عمومیِ همهٔ فرزندان، برگ فقط تخصصی خودش؛
 * یونیورسال‌های ریشه (بسته‌بندی/برند/درجه/کشور مبدأ) به‌ارث رسیده و تکرار
 * نشده‌اند مگر نسخهٔ تخصصی همان کلید. گزینه‌ها/مترادف‌های match از نام‌های
 * واقعی آگهی‌های بازار (تحقیق وب ۲۹-۱۱) — بدون دادهٔ الکی.
 */

import type { TaxonomyAttr } from '../taxonomy-v2';
import { TAXONOMY_UNIVERSAL_ATTRS } from './universal';

export const CONSTRUCTION_ATTRS: Record<string, TaxonomyAttr[]> = {
  "construction": [
    ...TAXONOMY_UNIVERSAL_ATTRS,
    {
      "key": "usage",
      "label": "کاربرد",
      "options": [
        { "label": "ملکی / مسکونی", "match": ["مسکونی", "ملکی"] },
        { "label": "پیمانکاری / ساختمانی", "match": ["پیمانکار", "ساختمانی"] },
        { "label": "صنعتی", "match": ["صنعتی"] }
      ]
    }
,    {
      "key": "standard",
      "label": "استاندارد ملی",
      "options": [
        { "label": "دارد (INSO)", "match": ["استاندارد ملی", "inso"] },
        { "label": "نامشخص", "match": [] }
      ]
    },
    {
      "key": "scale",
      "label": "مقیاس پروژه",
      "options": [
        { "label": "مسکونی", "match": ["مسکونی"] },
        { "label": "تجاری", "match": ["تجاری"] },
        { "label": "صنعتی", "match": ["صنعتی"] }
      ]
    }
  ],
  "construction.materials": [
    {
      "key": "pack",
      "label": "بسته‌بندی",
      "hint": "شکل عرضه بار به خریدار عمده",
      "options": [
        {
          "label": "فله (بار)",
          "match": [
            "فله"
          ]
        },
        {
          "label": "کیسه (پاکت)",
          "match": [
            "کیسه",
            "پاکت"
          ]
        },
        {
          "label": "پالت",
          "match": [
            "پالت"
          ]
        },
        {
          "label": "بسته شیرینگ",
          "match": [
            "شیرینگ",
            "بسته بندی"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "ملات و بتن",
          "match": [
            "بتن",
            "ملات"
          ]
        },
        {
          "label": "دیوار و جدار",
          "match": [
            "دیوار",
            "جدار"
          ]
        },
        {
          "label": "سقف",
          "match": [
            "سقف"
          ]
        },
        {
          "label": "عایق و پرکننده",
          "match": [
            "عایق",
            "پرکننده"
          ]
        }
      ]
    },
    {
      "key": "bagtype",
      "label": "نوع بسته",
      "options": [
        { "label": "گونی ۲۵/۵۰ کیلو", "match": ["گونی", "25", "50"] },
        { "label": "جامد/سilo", "match": ["silو", "سilo"] },
        { "label": "فله/تناژ", "match": ["فله"] }
      ]
    }
  ],
  "construction.materials.cement": [
    {
      "key": "ctype",
      "label": "تیپ سیمان",
      "hint": "تیپ پرتلند طبق استاندارد ملی (ISIRI 389)",
      "options": [
        {
          "label": "پرتلند تیپ ۱",
          "match": [
            "تیپ 1",
            "type 1"
          ]
        },
        {
          "label": "پرتلند تیپ ۲",
          "match": [
            "تیپ 2",
            "type 2"
          ]
        },
        {
          "label": "پرتلند تیپ ۵ (ضد سولفات)",
          "match": [
            "تیپ 5",
            "ضد سولفات"
          ]
        },
        {
          "label": "پوزولانی",
          "match": [
            "پوزولانی",
            "پوزولان"
          ]
        },
        {
          "label": "سیمان سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "brand",
      "label": "برند",
      "hint": "کارخانه‌های سیمان معروف ایران",
      "options": [
        {
          "label": "بدون برند",
          "match": [
            "فله",
            "بدون برند",
            "بدون مارک"
          ]
        },
        {
          "label": "سپهر",
          "match": [
            "سپهر"
          ]
        },
        {
          "label": "دشتستان",
          "match": [
            "دشتستان"
          ]
        },
        {
          "label": "ایلام",
          "match": [
            "ایلام"
          ]
        },
        {
          "label": "تهران",
          "match": [
            "تهران"
          ]
        },
        {
          "label": "فیروزکوه",
          "match": [
            "فیروزکوه"
          ]
        },
        {
          "label": "اصفهان",
          "match": [
            "اصفهان"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "standard",
      "label": "نوع سیمان",
      "options": [
        { "label": "پوزولانی (۴۲۵)", "match": ["پوزولانی"] },
        { "label": "تیپ ۱ (اوپک)", "match": ["تیپ 1", "opс"] },
        { "label": "تیپ ۲ (متوسط)", "match": ["تیپ 2"] },
        { "label": "تیپ ۵ (ضدسولفات)", "match": ["تیپ 5"] }
      ]
    }
  ],
  "construction.materials.gypsum": [
    {
      "key": "ctype",
      "label": "نوع گچ",
      "options": [
        {
          "label": "ساختمانی (سفیدکاری)",
          "match": [
            "ساختمانی",
            "سفیدکاری"
          ]
        },
        {
          "label": "سفید (براق)",
          "match": [
            "گچ سفید",
            "سفید براق"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربرد",
      "options": [
        { "label": "نازک‌کاری (سفید)", "match": ["سفید"] },
        { "label": "ساختمانی (معمولی)", "match": ["معمولی", "ساختمانی"] },
        { "label": "مدیکال/دندان", "match": ["دندان", "مدیکال"] }
      ]
    }
  ],
  "construction.materials.brick": [
    {
      "key": "ctype",
      "label": "نوع آجر",
      "options": [
        {
          "label": "سفال",
          "match": [
            "سفال"
          ]
        },
        {
          "label": "لفتون",
          "match": [
            "لفتون",
            "لفتن"
          ]
        },
        {
          "label": "فشاری (گری)",
          "match": [
            "فشاری",
            "گری",
            "زبره"
          ]
        },
        {
          "label": "نما (کلینکر)",
          "match": [
            "آجر نما",
            "کلینکر"
          ]
        },
        {
          "label": "نسوز",
          "match": [
            "نسوز"
          ]
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ",
      "options": [
        {
          "label": "زرد",
          "match": [
            "زرد"
          ]
        },
        {
          "label": "قرمز",
          "match": [
            "قرمز"
          ]
        },
        {
          "label": "گلبهی",
          "match": [
            "گلبهی",
            "گل بهی"
          ]
        },
        {
          "label": "قهوه‌ای",
          "match": [
            "قهوه ای"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.materials.block": [
    {
      "key": "ctype",
      "label": "نوع بلوک",
      "options": [
        {
          "label": "بتنی (سیمانی)",
          "match": [
            "بتنی",
            "سیمانی"
          ]
        },
        {
          "label": "سبک AAC (هبلکس)",
          "match": [
            "هبلکس",
            "aac",
            "بلوک سبک"
          ]
        },
        {
          "label": "لیکا (پوکه)",
          "match": [
            "لیکا"
          ]
        },
        {
          "label": "سفالی",
          "match": [
            "سفالی"
          ]
        },
        {
          "label": "گچی",
          "match": [
            "بلوک گچی",
            "گچی"
          ]
        },
        {
          "label": "شیشه‌ای",
          "match": [
            "بلوک شیشه",
            "شیشه ای"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۱۰ سانت",
          "match": [
            "10 سانت",
            "10 سانتی"
          ]
        },
        {
          "label": "۱۵ سانت",
          "match": [
            "15 سانت",
            "15 سانتی"
          ]
        },
        {
          "label": "۲۰ سانت",
          "match": [
            "20 سانت",
            "20 سانتی"
          ]
        },
        {
          "label": "۲۵ سانت و بیشتر",
          "match": [
            "25 سانت",
            "30 سانت"
          ]
        }
      ]
    },
    {
      "key": "brand",
      "label": "برند",
      "options": [
        {
          "label": "بدون برند",
          "match": [
            "فله",
            "بدون برند",
            "بدون مارک"
          ]
        },
        {
          "label": "هبلکس",
          "match": [
            "هبلکس"
          ]
        },
        {
          "label": "سیپورکس",
          "match": [
            "سیپورکس"
          ]
        },
        {
          "label": "مانالکس",
          "match": [
            "مانالکس"
          ]
        },
        {
          "label": "لیکا",
          "match": [
            "لیکا"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.materials.sand": [
    {
      "key": "ctype",
      "label": "نوع شن و ماسه",
      "options": [
        {
          "label": "ماسه نخودی",
          "match": [
            "نخودی"
          ]
        },
        {
          "label": "ماسه بادامی",
          "match": [
            "بادامی"
          ]
        },
        {
          "label": "ماسه شکسته (تیزه)",
          "match": [
            "شکسته",
            "تیزه"
          ]
        },
        {
          "label": "ماسه شسته",
          "match": [
            "شسته"
          ]
        }
      ]
    },
    {
      "key": "proc",
      "label": "شست‌وشو",
      "options": [
        { "label": "شسته", "match": ["شسته"] },
        { "label": "ناشسته (بادی)", "match": ["ناشسته", "بادی"] }
      ]
    }
  ],
  "construction.materials.joist-block": [
    {
      "key": "ctype",
      "label": "نوع تیرچه",
      "options": [
        {
          "label": "بتنی پیش‌تنیده",
          "match": [
            "پیش تنیده",
            "پیشتنیده"
          ]
        },
        {
          "label": "فولادی (فلزی)",
          "match": [
            "فولادی",
            "فلزی"
          ]
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس بلوک سقف",
      "options": [
        {
          "label": "سفالی",
          "match": [
            "سفالی"
          ]
        },
        {
          "label": "بتنی",
          "match": [
            "بتنی"
          ]
        },
        {
          "label": "فومی (پلی‌استایرن)",
          "match": [
            "فومی",
            "پلی استایرن"
          ]
        },
        {
          "label": "لیکا",
          "match": [
            "لیکا"
          ]
        }
      ]
    }
  ],
  "construction.materials.foam": [
    {
      "key": "ctype",
      "label": "نوع فوم",
      "options": [
        {
          "label": "یونولیت (EPS)",
          "match": [
            "یونولیت",
            "eps"
          ]
        },
        {
          "label": "فوم اکسترود (XPS)",
          "match": [
            "xps",
            "اکسترود"
          ]
        },
        {
          "label": "پلی‌یورتان",
          "match": [
            "پلی یورتان",
            "پلیورتان"
          ]
        }
      ]
    },
    {
      "key": "density",
      "label": "دانسیته",
      "hint": "چگالی فوم بر حسب کیلوگرم بر مترمکعب",
      "options": [
        {
          "label": "دانسیته ۱۰",
          "match": [
            "دانسیته 10",
            "دانسیته ۱۰"
          ]
        },
        {
          "label": "دانسیته ۱۵",
          "match": [
            "دانسیته 15",
            "دانسیته ۱۵"
          ]
        },
        {
          "label": "دانسیته ۲۰",
          "match": [
            "دانسیته 20",
            "دانسیته ۲۰"
          ]
        },
        {
          "label": "دانسیته ۲۵",
          "match": [
            "دانسیته 25",
            "دانسیته ۲۵"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۲ سانت",
          "match": [
            "2 سانت",
            "2 سانتی"
          ]
        },
        {
          "label": "۳ سانت",
          "match": [
            "3 سانت",
            "3 سانتی"
          ]
        },
        {
          "label": "۵ سانت",
          "match": [
            "5 سانت",
            "5 سانتی"
          ]
        },
        {
          "label": "۱۰ سانت",
          "match": [
            "10 سانت",
            "10 سانتی"
          ]
        }
      ]
    }
  ],
  "construction.materials.precast": [
    {
      "key": "ctype",
      "label": "نوع پانل",
      "options": [
        {
          "label": "پانل بتنی",
          "match": [
            "پانل بتنی",
            "بتنی"
          ]
        },
        {
          "label": "پانل سبک (LCP)",
          "match": [
            "lcp",
            "پانل سبک"
          ]
        },
        {
          "label": "دیوار خود ایستا",
          "match": [
            "خود ایستا",
            "خودایستا"
          ]
        },
        {
          "label": "پانل گچی",
          "match": [
            "پانل گچی",
            "دیوار گچی"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربرد",
      "options": [
        { "label": "دیوار/پیرامون", "match": ["دیوار"] },
        { "label": "کف/پارکینگ", "match": ["کف", "پارکینگ"] },
        { "label": "سازه/ستون", "match": ["سازه", "ستون"] }
      ]
    }
  ],
  "construction.materials.drywall": [
    {
      "key": "ctype",
      "label": "نوع پنل",
      "options": [
        {
          "label": "معمولی",
          "match": [
            "معمولی",
            "ساده"
          ]
        },
        {
          "label": "مقاوم رطوبت (FM)",
          "match": [
            "fm",
            "ضد آب",
            "رطوبت"
          ]
        },
        {
          "label": "ضد حریق (FR)",
          "match": [
            "fr",
            "ضد حریق"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۹/۵ میل",
          "match": [
            "9.5",
            "9/5"
          ]
        },
        {
          "label": "۱۲/۵ میل",
          "match": [
            "12.5",
            "12/5"
          ]
        },
        {
          "label": "۱۵ میل",
          "match": [
            "15 میل"
          ]
        }
      ]
    }
  ],
  "construction.stone": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "نما (بیرونی)",
          "match": [
            "نما"
          ]
        },
        {
          "label": "کف",
          "match": [
            "کف"
          ]
        },
        {
          "label": "دیوار داخلی",
          "match": [
            "دیوار داخلی",
            "دیوار"
          ]
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ",
      "options": [
        {
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "کرم (بژ)",
          "match": [
            "کرم",
            "بژ"
          ]
        },
        {
          "label": "خاکستری (طوسی)",
          "match": [
            "خاکستری",
            "طوسی"
          ]
        },
        {
          "label": "قهوه‌ای",
          "match": [
            "قهوه ای"
          ]
        },
        {
          "label": "مشکی",
          "match": [
            "مشکی",
            "سیاه"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "surface",
      "label": "سطح",
      "options": [
        {
          "label": "براق (پولیش)",
          "match": [
            "براق",
            "پولیش"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        },
        {
          "label": "بافت‌دار (لمبه)",
          "match": [
            "لمبه",
            "بافت دار",
            "بافتدار"
          ]
        }
      ]
    }
  ],
  "construction.stone.stone": [
    {
      "key": "ctype",
      "label": "نوع سنگ",
      "options": [
        {
          "label": "تراورتن",
          "match": [
            "تراورتن"
          ]
        },
        {
          "label": "مرمریت",
          "match": [
            "مرمریت"
          ]
        },
        {
          "label": "گرانیت",
          "match": [
            "گرانیت"
          ]
        },
        {
          "label": "اونیکس",
          "match": [
            "اونیکس",
            "انیکس"
          ]
        },
        {
          "label": "سنگ لاشه",
          "match": [
            "لاشه",
            "سنگ خام"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "proc",
      "label": "فرآوری",
      "options": [
        {
          "label": "پولیش",
          "match": [
            "پولیش",
            "براق"
          ]
        },
        {
          "label": "لمبه",
          "match": [
            "لمبه"
          ]
        },
        {
          "label": "آنتیک",
          "match": [
            "آنتیک",
            "انتیک"
          ]
        },
        {
          "label": "شکسته",
          "match": [
            "شکسته"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۱ سانت",
          "match": [
            "1 سانت",
            "1 سانتی"
          ]
        },
        {
          "label": "۱/۵ سانت",
          "match": [
            "1.5 سانت",
            "1/5 سانت"
          ]
        },
        {
          "label": "۲ سانت",
          "match": [
            "2 سانت",
            "2 سانتی"
          ]
        },
        {
          "label": "۳ سانت و بیشتر",
          "match": [
            "3 سانت",
            "4 سانت"
          ]
        }
      ]
    }
  ],
  "construction.stone.tile": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "کاشی دیوار",
          "match": [
            "کاشی دیوار",
            "دیواری"
          ]
        },
        {
          "label": "سرامیک کف",
          "match": [
            "سرامیک کف",
            "سرامیک"
          ]
        },
        {
          "label": "پرسلان",
          "match": [
            "پرسلان",
            "پورسلان"
          ]
        },
        {
          "label": "نیمه‌پرسلان",
          "match": [
            "نیمه پرسلان",
            "نیمه پورسلان"
          ]
        },
        {
          "label": "آبنوس (تیره)",
          "match": [
            "آبنوس"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "۳۰×۶۰",
          "match": [
            "30*60",
            "60*30",
            "30x60",
            "60x30"
          ]
        },
        {
          "label": "۴۰×۴۰",
          "match": [
            "40*40",
            "40x40"
          ]
        },
        {
          "label": "۵۰×۵۰",
          "match": [
            "50*50",
            "50x50"
          ]
        },
        {
          "label": "۶۰×۶۰",
          "match": [
            "60*60",
            "60x60"
          ]
        },
        {
          "label": "۸۰×۸۰",
          "match": [
            "80*80",
            "80x80"
          ]
        },
        {
          "label": "۶۰×۱۲۰",
          "match": [
            "60*120",
            "120*60",
            "60x120",
            "120x60"
          ]
        }
      ]
    }
  ],
  "construction.wood": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "ساختمانی",
          "match": [
            "ساختمانی"
          ]
        },
        {
          "label": "مبلمان و دکور",
          "match": [
            "مبلمان",
            "دکور",
            "دکوراتیو"
          ]
        },
        {
          "label": "صنعتی و بسته‌بندی",
          "match": [
            "صنعتی",
            "قالب",
            "بسته بندی"
          ]
        }
      ]
    },
    {
      "key": "form",
      "label": "شکل عرضه",
      "options": [
        {
          "label": "الوار (تخته)",
          "match": [
            "الوار",
            "تخته"
          ]
        },
        {
          "label": "ورق (شیت)",
          "match": [
            "شیت",
            "ورق"
          ]
        }
      ]
    },
    {
      "key": "packtype",
      "label": "نوع عرضه",
      "options": [
        { "label": "شاخه/چوب خام", "match": ["شاخه", "خام"] },
        { "label": "بریده (متری)", "match": ["برش", "متری"] },
        { "label": "پالت/صندوق", "match": ["پالت", "صندوق"] }
      ]
    }
  ],
  "construction.wood.timber": [
    {
      "key": "ctype",
      "label": "نوع چوب",
      "options": [
        {
          "label": "روسی (اسپروس)",
          "match": [
            "روسی",
            "اسپروس"
          ]
        },
        {
          "label": "راش",
          "match": [
            "راش"
          ]
        },
        {
          "label": "بلوط",
          "match": [
            "بلوط"
          ]
        },
        {
          "label": "گردو",
          "match": [
            "گردو"
          ]
        },
        {
          "label": "افرا",
          "match": [
            "افرا"
          ]
        },
        {
          "label": "توسکا",
          "match": [
            "توسکا"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "proc",
      "label": "عمل‌آوری",
      "options": [
        {
          "label": "خشک (کوره‌خشک)",
          "match": [
            "خشک کنه",
            "کوره خشک",
            "خشک"
          ]
        },
        {
          "label": "خام (تازه)",
          "match": [
            "خام"
          ]
        }
      ]
    }
  ],
  "construction.wood.mdf": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "ام‌دی‌اف خام",
          "match": [
            "mdf",
            "ام دی اف"
          ]
        },
        {
          "label": "نئوپان خام",
          "match": [
            "نئوپان"
          ]
        },
        {
          "label": "روکش ملامینه",
          "match": [
            "روکش",
            "ملامینه"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۳ میل",
          "match": [
            "3 میل",
            "3 میلی"
          ]
        },
        {
          "label": "۸ میل",
          "match": [
            "8 میل",
            "8 میلی"
          ]
        },
        {
          "label": "۱۶ میل",
          "match": [
            "16 میل",
            "16 میلی"
          ]
        },
        {
          "label": "۱۸ میل",
          "match": [
            "18 میل",
            "18 میلی"
          ]
        },
        {
          "label": "۲۵ میل",
          "match": [
            "25 میل",
            "25 میلی"
          ]
        }
      ]
    }
  ],
  "construction.openings": [
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "UPVC (پی‌وی‌سی)",
          "match": [
            "upvc",
            "u pvc",
            "پی وی سی"
          ]
        },
        {
          "label": "آلومینیوم",
          "match": [
            "آلومینیوم",
            "الومینیوم",
            "آلومینیومی"
          ]
        },
        {
          "label": "چوب",
          "match": [
            "چوب",
            "چوبی"
          ]
        },
        {
          "label": "استیل",
          "match": [
            "استیل"
          ]
        },
        {
          "label": "آهن (فولادی)",
          "match": [
            "آهنی",
            "آهن",
            "فولادی"
          ]
        },
        {
          "label": "شیشه",
          "match": [
            "شیشه",
            "شیشه ای"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "مسکونی",
          "match": [
            "مسکونی"
          ]
        },
        {
          "label": "تجاری و اداری",
          "match": [
            "تجاری",
            "اداری"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        }
      ]
    },
    {
      "key": "standard",
      "label": "پروفیل",
      "options": [
        { "label": "وکی‌کی", "match": ["وکیکی"] },
        { "label": "یوروپروفیل", "match": ["یوروپروفیل"] },
        { "label": "ایرانی", "match": ["ایرانی"] }
      ]
    }
  ],
  "construction.openings.door-window": [
    {
      "key": "ctype",
      "label": "نوع محصول",
      "options": [
        {
          "label": "پنجره",
          "match": [
            "پنجره"
          ]
        },
        {
          "label": "درب داخلی",
          "match": [
            "درب داخلی",
            "درب اتاق"
          ]
        },
        {
          "label": "درب ورودی",
          "match": [
            "درب ورودی",
            "درب اصلی"
          ]
        },
        {
          "label": "درب ضدسرقت",
          "match": [
            "ضد سرقت",
            "ضدسرقت",
            "سکوریته"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "glass",
      "label": "شیشه",
      "options": [
        {
          "label": "تک‌جداره",
          "match": [
            "تک جداره",
            "تکجداره"
          ]
        },
        {
          "label": "دوجداره",
          "match": [
            "دو جداره",
            "دوجداره",
            "دویمن"
          ]
        }
      ]
    }
  ],
  "construction.openings.railing": [
    {
      "key": "place",
      "label": "محل نصب",
      "options": [
        {
          "label": "بالکن",
          "match": [
            "بالکن"
          ]
        },
        {
          "label": "پنجره (حفاظ)",
          "match": [
            "پنجره",
            "حفاظ"
          ]
        },
        {
          "label": "باغچه و محوطه",
          "match": [
            "باغچه",
            "محوطه"
          ]
        },
        {
          "label": "پشت‌بام",
          "match": [
            "پشت بام"
          ]
        }
      ]
    },
    {
      "key": "style",
      "label": "طرح",
      "options": [
        {
          "label": "مدرن",
          "match": [
            "مدرن"
          ]
        },
        {
          "label": "کلاسیک",
          "match": [
            "کلاسیک"
          ]
        }
      ]
    }
  ],
  "construction.openings.elevator": [
    {
      "key": "ctype",
      "label": "نوع آسانسور",
      "options": [
        {
          "label": "گیربکسی (کششی)",
          "match": [
            "گیربکس",
            "گیربکسی"
          ]
        },
        {
          "label": "هیدرولیک",
          "match": [
            "هیدرولیک",
            "هیدرولیکی"
          ]
        }
      ]
    },
    {
      "key": "capacity",
      "label": "ظرفیت",
      "options": [
        {
          "label": "۴ نفره",
          "match": [
            "4 نفره",
            "چهار نفره"
          ]
        },
        {
          "label": "۶ نفره",
          "match": [
            "6 نفره",
            "شش نفره"
          ]
        },
        {
          "label": "۸ نفره",
          "match": [
            "8 نفره",
            "هشت نفره"
          ]
        },
        {
          "label": "۱۰ نفره و بیشتر",
          "match": [
            "10 نفره",
            "12 نفره",
            "16 نفره"
          ]
        }
      ]
    },
    {
      "key": "service",
      "label": "نوع سرویس",
      "options": [
        {
          "label": "مسافری",
          "match": [
            "مسافری"
          ]
        },
        {
          "label": "باربری",
          "match": [
            "باربری",
            "بار بر"
          ]
        }
      ]
    }
  ],
  "construction.insulation": [
    {
      "key": "usage",
      "label": "کاربری عایق",
      "options": [
        {
          "label": "رطوبتی",
          "match": [
            "رطوبتی",
            "رطوبت"
          ]
        },
        {
          "label": "حرارتی",
          "match": [
            "حرارتی",
            "حرارت"
          ]
        },
        {
          "label": "صوتی",
          "match": [
            "صوتی",
            "آکوستیک"
          ]
        },
        {
          "label": "نسوز (حرارت بالا)",
          "match": [
            "نسوز"
          ]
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
            "رول"
          ]
        },
        {
          "label": "تخته",
          "match": [
            "تخته",
            "پانل"
          ]
        },
        {
          "label": "بلنکت",
          "match": [
            "بلنکت"
          ]
        },
        {
          "label": "ورق",
          "match": [
            "ورق"
          ]
        },
        {
          "label": "پشم (فله)",
          "match": [
            "پشم",
            "فله"
          ]
        }
      ]
    },
    {
      "key": "standard",
      "label": "خاصیت",
      "options": [
        { "label": "نسوز", "match": ["نسوز"] },
        { "label": "ضدرطوبت", "match": ["ضدرطوبت", "رطوبت"] },
        { "label": "آکوستیک", "match": ["آکوستیک"] }
      ]
    }
  ],
  "construction.insulation.insulation": [
    {
      "key": "ctype",
      "label": "نوع عایق",
      "options": [
        {
          "label": "ایزوگام (رول قیر-پلیمری)",
          "match": [
            "ایزوگام"
          ]
        },
        {
          "label": "ژئوممبران (HDPE)",
          "match": [
            "ژئوممبران"
          ]
        },
        {
          "label": "عایق مایع (اکریلیک/قیر)",
          "match": [
            "عایق مایع",
            "اکریلیک",
            "قیر مایع"
          ]
        }
      ]
    },
    {
      "key": "place",
      "label": "محل مصرف",
      "options": [
        {
          "label": "بام",
          "match": [
            "بام",
            "پشت بام"
          ]
        },
        {
          "label": "سرویس بهداشتی و آشپزخانه",
          "match": [
            "حمام",
            "سرویس بهداشتی"
          ]
        },
        {
          "label": "فونداسیون (پی)",
          "match": [
            "فونداسیون"
          ]
        },
        {
          "label": "استخر و محوطه",
          "match": [
            "استخر",
            "محوطه"
          ]
        }
      ]
    }
  ],
  "construction.insulation.rockwool": [
    {
      "key": "density",
      "label": "دانسیته",
      "hint": "چگالی بر حسب کیلوگرم بر مترمکعب",
      "options": [
        {
          "label": "دانسیته ۵۰",
          "match": [
            "دانسیته 50",
            "دانسیته ۵۰"
          ]
        },
        {
          "label": "دانسیته ۸۰",
          "match": [
            "دانسیته 80",
            "دانسیته ۸۰"
          ]
        },
        {
          "label": "دانسیته ۱۰۰",
          "match": [
            "دانسیته 100",
            "دانسیته ۱۰۰"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۳ سانت",
          "match": [
            "3 سانت",
            "3 سانتی"
          ]
        },
        {
          "label": "۵ سانت",
          "match": [
            "5 سانت",
            "5 سانتی"
          ]
        },
        {
          "label": "۱۰ سانت",
          "match": [
            "10 سانت",
            "10 سانتی"
          ]
        }
      ]
    }
  ],
  "construction.insulation.glasswool": [
    {
      "key": "form",
      "label": "شکل عرضه",
      "options": [
        {
          "label": "بلنکت",
          "match": [
            "بلنکت"
          ]
        },
        {
          "label": "رول",
          "match": [
            "رول"
          ]
        },
        {
          "label": "لوله‌ای (پایپ)",
          "match": [
            "لوله ای",
            "پایپ"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۵ سانت",
          "match": [
            "5 سانت",
            "5 سانتی"
          ]
        },
        {
          "label": "۱۰ سانت",
          "match": [
            "10 سانت",
            "10 سانتی"
          ]
        }
      ]
    }
  ],
  "construction.insulation.refractory": [
    {
      "key": "temperature",
      "label": "دمای تحمل",
      "options": [
        {
          "label": "تا ۱۲۶۰ درجه",
          "match": [
            "1260",
            "۱۲۶۰"
          ]
        },
        {
          "label": "تا ۱۴۰۰ درجه",
          "match": [
            "1400",
            "۱۴۰۰"
          ]
        }
      ]
    }
  ],
  "construction.mep": [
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
          "label": "برنج",
          "match": [
            "برنج"
          ]
        },
        {
          "label": "آلومینیوم",
          "match": [
            "آلومینیوم",
            "الومینیوم"
          ]
        },
        {
          "label": "فولاد (آهنی)",
          "match": [
            "فولاد",
            "آهنی"
          ]
        },
        {
          "label": "پلاستیک",
          "match": [
            "پلاستیک",
            "abs"
          ]
        },
        {
          "label": "کریستال (شیشه)",
          "match": [
            "کریستال",
            "شیشه"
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
          "label": "مسکونی",
          "match": [
            "مسکونی"
          ]
        },
        {
          "label": "تجاری و اداری",
          "match": [
            "تجاری",
            "اداری",
            "مغازه"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی",
            "کارخانه",
            "کارگاه"
          ]
        }
      ]
    },
    {
      "key": "standard",
      "label": "رده",
      "options": [
        { "label": "گرید A", "match": ["گرید a", "a"] },
        { "label": "گرید معمولی", "match": ["معمولی"] }
      ]
    }
  ],
  "construction.mep.lighting": [
    {
      "key": "place",
      "label": "محل نصب",
      "options": [
        {
          "label": "داخلی",
          "match": [
            "داخلی"
          ]
        },
        {
          "label": "بیرونی (محوطه)",
          "match": [
            "بیرونی",
            "بیرون"
          ]
        }
      ]
    },
    {
      "key": "lightcolor",
      "label": "رنگ نور",
      "options": [
        {
          "label": "آفتابی (گرم)",
          "match": [
            "آفتابی",
            "گرم"
          ]
        },
        {
          "label": "مهتابی (سرد)",
          "match": [
            "مهتابی",
            "سرد",
            "سفید"
          ]
        },
        {
          "label": "رنگی (RGB)",
          "match": [
            "رنگی",
            "rgb",
            "مولتی کالر"
          ]
        }
      ]
    }
  ],
  "construction.mep.lighting.lamp": [
    {
      "key": "ctype",
      "label": "نوع لامپ",
      "options": [
        {
          "label": "LED (ال‌ای‌دی)",
          "match": [
            "led",
            "ال ای دی"
          ]
        },
        {
          "label": "کم‌مصرف (CFL)",
          "match": [
            "کم مصرف",
            "کممصرف"
          ]
        },
        {
          "label": "مهتابی (فلورسنت)",
          "match": [
            "مهتابی",
            "فلورسنت"
          ]
        },
        {
          "label": "رشته‌ای",
          "match": [
            "رشته ای",
            "رشتهای"
          ]
        },
        {
          "label": "هالوژن",
          "match": [
            "هالوژن"
          ]
        }
      ]
    },
    {
      "key": "base",
      "label": "پایه لامپ",
      "options": [
        {
          "label": "سرپیچ درشت (E27)",
          "match": [
            "سرپیچ درشت",
            "e27"
          ]
        },
        {
          "label": "سرپیچ ریز (E14)",
          "match": [
            "سرپیچ ریز",
            "e14"
          ]
        },
        {
          "label": "پایه گوه‌ای (GU10)",
          "match": [
            "gu10",
            "گوه ای"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "power",
      "label": "توان",
      "options": [
        {
          "label": "تا ۱۰ وات",
          "match": [
            "3 وات",
            "5 وات",
            "7 وات",
            "9 وات",
            "10 وات"
          ]
        },
        {
          "label": "۱۰ تا ۲۵ وات",
          "match": [
            "12 وات",
            "15 وات",
            "18 وات",
            "20 وات",
            "24 وات"
          ]
        },
        {
          "label": "۲۵ تا ۵۰ وات",
          "match": [
            "30 وات",
            "36 وات",
            "40 وات",
            "50 وات"
          ]
        },
        {
          "label": "بالای ۵۰ وات",
          "match": [
            "100 وات",
            "150 وات",
            "200 وات",
            "300 وات"
          ]
        }
      ]
    },
    {
      "key": "brand",
      "label": "برند",
      "options": [
        {
          "label": "بدون برند",
          "match": [
            "فله",
            "بدون برند",
            "بدون مارک"
          ]
        },
        {
          "label": "پارس",
          "match": [
            "پارس"
          ]
        },
        {
          "label": "نسیم نور",
          "match": [
            "نسیم نور"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.mep.lighting.light": [
    {
      "key": "ctype",
      "label": "نوع چراغ",
      "options": [
        {
          "label": "سقفی توکار (اسپات)",
          "match": [
            "اسپات",
            "توکار",
            "سقفی توکار"
          ]
        },
        {
          "label": "دیواری (والواش)",
          "match": [
            "دیواری",
            "والواش"
          ]
        },
        {
          "label": "پنل LED (مربع)",
          "match": [
            "پنل",
            "پنلی"
          ]
        },
        {
          "label": "خطی (پروفیل)",
          "match": [
            "خطی"
          ]
        }
      ]
    }
  ],
  "construction.mep.lighting.chandelier": [
    {
      "key": "ctype",
      "label": "سبک",
      "options": [
        {
          "label": "کلاسیک",
          "match": [
            "کلاسیک"
          ]
        },
        {
          "label": "مدرن",
          "match": [
            "مدرن"
          ]
        },
        {
          "label": "کریستالی",
          "match": [
            "کریستالی",
            "کریستال"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "count",
      "label": "تعداد شعله",
      "options": [
        {
          "label": "۳ شعله",
          "match": [
            "3 شعله",
            "سه شعله"
          ]
        },
        {
          "label": "۵ شعله",
          "match": [
            "5 شعله",
            "پنج شعله"
          ]
        },
        {
          "label": "۶ شعله",
          "match": [
            "6 شعله",
            "شش شعله"
          ]
        },
        {
          "label": "۸ شعله",
          "match": [
            "8 شعله",
            "هشت شعله"
          ]
        },
        {
          "label": "۱۲ شعله و بیشتر",
          "match": [
            "12 شعله",
            "16 شعله",
            "24 شعله"
          ]
        }
      ]
    }
  ],
  "construction.mep.lighting.projector": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "LED",
          "match": [
            "led",
            "ال ای دی"
          ]
        },
        {
          "label": "هالوژن",
          "match": [
            "هالوژن"
          ]
        },
        {
          "label": "خورشیدی (شمسی)",
          "match": [
            "شمسی",
            "خورشیدی",
            "سولار"
          ]
        }
      ]
    },
    {
      "key": "power",
      "label": "توان",
      "options": [
        {
          "label": "۵۰ وات",
          "match": [
            "50 وات"
          ]
        },
        {
          "label": "۱۰۰ وات",
          "match": [
            "100 وات"
          ]
        },
        {
          "label": "۲۰۰ وات",
          "match": [
            "200 وات"
          ]
        },
        {
          "label": "۴۰۰ وات",
          "match": [
            "400 وات"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.mep.lighting.abajur": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "ایستاده",
          "match": [
            "ایستاده"
          ]
        },
        {
          "label": "رومیزی",
          "match": [
            "رومیزی"
          ]
        },
        {
          "label": "دیواری",
          "match": [
            "دیواری"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.mep.lighting.string": [
    {
      "key": "ctype",
      "label": "نوع ریسه",
      "options": [
        {
          "label": "توری (پرده‌ای)",
          "match": [
            "توری"
          ]
        },
        {
          "label": "شلنگی",
          "match": [
            "شلنگی",
            "شلنگ"
          ]
        },
        {
          "label": "نواری (SMD)",
          "match": [
            "نواری",
            "smd"
          ]
        },
        {
          "label": "نئون (فلکس)",
          "match": [
            "نئون",
            "فلکس"
          ]
        }
      ]
    }
  ],
  "construction.mep.lighting.pole": [
    {
      "key": "ctype",
      "label": "نوع پایه",
      "options": [
        {
          "label": "باغی (پارکی)",
          "match": [
            "باغی",
            "پارکی"
          ]
        },
        {
          "label": "خیابانی",
          "match": [
            "خیابانی",
            "شهری"
          ]
        }
      ]
    },
    {
      "key": "height",
      "label": "ارتفاع",
      "options": [
        {
          "label": "تا ۳ متری",
          "match": [
            "1 متری",
            "2 متری",
            "3 متری"
          ]
        },
        {
          "label": "۴ تا ۶ متری",
          "match": [
            "4 متری",
            "5 متری",
            "6 متری"
          ]
        },
        {
          "label": "۸ متری و بلندتر",
          "match": [
            "8 متری",
            "10 متری",
            "12 متری"
          ]
        }
      ]
    }
  ],
  "construction.mep.sanitary": [
    {
      "key": "place",
      "label": "محل نصب",
      "options": [
        {
          "label": "آشپزخانه",
          "match": [
            "آشپزخانه",
            "ظرفشویی"
          ]
        },
        {
          "label": "سرویس بهداشتی (حمام)",
          "match": [
            "سرویس بهداشتی",
            "حمام",
            "دستشویی"
          ]
        }
      ]
    },
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "برنج (کروم)",
          "match": [
            "برنج"
          ]
        },
        {
          "label": "استیل",
          "match": [
            "استیل"
          ]
        },
        {
          "label": "چینی (سرامیک)",
          "match": [
            "چینی",
            "سرامیک"
          ]
        },
        {
          "label": "کامپوزیت (گرانیتی/کورین)",
          "match": [
            "گرانیتی",
            "گرانیت",
            "سنگی",
            "کورین"
          ]
        },
        {
          "label": "پلاستیک",
          "match": [
            "پلاستیک",
            "abs"
          ]
        }
      ]
    }
  ],
  "construction.mep.sanitary.faucet": [
    {
      "key": "ctype",
      "label": "نوع شیر",
      "options": [
        {
          "label": "شیر روشویی",
          "match": [
            "شیر روشویی",
            "روشنویی"
          ]
        },
        {
          "label": "شیر آشپزخانه (ظرفشویی)",
          "match": [
            "آشپزخانه",
            "ظرفشویی"
          ]
        },
        {
          "label": "شیر توالت فرنگی",
          "match": [
            "فرنگی",
            "توالت"
          ]
        },
        {
          "label": "شیر دوش",
          "match": [
            "دوش",
            "باران"
          ]
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ و پرداخت",
      "options": [
        {
          "label": "کروم (نقره‌ای)",
          "match": [
            "کروم",
            "نقره ای"
          ]
        },
        {
          "label": "طلایی",
          "match": [
            "طلایی",
            "طلا"
          ]
        },
        {
          "label": "مشکی",
          "match": [
            "مشکی"
          ]
        },
        {
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "brand",
      "label": "برند",
      "options": [
        {
          "label": "بدون برند",
          "match": [
            "فله",
            "بدون برند",
            "بدون مارک"
          ]
        },
        {
          "label": "قهرمان",
          "match": [
            "قهرمان"
          ]
        },
        {
          "label": "زرگر",
          "match": [
            "زرگر"
          ]
        },
        {
          "label": "آیدا",
          "match": [
            "آیدا",
            "ایدا"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.mep.sanitary.washbasin": [
    {
      "key": "ctype",
      "label": "نوع روشویی",
      "options": [
        {
          "label": "کابینتی",
          "match": [
            "کابینتی"
          ]
        },
        {
          "label": "پایه‌دار (ستون)",
          "match": [
            "پایه دار",
            "پدستال",
            "ستون"
          ]
        },
        {
          "label": "توکار (زیرکار)",
          "match": [
            "توکار",
            "زیر کار"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "brand",
      "label": "برند",
      "options": [
        {
          "label": "بدون برند",
          "match": [
            "فله",
            "بدون برند",
            "بدون مارک"
          ]
        },
        {
          "label": "گلسار",
          "match": [
            "گلسار"
          ]
        },
        {
          "label": "دلفین",
          "match": [
            "دلفین"
          ]
        },
        {
          "label": "گاتریا",
          "match": [
            "گاتریا"
          ]
        },
        {
          "label": "زرین‌نیک",
          "match": [
            "زرین نیک"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.mep.sanitary.sink": [
    {
      "key": "ctype",
      "label": "نوع سینک",
      "options": [
        {
          "label": "تک‌لگن",
          "match": [
            "تک لگن",
            "تکلگن"
          ]
        },
        {
          "label": "دولگن",
          "match": [
            "دو لگن",
            "دولگن"
          ]
        },
        {
          "label": "ایستاده",
          "match": [
            "ایستاده"
          ]
        },
        {
          "label": "رکابی (توکار)",
          "match": [
            "رکابی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.mep.sanitary.flush": [
    {
      "key": "ctype",
      "label": "نوع مخزن",
      "options": [
        {
          "label": "توکار",
          "match": [
            "توکار"
          ]
        },
        {
          "label": "روکار",
          "match": [
            "روکار"
          ]
        }
      ]
    }
  ],
  "construction.mep.plumbing": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "رادیاتور پنلی",
          "match": [
            "رادیاتور پنلی",
            "پنلی"
          ]
        },
        {
          "label": "رادیاتور پره‌ای",
          "match": [
            "پره ای",
            "پره‌ای"
          ]
        },
        {
          "label": "لوله و اتصالات",
          "match": [
            "لوله",
            "اتصال"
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
          "label": "پلی‌کا (PVC)",
          "match": [
            "پلی کا",
            "پلیکا",
            "pvc"
          ]
        },
        {
          "label": "پلی‌پروپیلن (PPR)",
          "match": [
            "پلی پروپیلن",
            "ppr"
          ]
        },
        {
          "label": "فولاد",
          "match": [
            "فولاد"
          ]
        },
        {
          "label": "آلومینیوم",
          "match": [
            "آلومینیوم",
            "الومینیوم"
          ]
        },
        {
          "label": "چدن",
          "match": [
            "چدن"
          ]
        }
      ]
    },
    {
      "key": "brand",
      "label": "برند",
      "options": [
        {
          "label": "بدون برند",
          "match": [
            "فله",
            "بدون برند",
            "بدون مارک"
          ]
        },
        {
          "label": "ایران رادیاتور",
          "match": [
            "ایران رادیاتور"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.equipment": [
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "آلومینیوم",
          "match": [
            "آلومینیوم",
            "الومینیوم"
          ]
        },
        {
          "label": "فولاد (آهنی)",
          "match": [
            "فولاد",
            "آهنی",
            "آهن"
          ]
        },
        {
          "label": "استیل",
          "match": [
            "استیل"
          ]
        },
        {
          "label": "چوب",
          "match": [
            "چوب",
            "چوبی"
          ]
        },
        {
          "label": "پلاستیک",
          "match": [
            "پلاستیک"
          ]
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ",
      "options": [
        {
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "مشکی",
          "match": [
            "مشکی"
          ]
        },
        {
          "label": "نقره‌ای (آلومینیومی)",
          "match": [
            "نقره ای"
          ]
        },
        {
          "label": "رنگی (سایر)",
          "match": [
            "رنگی"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربرد",
      "options": [
        { "label": "اجاره/پیمانکار", "match": ["اجاره", "پیمانکار"] },
        { "label": "فروش (دست دوم)", "match": ["فروش"] }
      ]
    }
  ],
  "construction.equipment.ladder": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "نردبان تاشو (خانگی)",
          "match": [
            "تاشو",
            "خانگی"
          ]
        },
        {
          "label": "نردبان تلسکوپی",
          "match": [
            "تلسکوپی"
          ]
        },
        {
          "label": "داربست",
          "match": [
            "داربست"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "count",
      "label": "تعداد پله",
      "options": [
        {
          "label": "تا ۶ پله",
          "match": [
            "4 پله",
            "5 پله",
            "6 پله"
          ]
        },
        {
          "label": "۸ پله",
          "match": [
            "8 پله"
          ]
        },
        {
          "label": "۱۰ پله",
          "match": [
            "10 پله"
          ]
        },
        {
          "label": "۱۲ پله و بیشتر",
          "match": [
            "12 پله",
            "16 پله",
            "20 پله"
          ]
        }
      ]
    }
  ],
  "construction.equipment.dripper": [
    {
      "key": "ctype",
      "label": "نوع آبچکان",
      "hint": "جا خشک کردن ظروف، رومیزی/توکار/روی سینک",
      "options": [
        {
          "label": "رومیزی",
          "match": [
            "رومیزی"
          ]
        },
        {
          "label": "توکار (کابینتی)",
          "match": [
            "توکار",
            "کابینتی"
          ]
        },
        {
          "label": "روی سینک",
          "match": [
            "روی سینک"
          ]
        }
      ]
    },
    {
      "key": "brand",
      "label": "برند",
      "options": [
        {
          "label": "بدون برند",
          "match": [
            "فله",
            "بدون برند",
            "بدون مارک"
          ]
        },
        {
          "label": "آدلان",
          "match": [
            "آدلان",
            "adlan"
          ]
        },
        {
          "label": "یونیک",
          "match": [
            "یونیک",
            "unique"
          ]
        },
        {
          "label": "ملونی",
          "match": [
            "ملونی",
            "melloni"
          ]
        },
        {
          "label": "کاوه",
          "match": [
            "کاوه",
            "kaveh"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "construction.equipment.fireplace": [
    {
      "key": "ctype",
      "label": "نوع سوخت",
      "options": [
        {
          "label": "برقی (الکتریکی)",
          "match": [
            "برقی",
            "الکتریکی"
          ]
        },
        {
          "label": "گازی",
          "match": [
            "گازی"
          ]
        },
        {
          "label": "چوبی (هیزمی)",
          "match": [
            "چوبی",
            "هیزمی",
            "هیزم"
          ]
        }
      ]
    },
    {
      "key": "style",
      "label": "سبک",
      "options": [
        {
          "label": "کلاسیک",
          "match": [
            "کلاسیک"
          ]
        },
        {
          "label": "مدرن",
          "match": [
            "مدرن"
          ]
        }
      ]
    }
  ]
} as const;
