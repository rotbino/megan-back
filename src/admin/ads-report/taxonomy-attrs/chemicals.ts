/**
 * ─── اتریبیوت‌های شاخهٔ شیمیایی، پلیمر و انرژی (chemicals) — ۲۹-۱۱ ──────────────────────
 *
 * 96 گره / 222 اتریبیوت / 807 گزینه — طبق قانون کلی
 * (خواستهٔ مالک): خانواده اتریبیوت عمومیِ همهٔ فرزندان، برگ فقط تخصصی خودش؛
 * یونیورسال‌های ریشه (بسته‌بندی/برند/درجه/کشور مبدأ) به‌ارث رسیده و تکرار
 * نشده‌اند مگر نسخهٔ تخصصی همان کلید. گزینه‌ها/مترادف‌های match از نام‌های
 * واقعی آگهی‌های بازار (تحقیق وب ۲۹-۱۱) — بدون دادهٔ الکی.
 */

import type { TaxonomyAttr } from '../taxonomy-v2';
import { TAXONOMY_UNIVERSAL_ATTRS } from './universal';

export const CHEMICALS_ATTRS: Record<string, TaxonomyAttr[]> = {
  "chemicals": [
    ...TAXONOMY_UNIVERSAL_ATTRS,
    {
      "key": "usage",
      "label": "کاربرد",
      "options": [
        { "label": "صنایع غذایی (فود-گرید)", "match": ["فود", "غذایی"] },
        { "label": "صنعتی (تکنیکال)", "match": ["صنعتی", "تکنیکال"] },
        { "label": "آزمایشگاهی (AR)", "match": ["آزمایشگاهی", "ar"] }
      ]
    }
,    {
      "key": "packtype",
      "label": "بستهٔ عمده",
      "options": [
        { "label": "گالن / بیدون", "match": ["گالن", "بیدون"] },
        { "label": "بشکه (IBC)", "match": ["بشکه", "ibc"] },
        { "label": "گونی / کیسه", "match": ["گونی", "کیسه"] }
      ]
    },
    {
      "key": "grade",
      "label": "خلوص / درجه",
      "options": [
        { "label": "تکنیکال", "match": ["تکنیکال"] },
        { "label": "فود-گرید", "match": ["فود", "غذایی"] },
        { "label": "AR (آزمایشگاهی)", "match": ["آزمایشگاهی", "ar"] }
      ]
    }
  ],
  "chemicals.paint": [
    {
      "key": "form",
      "label": "شکل عرضه",
      "hint": "شکل فیزیکی محصول رنگ/رزین",
      "options": [
        {
          "label": "مایع",
          "match": [
            "مایع",
            "liquid"
          ]
        },
        {
          "label": "پودر",
          "match": [
            "پودر"
          ]
        },
        {
          "label": "خمیری",
          "match": [
            "خمیری",
            "خمیر"
          ]
        },
        {
          "label": "جامد",
          "match": [
            "جامد"
          ]
        },
        {
          "label": "ورق",
          "match": [
            "ورق",
            "شیت"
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
      "hint": "بسته‌بندی رایج بازار رنگ و رزین",
      "options": [
        {
          "label": "پوکه/دبه ۱۰ کیلویی",
          "match": [
            "پوکه",
            "دبه"
          ]
        },
        {
          "label": "کارتن ۲۰ کیلویی",
          "match": [
            "کارتن 20",
            "کارتن ۲۰",
            "20 کیلو"
          ]
        },
        {
          "label": "بشکه ۲۰۰-۲۲۰ لیتری",
          "match": [
            "بشکه",
            "220 لیتر",
            "220 لیتری"
          ]
        },
        {
          "label": "گالن",
          "match": [
            "گالن"
          ]
        },
        {
          "label": "فله (تانکر)",
          "match": [
            "فله",
            "تناژ",
            "تانکر"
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
          "label": "ساختمانی",
          "match": [
            "ساختمان",
            "ساختمانی"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "اتومبیلی",
          "match": [
            "اتومبیلی",
            "خودرو"
          ]
        },
        {
          "label": "چوب و مبلمان",
          "match": [
            "چوب",
            "مبلمان",
            "MDF"
          ]
        },
        {
          "label": "ضد خوردگی",
          "match": [
            "ضد خوردگی",
            "ضد زنگ"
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
      "hint": "رنگ پایه محصول",
      "options": [
        {
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "شفاف",
          "match": [
            "شفاف",
            "بی رنگ"
          ]
        },
        {
          "label": "پایه رنگی",
          "match": [
            "رنگی",
            "پایه"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.industrial": [
    {
      "key": "ctype",
      "label": "نوع رنگ صنعتی",
      "options": [
        {
          "label": "آلکیدی",
          "match": [
            "آلکید"
          ]
        },
        {
          "label": "کلروکائوچوک",
          "match": [
            "کلروکائوچوک",
            "کلرو"
          ]
        },
        {
          "label": "چکشی",
          "match": [
            "چکشی"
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
          "label": "سازه و اسکلت فولادی",
          "match": [
            "سازه",
            "فولاد",
            "اسکلت"
          ]
        },
        {
          "label": "تانک و مخزن",
          "match": [
            "تانک",
            "مخزن"
          ]
        },
        {
          "label": "ماشین‌آلات و تجهیزات",
          "match": [
            "ماشین"
          ]
        },
        {
          "label": "کانتینر و ناوگان",
          "match": [
            "کانتینر"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "جلا",
      "options": [
        {
          "label": "براق",
          "match": [
            "براق"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        },
        {
          "label": "نیم‌براق",
          "match": [
            "نیم براق"
          ]
        }
      ]
    }
  ],
  "chemicals.paint.oil": [
    {
      "key": "ctype",
      "label": "نوع رنگ روغن",
      "options": [
        {
          "label": "سنتتیک",
          "match": [
            "سنتتیک"
          ]
        },
        {
          "label": "آلکیدی",
          "match": [
            "آلکید",
            "روغنی"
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
          "label": "داخلی",
          "match": [
            "داخلی"
          ]
        },
        {
          "label": "خارجی و نما",
          "match": [
            "خارجی",
            "نما"
          ]
        },
        {
          "label": "درب و پنجره",
          "match": [
            "درب",
            "پنجره"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "جلا",
      "options": [
        {
          "label": "براق",
          "match": [
            "براق"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        },
        {
          "label": "نیم‌براق",
          "match": [
            "نیم براق"
          ]
        }
      ]
    }
  ],
  "chemicals.paint.acrylic": [
    {
      "key": "ctype",
      "label": "نوع اکریلیک",
      "options": [
        {
          "label": "اکریلیک نما",
          "match": [
            "نما"
          ]
        },
        {
          "label": "اکریلیک داخلی",
          "match": [
            "داخلی"
          ]
        },
        {
          "label": "اکریلیک اتومبیلی",
          "match": [
            "اتومبیلی",
            "خودرو"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "جلا",
      "options": [
        {
          "label": "براق",
          "match": [
            "براق"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        },
        {
          "label": "نیم‌براق",
          "match": [
            "نیم براق"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "نما و خارجی",
          "match": [
            "نما",
            "خارجی"
          ]
        },
        {
          "label": "سقف و دیوار داخلی",
          "match": [
            "داخلی",
            "سقف"
          ]
        },
        {
          "label": "بدنه خودرو",
          "match": [
            "خودرو",
            "اتومبیلی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.plastic": [
    {
      "key": "ctype",
      "label": "نوع رنگ پلاستیک",
      "options": [
        {
          "label": "قابل شستشو",
          "match": [
            "قابل شستشو",
            "شستشو"
          ]
        },
        {
          "label": "معمولی",
          "match": [
            "معمولی"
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
          "label": "داخلی (سقف و دیوار)",
          "match": [
            "داخلی",
            "سقف"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "جلا",
      "options": [
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        },
        {
          "label": "نیم‌براق",
          "match": [
            "نیم براق"
          ]
        }
      ]
    }
  ],
  "chemicals.paint.epoxy": [
    {
      "key": "ctype",
      "label": "نوع اپوکسی",
      "options": [
        {
          "label": "دوجزئی",
          "match": [
            "دو جزئی",
            "دوجزئی"
          ]
        },
        {
          "label": "بدون حلال",
          "match": [
            "بدون حلال"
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
          "label": "کف صنعتی",
          "match": [
            "کف"
          ]
        },
        {
          "label": "مخزن و تانک",
          "match": [
            "مخزن",
            "تانک"
          ]
        },
        {
          "label": "ضد خوردگی سازه",
          "match": [
            "ضد خوردگی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "جلا",
      "options": [
        {
          "label": "براق",
          "match": [
            "براق"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        }
      ]
    }
  ],
  "chemicals.paint.polyurethane": [
    {
      "key": "ctype",
      "label": "نوع پلی‌اورتان",
      "options": [
        {
          "label": "الاستومری (سقفی)",
          "match": [
            "الاستومری",
            "الاستومریک"
          ]
        },
        {
          "label": "معمولی",
          "match": [
            "معمولی"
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
          "label": "سقف و نما",
          "match": [
            "سقف",
            "نما"
          ]
        },
        {
          "label": "چوب و مبلمان",
          "match": [
            "چوب",
            "مبلمان"
          ]
        },
        {
          "label": "کف صنعتی",
          "match": [
            "کف"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.polyester": [
    {
      "key": "ctype",
      "label": "نوع پلی‌استر",
      "options": [
        {
          "label": "نیم‌پلی‌استر",
          "match": [
            "نیم پلی استر",
            "نیم پلی"
          ]
        },
        {
          "label": "پلی‌استر",
          "match": [
            "پلی استر"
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
          "label": "چوب و MDF",
          "match": [
            "چوب",
            "MDF",
            "مبلمان"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "جلا",
      "options": [
        {
          "label": "براق",
          "match": [
            "براق"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        }
      ]
    }
  ],
  "chemicals.paint.refractory": [
    {
      "key": "ctype",
      "label": "نوع رنگ نسوز",
      "options": [
        {
          "label": "کوره‌ای",
          "match": [
            "کوره ای",
            "کوره"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "temp",
      "label": "دمای مقاومت",
      "options": [
        {
          "label": "۴۰۰ درجه",
          "match": [
            "400 درجه",
            "400"
          ]
        },
        {
          "label": "۶۰۰ درجه",
          "match": [
            "600 درجه",
            "600"
          ]
        },
        {
          "label": "۸۰۰ درجه",
          "match": [
            "800 درجه",
            "800"
          ]
        },
        {
          "label": "۱۰۰۰ درجه و بالاتر",
          "match": [
            "1000",
            "1250",
            "۱۲۵۰"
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
          "label": "دودکش و کوره",
          "match": [
            "دودکش",
            "کوره"
          ]
        },
        {
          "label": "منقل و باربیکیو",
          "match": [
            "منقل",
            "باربیکیو"
          ]
        },
        {
          "label": "اگزوز و موتور",
          "match": [
            "اگزوز"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.wood": [
    {
      "key": "ctype",
      "label": "نوع پوشش چوب",
      "options": [
        {
          "label": "سیلر",
          "match": [
            "سیلر"
          ]
        },
        {
          "label": "پلی‌یورتان",
          "match": [
            "پلی یورتان",
            "پلی اورتان"
          ]
        },
        {
          "label": "نیم‌پلی‌استر",
          "match": [
            "نیم پلی استر"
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
          "label": "مبلمان و MDF",
          "match": [
            "مبلمان",
            "MDF"
          ]
        },
        {
          "label": "درب و پنجره",
          "match": [
            "درب",
            "پنجره"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "جلا",
      "options": [
        {
          "label": "براق",
          "match": [
            "براق"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        },
        {
          "label": "نیم‌براق",
          "match": [
            "نیم براق"
          ]
        }
      ]
    }
  ],
  "chemicals.paint.powder": [
    {
      "key": "ctype",
      "label": "رزین پایه پودر",
      "hint": "پلی‌استر برای هوای آزاد، اپوکسی برای داخل",
      "options": [
        {
          "label": "پلی‌استر",
          "match": [
            "پلی استر"
          ]
        },
        {
          "label": "اپوکسی",
          "match": [
            "اپوکسی"
          ]
        },
        {
          "label": "هیبرید (اپوکسی-پلی‌استر)",
          "match": [
            "هیبرید"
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
          "label": "داخلی",
          "match": [
            "داخلی"
          ]
        },
        {
          "label": "خارجی (نور و هوادوست)",
          "match": [
            "خارجی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "طرح سطح",
      "options": [
        {
          "label": "براق",
          "match": [
            "براق"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        },
        {
          "label": "متالیک",
          "match": [
            "متالیک"
          ]
        },
        {
          "label": "چکشی (هامر)",
          "match": [
            "چکشی",
            "هامر"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.spray": [
    {
      "key": "ctype",
      "label": "نوع اسپری",
      "options": [
        {
          "label": "اکریلیک",
          "match": [
            "اکریلیک"
          ]
        },
        {
          "label": "آلکیدی (روغنی)",
          "match": [
            "آلکید",
            "روغنی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "finish",
      "label": "جلا",
      "options": [
        {
          "label": "براق",
          "match": [
            "براق"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        },
        {
          "label": "متالیک",
          "match": [
            "متالیک"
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
      "label": "حجم قوطی",
      "options": [
        {
          "label": "۴۰۰ میلی‌لیتر",
          "match": [
            "400",
            "400ml"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.putty": [
    {
      "key": "ctype",
      "label": "نوع بتونه",
      "options": [
        {
          "label": "روغنی",
          "match": [
            "روغنی"
          ]
        },
        {
          "label": "پلی‌استر",
          "match": [
            "پلی استر"
          ]
        },
        {
          "label": "اپوکسی",
          "match": [
            "اپوکسی"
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
          "label": "بدنه خودرو",
          "match": [
            "بدنه",
            "اتومبیلی",
            "خودرو"
          ]
        },
        {
          "label": "ساختمان (گچ و سمباده)",
          "match": [
            "ساختمان"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.resin": [
    {
      "key": "ctype",
      "label": "نوع رزین",
      "options": [
        {
          "label": "آلکیدی",
          "match": [
            "آلکید"
          ]
        },
        {
          "label": "مالئیک",
          "match": [
            "مالئیک"
          ]
        },
        {
          "label": "وینیل",
          "match": [
            "وینیل"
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
          "label": "رنگ و پوشش",
          "match": [
            "رنگ",
            "پوشش"
          ]
        },
        {
          "label": "چوب و براق‌کننده",
          "match": [
            "چوب",
            "براق"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.epoxy-resin": [
    {
      "key": "ctype",
      "label": "نوع رزین اپوکسی",
      "options": [
        {
          "label": "شفاف (آرت و تزئین)",
          "match": [
            "شفاف",
            "آرت"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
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
      "label": "گرید رزین",
      "options": [
        {
          "label": "E-44",
          "match": [
            "E44",
            "E-44",
            "ای 44"
          ]
        },
        {
          "label": "E-51",
          "match": [
            "E51",
            "E-51"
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
          "label": "کف و پوشش صنعتی",
          "match": [
            "کف",
            "پوشش"
          ]
        },
        {
          "label": "چسب و ترمیم",
          "match": [
            "چسب"
          ]
        },
        {
          "label": "رزین آرت و زیورآلات",
          "match": [
            "آرت",
            "زیور"
          ]
        },
        {
          "label": "الکترونیک و پت",
          "match": [
            "الکترونیک",
            "پت"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.pu-resin": [
    {
      "key": "ctype",
      "label": "نوع ماده پلی‌اورتان",
      "options": [
        {
          "label": "MDI",
          "match": [
            "MDI"
          ]
        },
        {
          "label": "TDI",
          "match": [
            "TDI"
          ]
        },
        {
          "label": "پلی‌ال (پلی‌ول)",
          "match": [
            "پلی ال",
            "پلیول"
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
          "label": "پوشش و رنگ",
          "match": [
            "پوشش",
            "رنگ"
          ]
        },
        {
          "label": "فوم و اسفنج",
          "match": [
            "فوم",
            "اسفنج"
          ]
        },
        {
          "label": "چسب",
          "match": [
            "چسب"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.thinner": [
    {
      "key": "ctype",
      "label": "نوع تینر",
      "options": [
        {
          "label": "فوری",
          "match": [
            "فوری"
          ]
        },
        {
          "label": "معمولی",
          "match": [
            "معمولی"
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
          "label": "رقیق‌سازی رنگ",
          "match": [
            "رقیق",
            "رنگ"
          ]
        },
        {
          "label": "شوینده ابزار",
          "match": [
            "شوینده"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.solvent": [
    {
      "key": "ctype",
      "label": "نوع حلال",
      "options": [
        {
          "label": "وایت اسپیریت",
          "match": [
            "وایت اسپیریت",
            "وایت اسپریت"
          ]
        },
        {
          "label": "الکلی",
          "match": [
            "الکلی"
          ]
        },
        {
          "label": "آروماتیک (تولوئن/زیلین)",
          "match": [
            "تولوئن",
            "زیلین",
            "آروماتیک"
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
          "label": "رقیق‌کننده رنگ و رزین",
          "match": [
            "رقیق",
            "رنگ"
          ]
        },
        {
          "label": "شوینده",
          "match": [
            "شوینده"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.resin-solvent": [
    {
      "key": "ctype",
      "label": "نوع حلال رزین",
      "options": [
        {
          "label": "اکسیژنه",
          "match": [
            "اکسیژنه"
          ]
        },
        {
          "label": "آروماتیک",
          "match": [
            "آروماتیک",
            "تولوئن"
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
          "label": "رقیق‌سازی رزین",
          "match": [
            "رزین",
            "رقیق"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.mold": [
    {
      "key": "ctype",
      "label": "جنس قالب",
      "options": [
        {
          "label": "سیلیکونی",
          "match": [
            "سیلیکون",
            "سیلیکن"
          ]
        },
        {
          "label": "لاتکسی",
          "match": [
            "لاتکس"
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
          "label": "قالب‌گیری رزین و گچ",
          "match": [
            "قالب"
          ]
        },
        {
          "label": "صنایع دستی و دکور",
          "match": [
            "صنایع دستی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.fiberglass": [
    {
      "key": "form",
      "label": "شکل الیاف",
      "options": [
        {
          "label": "مات (مش)",
          "match": [
            "مات"
          ]
        },
        {
          "label": "پارچه/رول",
          "match": [
            "پارچه",
            "رول"
          ]
        },
        {
          "label": "روینگ (کلاف)",
          "match": [
            "روینگ"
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
          "label": "تقویت رزین پلی‌استر",
          "match": [
            "تقویت",
            "پلی استر"
          ]
        },
        {
          "label": "ساخت تانک و قایق",
          "match": [
            "تانک",
            "قایق"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.fiberglass-sheet": [
    {
      "key": "ctype",
      "label": "نوع ورق",
      "options": [
        {
          "label": "موج‌دار (کرکره‌ای)",
          "match": [
            "موج دار",
            "موجدار"
          ]
        },
        {
          "label": "تخت (فلت)",
          "match": [
            "فلت",
            "تخت"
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
          "label": "۱ میلی‌متر",
          "match": [
            "1 میل"
          ]
        },
        {
          "label": "۱.۵ میلی‌متر",
          "match": [
            "1/5 میل",
            "1.5"
          ]
        },
        {
          "label": "۲ میلی‌متر",
          "match": [
            "2 میل"
          ]
        },
        {
          "label": "۳ میلی‌متر",
          "match": [
            "3 میل"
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
          "label": "سرپوش سوله و سرداب",
          "match": [
            "سوله",
            "سرپوش",
            "سرداب"
          ]
        },
        {
          "label": "استخر و دکور",
          "match": [
            "استخر",
            "دکور"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.foam-spray": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "درز و آب‌بندی",
          "match": [
            "درز",
            "آب بندی"
          ]
        },
        {
          "label": "عایق حرارت و صدا",
          "match": [
            "عایق"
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
      "label": "حجم قوطی",
      "options": [
        {
          "label": "۵۰۰ میلی‌لیتر",
          "match": [
            "500",
            "500ml"
          ]
        },
        {
          "label": "۷۵۰ میلی‌لیتر",
          "match": [
            "750",
            "750ml"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.silicone-spray": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "جداکننده قالب",
          "match": [
            "قالب"
          ]
        },
        {
          "label": "روانکار و براق‌کننده",
          "match": [
            "روانکار",
            "براق"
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
      "label": "حجم قوطی",
      "options": [
        {
          "label": "۴۰۰ میلی‌لیتر",
          "match": [
            "400",
            "400ml"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.paint.hardener": [
    {
      "key": "ctype",
      "label": "نوع هاردنر",
      "options": [
        {
          "label": "پلی‌آمیدی",
          "match": [
            "پلی آمید"
          ]
        },
        {
          "label": "پلی‌آمینی",
          "match": [
            "پلی آمین"
          ]
        },
        {
          "label": "فنل‌آمین",
          "match": [
            "فنل آمین"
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
          "label": "اپوکسی",
          "match": [
            "اپوکسی"
          ]
        },
        {
          "label": "پلی‌استر",
          "match": [
            "پلی استر"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial": [
    {
      "key": "purity",
      "label": "خلوص",
      "hint": "درصد خلوص یا گرید ماده",
      "options": [
        {
          "label": "تکنیکال (صنعتی خام)",
          "match": [
            "تکنیکال",
            "technical",
            "خام"
          ]
        },
        {
          "label": "۹۸ درصد",
          "match": [
            "98",
            "۹۸"
          ]
        },
        {
          "label": "۹۹ درصد",
          "match": [
            "99",
            "۹۹"
          ]
        },
        {
          "label": "۹۹.۵ درصد",
          "match": [
            "99.5",
            "۹۹.5"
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
          "label": "پودر",
          "match": [
            "پودر"
          ]
        },
        {
          "label": "پرک (فلیک)",
          "match": [
            "پرک",
            "فلیک"
          ]
        },
        {
          "label": "گرانول/دانه",
          "match": [
            "گرانول",
            "دانه"
          ]
        },
        {
          "label": "مایع",
          "match": [
            "مایع"
          ]
        },
        {
          "label": "گاز (تحت فشار)",
          "match": [
            "گاز"
          ]
        },
        {
          "label": "کلوخه",
          "match": [
            "کلوخه"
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
          "label": "کیسه ۲۵ کیلویی",
          "match": [
            "کیسه",
            "25 کیلو",
            "۲۵ کیلو"
          ]
        },
        {
          "label": "بشکه ۲۲۰ لیتری",
          "match": [
            "بشکه",
            "220 لیتر"
          ]
        },
        {
          "label": "کپسول/سیلندر گاز",
          "match": [
            "کپسول",
            "سیلندر",
            "بمب"
          ]
        },
        {
          "label": "فله (تانکر)",
          "match": [
            "فله",
            "تناژ",
            "تانکر"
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
          "label": "تصفیه آب و فاضلاب",
          "match": [
            "تصفیه",
            "فاضلاب"
          ]
        },
        {
          "label": "صنایع غذایی",
          "match": [
            "غذایی"
          ]
        },
        {
          "label": "دارویی و آرایشی",
          "match": [
            "دارو",
            "آرایشی"
          ]
        },
        {
          "label": "نساجی و چرم",
          "match": [
            "نساجی",
            "چرم"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.sulfur": [
    {
      "key": "ctype",
      "label": "شکل گوگرد",
      "options": [
        {
          "label": "کلوخه",
          "match": [
            "کلوخه"
          ]
        },
        {
          "label": "گرانول",
          "match": [
            "گرانول"
          ]
        },
        {
          "label": "پودر",
          "match": [
            "پودر"
          ]
        },
        {
          "label": "میکرونیزه",
          "match": [
            "میکرونیزه"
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
          "label": "لاستیک (وولکانیزه)",
          "match": [
            "لاستیک",
            "وولکانیزه"
          ]
        },
        {
          "label": "کشاورزی (سمپاشی)",
          "match": [
            "کشاورزی",
            "سمپاشی"
          ]
        },
        {
          "label": "اسیدسازی",
          "match": [
            "اسید"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.urea": [
    {
      "key": "ctype",
      "label": "نوع اوره",
      "options": [
        {
          "label": "پرک صنعتی",
          "match": [
            "پرک صنعتی",
            "صنعتی"
          ]
        },
        {
          "label": "پرک کشاورزی (۴۶ درصد نیتروژن)",
          "match": [
            "کشاورزی",
            "46 درصد",
            "اوره 46"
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
          "label": "صنعتی (رزین و…) ",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "کشاورزی (کود)",
          "match": [
            "کشاورزی",
            "کود"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.caustic": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "تصفیه آب و فاضلاب",
          "match": [
            "تصفیه"
          ]
        },
        {
          "label": "صابون و شوینده",
          "match": [
            "صابون",
            "شوینده"
          ]
        },
        {
          "label": "نساجی و چرم",
          "match": [
            "نساجی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "purity",
      "label": "خلوص",
      "options": [
        {
          "label": "۹۸ درصد",
          "match": [
            "98",
            "۹۸"
          ]
        },
        {
          "label": "۹۹ درصد",
          "match": [
            "99",
            "۹۹"
          ]
        },
        {
          "label": "تکنیکال",
          "match": [
            "تکنیکال"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.soda": [
    {
      "key": "ctype",
      "label": "نوع سودا اش",
      "options": [
        {
          "label": "سبک",
          "match": [
            "سبک"
          ]
        },
        {
          "label": "سنگین (دنس)",
          "match": [
            "سنگین",
            "دنس"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "شیشه‌سازی",
          "match": [
            "شیشه"
          ]
        },
        {
          "label": "شوینده و صابون",
          "match": [
            "شوینده",
            "صابون"
          ]
        },
        {
          "label": "فولاد و متالورژی",
          "match": [
            "فولاد"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.carbonate": [
    {
      "key": "ctype",
      "label": "نوع کربنات سدیم",
      "options": [
        {
          "label": "سبک",
          "match": [
            "سبک"
          ]
        },
        {
          "label": "سنگین",
          "match": [
            "سنگین"
          ]
        },
        {
          "label": "هیدراته",
          "match": [
            "هیدراته"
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
          "label": "شیشه‌سازی",
          "match": [
            "شیشه"
          ]
        },
        {
          "label": "شوینده",
          "match": [
            "شوینده"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.bicarbonate": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "خوراکی (جوش شیرین صنعتی)",
          "match": [
            "خوراکی",
            "جوش شیرین"
          ]
        },
        {
          "label": "دارویی",
          "match": [
            "دارویی"
          ]
        },
        {
          "label": "تصفیه آب",
          "match": [
            "تصفیه"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.citric": [
    {
      "key": "ctype",
      "label": "نوع اسید سیتریک",
      "options": [
        {
          "label": "مونوهیدرات",
          "match": [
            "مونوهیدرات"
          ]
        },
        {
          "label": "آن‌هیدروس (بی‌آب)",
          "match": [
            "آن هیدروس",
            "بی آب"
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
          "label": "خوراکی",
          "match": [
            "خوراکی"
          ]
        },
        {
          "label": "شوینده و اسیدشویی",
          "match": [
            "شوینده",
            "اسید"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.sulfuric": [
    {
      "key": "purity",
      "label": "غلظت",
      "options": [
        {
          "label": "۹۸ درصد",
          "match": [
            "98",
            "۹۸"
          ]
        },
        {
          "label": "رقیق (باتری)",
          "match": [
            "رقیق",
            "باتری"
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
          "label": "باتری‌سازی",
          "match": [
            "باتری"
          ]
        },
        {
          "label": "اسیدشویی و فلز",
          "match": [
            "اسید",
            "فلز"
          ]
        },
        {
          "label": "کود و فسفات",
          "match": [
            "کود"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.phosphoric": [
    {
      "key": "purity",
      "label": "غلظت/گرید",
      "options": [
        {
          "label": "۸۵ درصد",
          "match": [
            "85",
            "۸۵"
          ]
        },
        {
          "label": "تکنیکال (صنعتی)",
          "match": [
            "تکنیکال"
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
          "label": "خوراکی و نوشیدنی",
          "match": [
            "خوراکی",
            "نوشیدنی"
          ]
        },
        {
          "label": "زنگ‌زدایی فلز",
          "match": [
            "زنگ"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.peroxide": [
    {
      "key": "purity",
      "label": "غلظت",
      "options": [
        {
          "label": "۳۵ درصد",
          "match": [
            "35",
            "۳۵"
          ]
        },
        {
          "label": "۵۰ درصد",
          "match": [
            "50",
            "۵۰"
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
          "label": "نساجی و سفیدکنندگی",
          "match": [
            "نساجی",
            "سفید"
          ]
        },
        {
          "label": "کاغذ",
          "match": [
            "کاغذ"
          ]
        },
        {
          "label": "ضدعفونی",
          "match": [
            "ضد عفونی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.alcohol": [
    {
      "key": "purity",
      "label": "خلوص",
      "options": [
        {
          "label": "۹۶ درصد",
          "match": [
            "96",
            "۹۶"
          ]
        },
        {
          "label": "بی‌آب (۹۹.۹)",
          "match": [
            "بی آب",
            "بیاب",
            "99.9"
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
          "label": "ضدعفونی",
          "match": [
            "ضد عفونی"
          ]
        },
        {
          "label": "حلال رنگ و رزین",
          "match": [
            "حلال",
            "رنگ"
          ]
        },
        {
          "label": "دارویی",
          "match": [
            "دارو"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.ethanol": [
    {
      "key": "purity",
      "label": "خلوص",
      "options": [
        {
          "label": "۹۶ درصد",
          "match": [
            "96",
            "۹۶"
          ]
        },
        {
          "label": "بی‌آب (۹۹.۹)",
          "match": [
            "بی آب",
            "بیاب",
            "99.9"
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
          "label": "صنعتی (حلال)",
          "match": [
            "حلال",
            "صنعتی"
          ]
        },
        {
          "label": "دارویی",
          "match": [
            "دارو"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.acetone": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "حلال رنگ و رزین",
          "match": [
            "حلال",
            "رنگ"
          ]
        },
        {
          "label": "آرایشی و ناخن",
          "match": [
            "ناخن",
            "آرایشی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.propylene": [
    {
      "key": "ctype",
      "label": "گرید",
      "options": [
        {
          "label": "تکنیکال (صنعتی)",
          "match": [
            "تکنیکال",
            "صنعتی"
          ]
        },
        {
          "label": "USP (دارویی/خوراکی)",
          "match": [
            "USP",
            "دارویی"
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
          "label": "آرایشی و بهداشتی",
          "match": [
            "آرایشی"
          ]
        },
        {
          "label": "خوراکی",
          "match": [
            "خوراکی"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.titanium": [
    {
      "key": "ctype",
      "label": "نوع تیتانیوم دی‌اکسید",
      "options": [
        {
          "label": "روتایل",
          "match": [
            "روتایل",
            "rutile"
          ]
        },
        {
          "label": "آناتاز",
          "match": [
            "آناتاز",
            "اناتاز"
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
          "label": "کرونوس",
          "match": [
            "کرونوس",
            "Kronos"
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
          "label": "رنگ و پوشش",
          "match": [
            "رنگ"
          ]
        },
        {
          "label": "پلاستیک",
          "match": [
            "پلاستیک"
          ]
        },
        {
          "label": "کاغذ",
          "match": [
            "کاغذ"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.polyelectrolyte": [
    {
      "key": "ctype",
      "label": "نوع پلی‌الکترولیت",
      "options": [
        {
          "label": "آنیونی",
          "match": [
            "آنیونی"
          ]
        },
        {
          "label": "کاتیونی",
          "match": [
            "کاتیونی"
          ]
        },
        {
          "label": "غیریونی",
          "match": [
            "غیر یونی"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "تصفیه آب و فاضلاب",
          "match": [
            "تصفیه",
            "فاضلاب"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.permanganate": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "تصفیه آب",
          "match": [
            "تصفیه"
          ]
        },
        {
          "label": "دارویی",
          "match": [
            "دارو"
          ]
        },
        {
          "label": "ضدعفونی",
          "match": [
            "ضد عفونی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.ketrak": [
    {
      "key": "ctype",
      "label": "نوع کتراک",
      "options": [
        {
          "label": "فوری (نیم‌ساعته)",
          "match": [
            "فوری",
            "نیم ساعته"
          ]
        },
        {
          "label": "سایلنت پاور",
          "match": [
            "سایلنت"
          ]
        },
        {
          "label": "بلک پاور",
          "match": [
            "بلک پاور"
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
          "label": "تخریب سنگ",
          "match": [
            "تخریب سنگ",
            "شکستن سنگ",
            "سنگ"
          ]
        },
        {
          "label": "تخریب بتن و ساروج",
          "match": [
            "بتن",
            "ساروج"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.oxygen": [
    {
      "key": "ctype",
      "label": "نوع اکسیژن",
      "options": [
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "پزشکی",
          "match": [
            "پزشکی"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "اندازه کپسول",
      "options": [
        {
          "label": "۱۰ لیتری",
          "match": [
            "10 لیتر",
            "10 لیتری"
          ]
        },
        {
          "label": "۴۰ لیتری",
          "match": [
            "40 لیتر",
            "40 لیتری"
          ]
        },
        {
          "label": "۵۰ لیتری",
          "match": [
            "50 لیتر",
            "50 لیتری"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.nitrogen": [
    {
      "key": "ctype",
      "label": "حالت نیتروژن",
      "options": [
        {
          "label": "گازی (سیلندر)",
          "match": [
            "گاز"
          ]
        },
        {
          "label": "مایع (کرایوژنیک)",
          "match": [
            "مایع",
            "کرایوژنیک"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "صنایع غذایی و بسته‌بندی",
          "match": [
            "غذایی",
            "بسته بندی"
          ]
        },
        {
          "label": "آزمایشگاهی",
          "match": [
            "آزمایش"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.acetylene": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "جوشکاری و برش",
          "match": [
            "جوش",
            "برش"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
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
      "label": "اندازه بمب",
      "options": [
        {
          "label": "۴۰ لیتری",
          "match": [
            "40 لیتر",
            "40 لیتری",
            "بمب 40"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.chlorine": [
    {
      "key": "ctype",
      "label": "حالت کلر",
      "options": [
        {
          "label": "گازی",
          "match": [
            "گازی",
            "گاز"
          ]
        },
        {
          "label": "مایع",
          "match": [
            "مایع"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "تصفیه آب",
          "match": [
            "تصفیه"
          ]
        },
        {
          "label": "سفیدکنندگی",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "پتروشیمی",
          "match": [
            "پتروشیمی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.h2s": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "آزمایشگاهی",
          "match": [
            "آزمایش"
          ]
        },
        {
          "label": "پالایشگاه و پتروشیمی",
          "match": [
            "پالایش",
            "پتروشیمی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.industrial.agar": [
    {
      "key": "ctype",
      "label": "گرید آگار",
      "options": [
        {
          "label": "باکتریولوژیک (آزمایشگاهی)",
          "match": [
            "باکتریولوژیک",
            "آزمایشگاهی"
          ]
        },
        {
          "label": "خوراکی",
          "match": [
            "خوراکی"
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
          "label": "آزمایشگاه و میکروبیولوژی",
          "match": [
            "آزمایش",
            "میکروب"
          ]
        },
        {
          "label": "خوراکی",
          "match": [
            "خوراکی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.minerals": [
    {
      "key": "form",
      "label": "شکل عرضه",
      "options": [
        {
          "label": "پودر میکرونیزه",
          "match": [
            "میکرونیزه"
          ]
        },
        {
          "label": "پودر",
          "match": [
            "پودر"
          ]
        },
        {
          "label": "کلوخه",
          "match": [
            "کلوخه"
          ]
        },
        {
          "label": "دانه‌ای",
          "match": [
            "دانه"
          ]
        },
        {
          "label": "قطعه/بلوک",
          "match": [
            "قطعه",
            "بلوک"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "mesh",
      "label": "دانه‌بندی (مش)",
      "hint": "اندازه ذره پودر",
      "options": [
        {
          "label": "مش ۱۰۰",
          "match": [
            "مش 100",
            "100 mesh"
          ]
        },
        {
          "label": "مش ۲۰۰",
          "match": [
            "مش 200",
            "200 mesh"
          ]
        },
        {
          "label": "مش ۳۲۵",
          "match": [
            "325",
            "مش 325"
          ]
        },
        {
          "label": "میکرونیزه (۴۰۰ و ریزتر)",
          "match": [
            "400",
            "میکرونیزه"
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
          "label": "کیسه ۲۵ کیلویی",
          "match": [
            "کیسه",
            "25 کیلو"
          ]
        },
        {
          "label": "کیسه ۵۰ کیلویی",
          "match": [
            "50 کیلو"
          ]
        },
        {
          "label": "جامبوبگ (۱ تُن)",
          "match": [
            "جامبو",
            "جانبو"
          ]
        },
        {
          "label": "فله (تانکر/سیلو)",
          "match": [
            "فله",
            "تناژ"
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
          "label": "شیشه و سرامیک",
          "match": [
            "شیشه",
            "سرامیک"
          ]
        },
        {
          "label": "ریخته‌گری و فولاد",
          "match": [
            "ریخته",
            "فولاد"
          ]
        },
        {
          "label": "رنگ و پلاستیک (پرکننده)",
          "match": [
            "رنگ",
            "پرکننده"
          ]
        },
        {
          "label": "ساختمان",
          "match": [
            "ساختمان"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.minerals.silica": [
    {
      "key": "ctype",
      "label": "نوع سیلیس",
      "options": [
        {
          "label": "ماسه",
          "match": [
            "ماسه"
          ]
        },
        {
          "label": "پودر (میکرونیزه)",
          "match": [
            "پودر",
            "میکرونیزه"
          ]
        },
        {
          "label": "کلوخه",
          "match": [
            "کلوخه"
          ]
        },
        {
          "label": "شسته",
          "match": [
            "شسته"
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
          "label": "شیشه‌سازی و فرمینگ",
          "match": [
            "شیشه",
            "فرمینگ"
          ]
        },
        {
          "label": "ریخته‌گری",
          "match": [
            "ریخته"
          ]
        },
        {
          "label": "سنگ مصنوعی و کوارتز",
          "match": [
            "سنگ مصنوعی",
            "کوارتز"
          ]
        },
        {
          "label": "فیلتراسیون آب",
          "match": [
            "فیلتر"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.minerals.limestone": [
    {
      "key": "ctype",
      "label": "نوع سنگ آهک",
      "options": [
        {
          "label": "توفا",
          "match": [
            "توفا"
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
          "label": "سیمان",
          "match": [
            "سیمان"
          ]
        },
        {
          "label": "شیشه‌سازی",
          "match": [
            "شیشه"
          ]
        },
        {
          "label": "فولاد (فلکس)",
          "match": [
            "فولاد",
            "فلکس"
          ]
        },
        {
          "label": "آهک‌سازی",
          "match": [
            "آهک"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.minerals.barite": [
    {
      "key": "ctype",
      "label": "نوع باریت",
      "options": [
        {
          "label": "خام",
          "match": [
            "خام"
          ]
        },
        {
          "label": "میکرونیزه",
          "match": [
            "میکرونیزه"
          ]
        },
        {
          "label": "سوپرفاین",
          "match": [
            "سوپرفاین",
            "سوپر فاین"
          ]
        }
      ]
    },
    {
      "key": "standard",
      "label": "گرید حفاری",
      "options": [
        {
          "label": "API (چگالی ۴.۲)",
          "match": [
            "4.2",
            "API"
          ]
        },
        {
          "label": "غیر API",
          "match": []
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "حفاری نفت (گل حفاری)",
          "match": [
            "حفاری",
            "گل حفاری"
          ]
        },
        {
          "label": "رنگ و پرکننده",
          "match": [
            "رنگ",
            "پرکننده"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.minerals.quartz": [
    {
      "key": "ctype",
      "label": "نوع کوارتز",
      "options": [
        {
          "label": "پودر",
          "match": [
            "پودر"
          ]
        },
        {
          "label": "دانه‌ای",
          "match": [
            "دانه"
          ]
        },
        {
          "label": "قطعه/بلور",
          "match": [
            "قطعه",
            "بلور"
          ]
        },
        {
          "label": "عقیق (نیمه‌قیمت)",
          "match": [
            "عقیق"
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
          "label": "شیشه و سرامیک",
          "match": [
            "شیشه",
            "سرامیک"
          ]
        },
        {
          "label": "سنگ مصنوعی کوارتزی",
          "match": [
            "سنگ مصنوعی",
            "کانتر"
          ]
        },
        {
          "label": "نیمه‌قیمت و دکور",
          "match": [
            "عقیق",
            "دکور"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.minerals.graphite": [
    {
      "key": "ctype",
      "label": "شکل گرافیت",
      "options": [
        {
          "label": "پودری",
          "match": [
            "پودری",
            "پودر"
          ]
        },
        {
          "label": "دانه‌ای (پلیت)",
          "match": [
            "دانه",
            "پلیت",
            "فلیکه"
          ]
        },
        {
          "label": "کلوخه",
          "match": [
            "کلوخه"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "ریخته‌گری",
          "match": [
            "ریخته"
          ]
        },
        {
          "label": "فولاد و آهن",
          "match": [
            "فولاد",
            "آهن"
          ]
        },
        {
          "label": "باتری",
          "match": [
            "باتری",
            "باطری"
          ]
        },
        {
          "label": "آجر و نسوز",
          "match": [
            "نسوز",
            "آجر"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.minerals.carbide": [
    {
      "key": "ctype",
      "label": "نوع کاربید",
      "options": [
        {
          "label": "کاربید کلسیم",
          "match": [
            "کاربید کلسیم",
            "کلوخه"
          ]
        },
        {
          "label": "کاربید سیلیکون",
          "match": [
            "کاربید سیلیکون"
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
      "label": "اندازه ذرات",
      "options": [
        {
          "label": "۲۵ تا ۵۰ میلی‌متر",
          "match": [
            "25 تا 50",
            "25-50"
          ]
        },
        {
          "label": "۵۰ تا ۸۰ میلی‌متر",
          "match": [
            "50 تا 80",
            "50-80"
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
          "label": "تولید استیلن (جوشکاری)",
          "match": [
            "استیلن",
            "جوش"
          ]
        },
        {
          "label": "فولاد",
          "match": [
            "فولاد"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.polymers": [
    {
      "key": "pack",
      "label": "بسته‌بندی",
      "options": [
        {
          "label": "کیسه ۲۵ کیلویی (گونی)",
          "match": [
            "گونی",
            "کیسه",
            "25 کیلو"
          ]
        },
        {
          "label": "جامبوبگ (۱ تُن)",
          "match": [
            "جامبو",
            "جانبو"
          ]
        },
        {
          "label": "فله/سیلو",
          "match": [
            "فله",
            "سیلو"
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
          "label": "گرانول (دانه)",
          "match": [
            "گرانول"
          ]
        },
        {
          "label": "پودر",
          "match": [
            "پودر"
          ]
        },
        {
          "label": "مایع",
          "match": [
            "مایع"
          ]
        },
        {
          "label": "رول/ورق",
          "match": [
            "رول",
            "ورق"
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
          "label": "سفید",
          "match": [
            "سفید"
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
          "label": "رنگی",
          "match": [
            "رنگی",
            "عسلی"
          ]
        },
        {
          "label": "شفاف",
          "match": [
            "شفاف"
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
          "label": "تزریقی",
          "match": [
            "تزریقی",
            "تزریق"
          ]
        },
        {
          "label": "فیلم و نایلون",
          "match": [
            "فیلم",
            "نایلون",
            "سلفون"
          ]
        },
        {
          "label": "لوله و اکستروژن",
          "match": [
            "لوله"
          ]
        },
        {
          "label": "الیاف و رشته",
          "match": [
            "الیاف",
            "رشته"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.polymers.pe": [
    {
      "key": "ctype",
      "label": "نوع پلی‌اتیلن",
      "options": [
        {
          "label": "سنگین (HDPE)",
          "match": [
            "HDPE",
            "سنگین"
          ]
        },
        {
          "label": "سبک (LDPE)",
          "match": [
            "LDPE",
            "سبک"
          ]
        },
        {
          "label": "خطی سبک (LLDPE)",
          "match": [
            "LLDPE"
          ]
        }
      ]
    },
    {
      "key": "standard",
      "label": "گرید",
      "options": [
        {
          "label": "PE 100 (لوله)",
          "match": [
            "PE100",
            "PE 100"
          ]
        },
        {
          "label": "۵۱۱۰ (فیلم)",
          "match": [
            "5110",
            "۵۱۱۰"
          ]
        },
        {
          "label": "۵۲۵۱۸",
          "match": [
            "52518"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.polymers.ps": [
    {
      "key": "ctype",
      "label": "نوع پلی‌استایرن",
      "options": [
        {
          "label": "انبساطی (EPS/یونولیت)",
          "match": [
            "انبساطی",
            "EPS",
            "یونولیت"
          ]
        },
        {
          "label": "معمولی (GPPS)",
          "match": [
            "GPPS",
            "معمولی"
          ]
        },
        {
          "label": "مقاوم (HIPS)",
          "match": [
            "HIPS",
            "مقاوم"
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
          "label": "عایق و بسته‌بندی",
          "match": [
            "عایق",
            "یونولیت",
            "بسته بندی"
          ]
        },
        {
          "label": "ظروف یکبار مصرف",
          "match": [
            "ظروف"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.polymers.polymer": [
    {
      "key": "ctype",
      "label": "نوع پلیمر",
      "options": [
        {
          "label": "PP",
          "match": [
            "PP",
            "پلی پروپیلن"
          ]
        },
        {
          "label": "PE",
          "match": [
            "PE",
            "پلی اتیلن"
          ]
        },
        {
          "label": "ABS",
          "match": [
            "ABS"
          ]
        },
        {
          "label": "PS",
          "match": [
            "PS",
            "پلی استایرن"
          ]
        },
        {
          "label": "PVC",
          "match": [
            "PVC"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "state",
      "label": "وضعیت",
      "options": [
        {
          "label": "نو (ویرجین)",
          "match": [
            "نو",
            "ویرجین",
            "virgin"
          ]
        },
        {
          "label": "در حد نو",
          "match": [
            "در حد نو"
          ]
        },
        {
          "label": "آسیابی (بازیافتی)",
          "match": [
            "آسیابی",
            "بازیافتی",
            "ضایعات"
          ]
        }
      ]
    }
  ],
  "chemicals.polymers.raw-plastic": [
    {
      "key": "state",
      "label": "وضعیت",
      "options": [
        {
          "label": "نو (ویرجین)",
          "match": [
            "نو",
            "ویرجین",
            "virgin"
          ]
        },
        {
          "label": "در حد نو",
          "match": [
            "در حد نو"
          ]
        },
        {
          "label": "آسیابی (بازیافتی)",
          "match": [
            "آسیابی",
            "بازیافتی",
            "ضایعات"
          ]
        }
      ]
    },
    {
      "key": "ctype",
      "label": "نوع ماده",
      "options": [
        {
          "label": "مستربچ",
          "match": [
            "مستربچ",
            "مستر چ"
          ]
        },
        {
          "label": "گرانول",
          "match": [
            "گرانول"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.polymers.pu": [
    {
      "key": "ctype",
      "label": "نوع ماده پلی‌یورتان",
      "options": [
        {
          "label": "ایزوسیانات (MDI)",
          "match": [
            "MDI",
            "ایزوسیانات"
          ]
        },
        {
          "label": "ایزوسیانات (TDI)",
          "match": [
            "TDI"
          ]
        },
        {
          "label": "پلی‌ال",
          "match": [
            "پلی ال",
            "پلیول"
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
          "label": "فوم و اسفنج",
          "match": [
            "فوم",
            "اسفنج"
          ]
        },
        {
          "label": "پوشش و رنگ",
          "match": [
            "پوشش",
            "رنگ"
          ]
        },
        {
          "label": "چسب",
          "match": [
            "چسب"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.polymers.tissue": [
    {
      "key": "ctype",
      "label": "نوع ماده",
      "options": [
        {
          "label": "تیشو (رول بزرگ)",
          "match": [
            "تیشو",
            "تی شو"
          ]
        },
        {
          "label": "پالپ (خمیر کاغذ)",
          "match": [
            "پالپ",
            "خمیر کاغذ"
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
      "label": "گرماژ",
      "options": [
        {
          "label": "۱۷ گرم",
          "match": [
            "17 گرم",
            "17"
          ]
        },
        {
          "label": "۲۱ گرم",
          "match": [
            "21 گرم",
            "21"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.rubber": [
    {
      "key": "material",
      "label": "جنس لاستیک",
      "options": [
        {
          "label": "EPDM",
          "match": [
            "EPDM"
          ]
        },
        {
          "label": "NBR",
          "match": [
            "NBR"
          ]
        },
        {
          "label": "SBR",
          "match": [
            "SBR"
          ]
        },
        {
          "label": "لاستیک طبیعی",
          "match": [
            "طبیعی",
            "NR"
          ]
        },
        {
          "label": "سیلیکون",
          "match": [
            "سیلیکون"
          ]
        },
        {
          "label": "نئوپرن",
          "match": [
            "نئوپرن",
            "neoprene"
          ]
        }
      ]
    },
    {
      "key": "hardness",
      "label": "سختی (شور A)",
      "options": [
        {
          "label": "شور ۴۰-۵۰",
          "match": [
            "شور 40",
            "شور 45",
            "40 shore"
          ]
        },
        {
          "label": "شور ۵۵-۶۵",
          "match": [
            "شور 55",
            "شور 60",
            "60 shore"
          ]
        },
        {
          "label": "شور ۷۰ و بالاتر",
          "match": [
            "شور 70",
            "شور 80",
            "70 shore"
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
          "label": "آب‌بندی و درزگیر",
          "match": [
            "آب بندی",
            "درزگیر"
          ]
        },
        {
          "label": "خودرو و ماشین‌آلات",
          "match": [
            "خودرو",
            "ماشین"
          ]
        },
        {
          "label": "ضد ارتعاش و ضربه",
          "match": [
            "ارتعاش",
            "ضربه"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.rubber.hose": [
    {
      "key": "ctype",
      "label": "نوع شیلنگ",
      "options": [
        {
          "label": "هوا (کمپرسور)",
          "match": [
            "هوا",
            "باد"
          ]
        },
        {
          "label": "آب",
          "match": [
            "آب"
          ]
        },
        {
          "label": "سوخت و روغن",
          "match": [
            "سوخت",
            "روغن",
            "گازوئیل"
          ]
        },
        {
          "label": "بخار",
          "match": [
            "بخار"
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
      "label": "نوع بافت",
      "options": [
        {
          "label": "بافته (تقویت‌شده)",
          "match": [
            "بافته",
            "بافت"
          ]
        },
        {
          "label": "بدون بافت (نرم)",
          "match": [
            "بدون بافت",
            "نرم"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "قطر",
      "options": [
        {
          "label": "۱/۲ اینچ",
          "match": [
            "1/2",
            "نیم اینچ"
          ]
        },
        {
          "label": "۳/۴ اینچ",
          "match": [
            "3/4"
          ]
        },
        {
          "label": "۱ اینچ",
          "match": [
            "1 اینچ",
            "یک اینچ"
          ]
        },
        {
          "label": "۲ اینچ",
          "match": [
            "2 اینچ"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.rubber.sheet": [
    {
      "key": "ctype",
      "label": "نوع ورق",
      "options": [
        {
          "label": "ضد اسید",
          "match": [
            "ضد اسید",
            "اسید"
          ]
        },
        {
          "label": "ضد روغن",
          "match": [
            "ضد روغن"
          ]
        },
        {
          "label": "آب‌بندی عمومی",
          "match": [
            "آب بندی"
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
          "label": "۱ میلی‌متر",
          "match": [
            "1 میل"
          ]
        },
        {
          "label": "۲ میلی‌متر",
          "match": [
            "2 میل"
          ]
        },
        {
          "label": "۳ میلی‌متر",
          "match": [
            "3 میل"
          ]
        },
        {
          "label": "۵ میلی‌متر",
          "match": [
            "5 میل"
          ]
        },
        {
          "label": "۱۰ میلی‌متر",
          "match": [
            "10 میل"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.rubber.bumper": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "پارکینگ و دیوار",
          "match": [
            "پارکینگ"
          ]
        },
        {
          "label": "بارانداز و ناوگان",
          "match": [
            "بارانداز",
            "بار"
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
          "label": "زرد",
          "match": [
            "زرد"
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
    }
  ],
  "chemicals.rubber.washer": [
    {
      "key": "ctype",
      "label": "نوع واشر",
      "options": [
        {
          "label": "ساده (تخت)",
          "match": [
            "ساده",
            "تخت"
          ]
        },
        {
          "label": "لبه‌دار",
          "match": [
            "لبه دار",
            "لبه"
          ]
        },
        {
          "label": "اورینگ",
          "match": [
            "اورینگ",
            "o-ring"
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
          "label": "آب‌بندی لوله و اتصالات",
          "match": [
            "آب بندی",
            "لوله"
          ]
        },
        {
          "label": "خودرو",
          "match": [
            "خودرو"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass": [
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۲ میل",
          "match": [
            "2 میل"
          ]
        },
        {
          "label": "۳ میل",
          "match": [
            "3 میل"
          ]
        },
        {
          "label": "۴ میل",
          "match": [
            "4 میل"
          ]
        },
        {
          "label": "۵ میل",
          "match": [
            "5 میل"
          ]
        },
        {
          "label": "۶ میل",
          "match": [
            "6 میل"
          ]
        },
        {
          "label": "۸ میل",
          "match": [
            "8 میل"
          ]
        },
        {
          "label": "۱۰ میل",
          "match": [
            "10 میل"
          ]
        },
        {
          "label": "۱۲ میل و بالاتر",
          "match": [
            "12 میل"
          ]
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ",
      "options": [
        {
          "label": "شفاف",
          "match": [
            "شفاف"
          ]
        },
        {
          "label": "دودی",
          "match": [
            "دودی"
          ]
        },
        {
          "label": "برنز",
          "match": [
            "برنز"
          ]
        },
        {
          "label": "سبز",
          "match": [
            "سبز"
          ]
        },
        {
          "label": "آبی",
          "match": [
            "آبی"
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
          "label": "ساختمانی",
          "match": [
            "ساختمان"
          ]
        },
        {
          "label": "دکوراتیو",
          "match": [
            "دکور"
          ]
        },
        {
          "label": "صنعتی و آزمایشگاهی",
          "match": [
            "صنعتی",
            "آزمایش"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.building": [
    {
      "key": "ctype",
      "label": "نوع شیشه",
      "options": [
        {
          "label": "فلوت (شفاف)",
          "match": [
            "فلوت"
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
          "label": "شیشه اهر",
          "match": [
            "اهر"
          ]
        },
        {
          "label": "شیشه قزوین",
          "match": [
            "قزوین"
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
          "label": "پنجره و نما",
          "match": [
            "پنجره",
            "نما"
          ]
        },
        {
          "label": "ویترین و درب",
          "match": [
            "ویترین",
            "درب"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.secured": [
    {
      "key": "ctype",
      "label": "نوع سکوریت",
      "options": [
        {
          "label": "شفاف",
          "match": [
            "شفاف"
          ]
        },
        {
          "label": "رنگی",
          "match": [
            "رنگی"
          ]
        },
        {
          "label": "طرح‌دار (پرینت)",
          "match": [
            "طرح دار",
            "پرینت"
          ]
        },
        {
          "label": "مات",
          "match": [
            "مات"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "درب و پارتیشن",
          "match": [
            "درب",
            "پارتیشن"
          ]
        },
        {
          "label": "نرده و ریلینگ",
          "match": [
            "نرده",
            "ریلینگ"
          ]
        },
        {
          "label": "محوطه و اسانسیر",
          "match": [
            "محوطه",
            "اسانسیر"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.double": [
    {
      "key": "ctype",
      "label": "ساختار",
      "options": [
        {
          "label": "دوجداره (IGU)",
          "match": [
            "دو جداره",
            "دوجداره"
          ]
        },
        {
          "label": "سه‌جداره",
          "match": [
            "سه جداره"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "پنجره (UPVC)",
          "match": [
            "پنجره",
            "UPVC"
          ]
        },
        {
          "label": "نما",
          "match": [
            "نما"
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
      "label": "رنگ لایه",
      "options": [
        {
          "label": "شفاف",
          "match": [
            "شفاف"
          ]
        },
        {
          "label": "رنگی/رفلکس",
          "match": [
            "رنگی",
            "رفلکس"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.laminated": [
    {
      "key": "ctype",
      "label": "لایه‌ها",
      "options": [
        {
          "label": "دولایه",
          "match": [
            "دولایه",
            "دو لایه"
          ]
        },
        {
          "label": "سه‌لایه",
          "match": [
            "سه لایه"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "ایمنی و ضد سرقت",
          "match": [
            "ایمنی",
            "ضد سرقت"
          ]
        },
        {
          "label": "ویترین و پنجره",
          "match": [
            "ویترین",
            "پنجره"
          ]
        },
        {
          "label": "نما و سقف",
          "match": [
            "نما",
            "سقف"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.colored": [
    {
      "key": "ctype",
      "label": "نوع شیشه رنگی",
      "options": [
        {
          "label": "لاکوبل (رنگ پشت)",
          "match": [
            "لاکوبل",
            "لاکوبال"
          ]
        },
        {
          "label": "رنگی در جرم (فلوت رنگی)",
          "match": [
            "فلوت رنگی",
            "رنگی"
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
          "label": "برنز",
          "match": [
            "برنز"
          ]
        },
        {
          "label": "دودی",
          "match": [
            "دودی"
          ]
        },
        {
          "label": "آبی",
          "match": [
            "آبی"
          ]
        },
        {
          "label": "سبز",
          "match": [
            "سبز"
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
          "label": "کابینت و دکوراسیون",
          "match": [
            "کابینت",
            "دکور"
          ]
        },
        {
          "label": "نما",
          "match": [
            "نما"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.matted": [
    {
      "key": "ctype",
      "label": "نوع مات",
      "options": [
        {
          "label": "پارتیشنی",
          "match": [
            "پارتیشنی"
          ]
        },
        {
          "label": "اسیدخورده",
          "match": [
            "اسید خورده",
            "اسیدی"
          ]
        },
        {
          "label": "سندبلاست (شن‌پاشی)",
          "match": [
            "سندبلاست",
            "شن پاشی"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "پارتیشن اداری",
          "match": [
            "پارتیشن"
          ]
        },
        {
          "label": "حمام و سرویس",
          "match": [
            "حمام",
            "سرویس"
          ]
        },
        {
          "label": "درب و کمد",
          "match": [
            "درب",
            "کمد"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.refractory": [
    {
      "key": "ctype",
      "label": "نوع شیشه نسوز",
      "options": [
        {
          "label": "بوروسیلیکات (پیرکس)",
          "match": [
            "بوروسیلیکات",
            "پیرکس"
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
          "label": "آزمایشگاهی",
          "match": [
            "آزمایش"
          ]
        },
        {
          "label": "ظروف و آشپزخانه",
          "match": [
            "ظروف",
            "آشپزخانه"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.polycarbonate": [
    {
      "key": "ctype",
      "label": "نوع ورق",
      "options": [
        {
          "label": "تک‌جداره (سولید)",
          "match": [
            "تک جداره",
            "سولید"
          ]
        },
        {
          "label": "مارکر (چندجداره)",
          "match": [
            "مارکر"
          ]
        },
        {
          "label": "هانی‌کامب",
          "match": [
            "هانی کامب",
            "هانیکامب"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "سرداب و سوله",
          "match": [
            "سرداب",
            "سوله"
          ]
        },
        {
          "label": "گلخانه",
          "match": [
            "گلخانه"
          ]
        },
        {
          "label": "دکوراتیو و ایمنی",
          "match": [
            "دکور",
            "ایمنی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.mirror": [
    {
      "key": "ctype",
      "label": "نوع آینه",
      "options": [
        {
          "label": "ساختمانی",
          "match": [
            "ساختمانی"
          ]
        },
        {
          "label": "دکوراتیو",
          "match": [
            "دکوراتیو",
            "دکور"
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
      "label": "رنگ آینه",
      "options": [
        {
          "label": "نقره‌ای (سیم)",
          "match": [
            "نقره ای",
            "سیم"
          ]
        },
        {
          "label": "طلایی",
          "match": [
            "طلایی",
            "گولد"
          ]
        },
        {
          "label": "دودی",
          "match": [
            "دودی"
          ]
        },
        {
          "label": "آنتیک",
          "match": [
            "آنتیک"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.fiber": [
    {
      "key": "ctype",
      "label": "نوع الیاف",
      "options": [
        {
          "label": "پشم شیشه (رول عایق)",
          "match": [
            "پشم شیشه"
          ]
        },
        {
          "label": "روینگ (رشته)",
          "match": [
            "روینگ"
          ]
        },
        {
          "label": "مات/پارچه",
          "match": [
            "مات",
            "پارچه"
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
          "label": "عایق حرارت و صدا",
          "match": [
            "عایق"
          ]
        },
        {
          "label": "تقویت پلاستیک (FRP)",
          "match": [
            "تقویت",
            "FRP"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.glass.pipe": [
    {
      "key": "ctype",
      "label": "نوع لوله",
      "options": [
        {
          "label": "آزمایشگاهی",
          "match": [
            "آزمایش"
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
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "آزمایشگاه و شیمی",
          "match": [
            "آزمایش",
            "شیمی"
          ]
        },
        {
          "label": "خط صنعتی",
          "match": [
            "خط"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.adhesives": [
    {
      "key": "pack",
      "label": "بسته‌بندی",
      "options": [
        {
          "label": "کیسه ۲۰/۲۵ کیلویی",
          "match": [
            "کیسه",
            "25 کیلو",
            "20 کیلو"
          ]
        },
        {
          "label": "گالن/سطل",
          "match": [
            "گالن",
            "سطل"
          ]
        },
        {
          "label": "مهره (کارتریج)",
          "match": [
            "مهره",
            "کارتریج"
          ]
        },
        {
          "label": "شلنگ",
          "match": [
            "شلنگ"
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
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "خاکستری",
          "match": [
            "خاکستری"
          ]
        },
        {
          "label": "مشکی",
          "match": [
            "مشکی"
          ]
        },
        {
          "label": "شفاف",
          "match": [
            "شفاف"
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
          "label": "داخلی",
          "match": [
            "داخلی"
          ]
        },
        {
          "label": "خارجی (مقاوم آب‌وهوا)",
          "match": [
            "خارجی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "packtype",
      "label": "بستهٔ عمده",
      "options": [
        { "label": "کیلو/گالن", "match": ["کیلو", "گالن"] },
        { "label": "کارتریج/سیلندر", "match": ["کارتریج", "سیلندر"] },
        { "label": "بشکه (IBC)", "match": ["بشکه", "ibc"] }
      ]
    }
  ],
  "chemicals.adhesives.tile": [
    {
      "key": "ctype",
      "label": "نوع چسب کاشی",
      "options": [
        {
          "label": "پودری معمولی (C1)",
          "match": [
            "C1",
            "معمولی"
          ]
        },
        {
          "label": "پودری ارتجاعی (C2)",
          "match": [
            "C2",
            "ارتجاعی"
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
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "خاکستری",
          "match": [
            "خاکستری"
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
          "label": "کاشی و سرامیک",
          "match": [
            "کاشی",
            "سرامیک"
          ]
        },
        {
          "label": "سنگ و پورسلان",
          "match": [
            "سنگ",
            "پورسلان"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.adhesives.tape": [
    {
      "key": "ctype",
      "label": "نوع چسب نواری",
      "options": [
        {
          "label": "کارتنی (سلوفان)",
          "match": [
            "کارتن",
            "سلوفان"
          ]
        },
        {
          "label": "دورو (کاغذی/داکور)",
          "match": [
            "دو رو",
            "داکور"
          ]
        },
        {
          "label": "آلومینیومی",
          "match": [
            "آلومینیوم"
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
      "label": "عرض",
      "options": [
        {
          "label": "۴۸ میلی‌متر",
          "match": [
            "48 میل",
            "48 میلی"
          ]
        },
        {
          "label": "۷۲ میلی‌متر",
          "match": [
            "72 میل",
            "72 میلی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.adhesives.123": [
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
          "label": "آکفیکس",
          "match": [
            "آکفیکس",
            "Akfix"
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
          "label": "مونتاژ و پر کردن",
          "match": [
            "مونتاژ",
            "پر کردن"
          ]
        },
        {
          "label": "چوب و MDF",
          "match": [
            "چوب",
            "MDF"
          ]
        },
        {
          "label": "عمومی و تعمیرات",
          "match": [
            "عمومی",
            "تعمیرات"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.adhesives.sealing": [
    {
      "key": "ctype",
      "label": "نوع آب‌بندی",
      "options": [
        {
          "label": "سیلیکونی",
          "match": [
            "سیلیکون",
            "سیلیکن"
          ]
        },
        {
          "label": "ماستیک",
          "match": [
            "ماستیک"
          ]
        },
        {
          "label": "پلی‌یورتانی",
          "match": [
            "پلی اورتان",
            "پلی یورتان"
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
          "label": "درز پنجره و درب",
          "match": [
            "پنجره",
            "درب"
          ]
        },
        {
          "label": "سرویس و آشپزخانه",
          "match": [
            "سرویس",
            "آشپزخانه",
            "حمام"
          ]
        },
        {
          "label": "سقف و نما",
          "match": [
            "سقف",
            "نما"
          ]
        },
        {
          "label": "آکواریوم",
          "match": [
            "آکواریوم"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.adhesives.concrete": [
    {
      "key": "ctype",
      "label": "نوع چسب بتن",
      "options": [
        {
          "label": "اکریلیک (پلیمری)",
          "match": [
            "اکریلیک",
            "لاتکس"
          ]
        },
        {
          "label": "اپوکسی",
          "match": [
            "اپوکسی"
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
          "label": "پرایمر و آستر بتن",
          "match": [
            "پرایمر",
            "آستر",
            "آستری"
          ]
        },
        {
          "label": "ترمیم و مرمت بتن",
          "match": [
            "ترمیم",
            "مرمت"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.adhesives.stone": [
    {
      "key": "ctype",
      "label": "نوع چسب سنگ",
      "options": [
        {
          "label": "پودری",
          "match": [
            "پودری",
            "پودر"
          ]
        },
        {
          "label": "خمیری (رزینی)",
          "match": [
            "خمیری",
            "رزین"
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
          "label": "نصب پلاک و موزاییک",
          "match": [
            "پلاک",
            "نصب",
            "موزاییک"
          ]
        },
        {
          "label": "ترمیم و پر کردن درز",
          "match": [
            "درز",
            "ترمیم"
          ]
        },
        {
          "label": "چسب مرمر",
          "match": [
            "مرمر"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.fuel": [
    {
      "key": "form",
      "label": "شکل عرضه",
      "options": [
        {
          "label": "مایع",
          "match": [
            "مایع"
          ]
        },
        {
          "label": "جامد",
          "match": [
            "جامد"
          ]
        },
        {
          "label": "نیمه‌جامد (خمیری)",
          "match": [
            "نیمه جامد",
            "خمیری"
          ]
        }
      ]
    },
    {
      "key": "pack",
      "label": "بسته‌بندی",
      "options": [
        {
          "label": "فله (تانکر)",
          "match": [
            "فله",
            "تانکر",
            "تناژ"
          ]
        },
        {
          "label": "بشکه ۱۸۰-۲۲۰ کیلویی",
          "match": [
            "بشکه",
            "180 کیلو",
            "220 لیتر"
          ]
        },
        {
          "label": "جامبوبگ",
          "match": [
            "جامبو",
            "جانبو"
          ]
        },
        {
          "label": "گونی/کیسه",
          "match": [
            "گونی",
            "کیسه"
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
          "label": "حرارتی (کوره و بویلر)",
          "match": [
            "کوره",
            "حرارتی",
            "فورناس"
          ]
        },
        {
          "label": "حمل‌ونقل (موتور)",
          "match": [
            "دیزل",
            "حمل"
          ]
        },
        {
          "label": "صنعتی و روانکاری",
          "match": [
            "روانکار",
            "صنعتی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "packtype",
      "label": "بستهٔ عمده",
      "options": [
        { "label": "تانکر/فله", "match": ["تانکر", "فله"] },
        { "label": "بیدون/گالن", "match": ["بیدون", "گالن"] },
        { "label": "سيلندر/کپسول", "match": ["کپسول"] }
      ]
    }
  ],
  "chemicals.fuel.coal": [
    {
      "key": "ctype",
      "label": "نوع زغال",
      "options": [
        {
          "label": "فشرده",
          "match": [
            "فشرده"
          ]
        },
        {
          "label": "کبسوله",
          "match": [
            "کبسوله"
          ]
        },
        {
          "label": "طبیعی (لیمو/بلوط)",
          "match": [
            "طبیعی",
            "لیمو",
            "بلوط"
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
          "label": "قلیان",
          "match": [
            "قلیان"
          ]
        },
        {
          "label": "باربیکیو و کباب",
          "match": [
            "باربیکیو",
            "کباب"
          ]
        },
        {
          "label": "کوره و صنعتی",
          "match": [
            "کوره",
            "صنعتی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.fuel.petrochemical": [
    {
      "key": "ctype",
      "label": "نوع محصول",
      "options": [
        {
          "label": "متانول",
          "match": [
            "متانول"
          ]
        },
        {
          "label": "آمونیاک",
          "match": [
            "آمونیاک"
          ]
        },
        {
          "label": "MTBE",
          "match": [
            "MTBE"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.fuel.bitumen": [
    {
      "key": "ctype",
      "label": "گرید قیر",
      "options": [
        {
          "label": "۶۰/۷۰",
          "match": [
            "60/70",
            "۶۰/۷۰",
            "شصت هفتاد"
          ]
        },
        {
          "label": "۸۵/۱۰۰",
          "match": [
            "85/100",
            "۸۵/۱۰۰"
          ]
        },
        {
          "label": "۱۰۰/۱۲۰",
          "match": [
            "100/120",
            "۱۰۰/۱۲۰"
          ]
        },
        {
          "label": "مخلوط",
          "match": [
            "مخلوط"
          ]
        },
        {
          "label": "امولسیون",
          "match": [
            "امولسیون",
            "امولسیونی"
          ]
        },
        {
          "label": "پلیمری (اصلاح‌شده)",
          "match": [
            "پلیمری",
            "اصلاح شده"
          ]
        },
        {
          "label": "شل (روان)",
          "match": [
            "شل",
            "روان"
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
          "label": "بشکه ۱۸۰ کیلویی",
          "match": [
            "بشکه",
            "180 کیلو",
            "درب بشکه"
          ]
        },
        {
          "label": "جامبوبگ",
          "match": [
            "جامبو",
            "جانبو"
          ]
        },
        {
          "label": "فله (تانکر)",
          "match": [
            "فله",
            "تانکر"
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
          "label": "نفت پاسارگاد",
          "match": [
            "پاسارگاد"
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
          "label": "آسفالت و راهسازی",
          "match": [
            "آسفالت",
            "راه"
          ]
        },
        {
          "label": "ایزوگام و عایق‌کاری",
          "match": [
            "ایزوگام",
            "عایق",
            "گونی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.fuel.diesel": [
    {
      "key": "ctype",
      "label": "نوع گازوئیل",
      "options": [
        {
          "label": "استاندارد",
          "match": [
            "استاندارد"
          ]
        },
        {
          "label": "غیراستاندارد (آزاد)",
          "match": [
            "غیر استاندارد",
            "آزاد",
            "کشاورزی"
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
          "label": "دیزل و حمل‌ونقل",
          "match": [
            "دیزل",
            "حمل"
          ]
        },
        {
          "label": "حرارتی (کوره)",
          "match": [
            "کوره",
            "حرارتی"
          ]
        },
        {
          "label": "کشاورزی (پمپ)",
          "match": [
            "کشاورزی",
            "پمپ"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.fuel.oil": [
    {
      "key": "ctype",
      "label": "نوع روغن صنعتی",
      "options": [
        {
          "label": "هیدرولیک",
          "match": [
            "هیدرولیک"
          ]
        },
        {
          "label": "دنده (گیربکس)",
          "match": [
            "دنده",
            "گیربکس"
          ]
        },
        {
          "label": "کمپرسور",
          "match": [
            "کمپرسور"
          ]
        },
        {
          "label": "توربین",
          "match": [
            "توربین"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "viscosity",
      "label": "ویسکوزیته (ISO VG)",
      "options": [
        {
          "label": "VG ۳۲",
          "match": [
            "VG 32",
            "32"
          ]
        },
        {
          "label": "VG ۴۶",
          "match": [
            "VG 46",
            "46"
          ]
        },
        {
          "label": "VG ۶۸",
          "match": [
            "VG 68",
            "68",
            "۶۸"
          ]
        },
        {
          "label": "VG ۱۰۰",
          "match": [
            "VG 100",
            "100"
          ]
        },
        {
          "label": "VG ۱۵۰",
          "match": [
            "VG 150",
            "150"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.fuel.paraffin": [
    {
      "key": "ctype",
      "label": "نوع پارافین",
      "options": [
        {
          "label": "مایع",
          "match": [
            "مایع"
          ]
        },
        {
          "label": "جامد نرم (سفید)",
          "match": [
            "نرم",
            "سفید"
          ]
        },
        {
          "label": "جامد سفت",
          "match": [
            "سفت",
            "زرد"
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
          "label": "شمع‌سازی",
          "match": [
            "شمع"
          ]
        },
        {
          "label": "آرایشی و بهداشتی",
          "match": [
            "آرایشی",
            "بهداشتی"
          ]
        },
        {
          "label": "سوخت بخاری",
          "match": [
            "بخاری"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "chemicals.fuel.grease": [
    {
      "key": "ctype",
      "label": "نوع گریس",
      "options": [
        {
          "label": "لیتیومی",
          "match": [
            "لیتیوم",
            "لیتیومی"
          ]
        },
        {
          "label": "کلسیمی",
          "match": [
            "کلسیم",
            "کلسیمی"
          ]
        },
        {
          "label": "بنتونی",
          "match": [
            "بنتون"
          ]
        },
        {
          "label": "چندکاره",
          "match": [
            "چند کاره"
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
      "label": "NLGI",
      "options": [
        {
          "label": "NLGI ۱",
          "match": [
            "NLGI 1",
            "NLGI1"
          ]
        },
        {
          "label": "NLGI ۲",
          "match": [
            "NLGI 2",
            "NLGI2"
          ]
        },
        {
          "label": "NLGI ۳",
          "match": [
            "NLGI 3",
            "NLGI3"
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
          "label": "یاتاقان و بلبرینگ",
          "match": [
            "یاتاقان",
            "بلبرینگ"
          ]
        },
        {
          "label": "خودرو",
          "match": [
            "خودرو"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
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
