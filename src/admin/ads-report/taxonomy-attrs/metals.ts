/**
 * ─── اتریبیوت‌های شاخهٔ فلزات، آهن‌آلات و ضایعات (metals) — ۲۹-۱۱ ──────────────────────
 *
 * 60 گره / 116 اتریبیوت / 483 گزینه — طبق قانون کلی
 * (خواستهٔ مالک): خانواده اتریبیوت عمومیِ همهٔ فرزندان، برگ فقط تخصصی خودش؛
 * یونیورسال‌های ریشه (بسته‌بندی/برند/درجه/کشور مبدأ) به‌ارث رسیده و تکرار
 * نشده‌اند مگر نسخهٔ تخصصی همان کلید. گزینه‌ها/مترادف‌های match از نام‌های
 * واقعی آگهی‌های بازار (تحقیق وب ۲۹-۱۱) — بدون دادهٔ الکی.
 */

import type { TaxonomyAttr } from '../taxonomy-v2';
import { TAXONOMY_UNIVERSAL_ATTRS } from './universal';

export const METALS_ATTRS: Record<string, TaxonomyAttr[]> = {
  "metals": [
    ...TAXONOMY_UNIVERSAL_ATTRS,
    {
      "key": "form",
      "label": "شکل عرضه",
      "options": [
        { "label": "ورق / کویل", "match": ["ورق", "کویل"] },
        { "label": "شاخه / مفتول", "match": ["شاخه", "مفتول"] },
        { "label": "شمش / بیلت", "match": ["شمش", "بیلت"] }
      ]
    }
,    {
      "key": "size",
      "label": "ردهٔ ابعاد",
      "options": [
        { "label": "سبک", "match": ["سبک"] },
        { "label": "متوسط", "match": ["متوسط"] },
        { "label": "سنگین / صنعتی", "match": ["سنگین", "صنعتی"] }
      ]
    },
    {
      "key": "size",
      "label": "ردهٔ ابعاد",
      "options": [
        { "label": "سبک", "match": ["سبک"] },
        { "label": "متوسط", "match": ["متوسط"] },
        { "label": "سنگین", "match": ["سنگین"] }
      ]
    }
  ],
  "metals.steel": [
    {
      "key": "brand",
      "label": "کارخانه / برند",
      "hint": "کارخانهٔ تولیدکننده یا مبدأ بار؛ نسخهٔ تخصصی برند برای آهن‌آلات",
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
          "label": "ذوب آهن",
          "match": [
            "ذوب آهن",
            "ذوب‌آهن"
          ]
        },
        {
          "label": "فولاد مبارکه",
          "match": [
            "مبارکه"
          ]
        },
        {
          "label": "فولاد خوزستان",
          "match": [
            "خوزستان"
          ]
        },
        {
          "label": "فولاد اهواز",
          "match": [
            "اهواز"
          ]
        },
        {
          "label": "فولاد کاویان",
          "match": [
            "کاویان"
          ]
        },
        {
          "label": "فولاد ساوه",
          "match": [
            "ساوه"
          ]
        },
        {
          "label": "ترک (وارداتی)",
          "match": [
            "ترک",
            "ترکیه"
          ]
        },
        {
          "label": "چین (وارداتی)",
          "match": [
            "چین",
            "چینی"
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
          "label": "نرده و است (تزئینی)",
          "match": [
            "نرده",
            "تزئینی"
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
          "label": "شاخه‌ای (قطع‌شده)",
          "match": [
            "شاخه",
            "شاخه‌ای"
          ]
        },
        {
          "label": "رول / کلاف",
          "match": [
            "رول",
            "کلاف",
            "کویل",
            "coil"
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
      "label": "آلیاژ/استاندارد",
      "options": [
        { "label": "ST37 / معمولی", "match": ["st37", "معمولی"] },
        { "label": "ST52 / مقاوم", "match": ["st52", "مقاوم"] },
        { "label": "آلیاژی", "match": ["آلیاژی"] }
      ]
    },
    {
      "key": "size",
      "label": "ابعاد اسمی",
      "options": [
        { "label": "سبک (تا ۲ میل)", "match": ["1", "2"] },
        { "label": "متوسط (۳ تا ۸ میل)", "match": ["3", "5", "8"] },
        { "label": "سنگین (بالای ۸)", "match": ["10", "15", "20"] }
      ]
    }
  ],
  "metals.steel.rebar": [
    {
      "key": "standard",
      "label": "استاندارد",
      "hint": "آجدار رایج بازار A3 است",
      "options": [
        {
          "label": "A2",
          "match": [
            "A2",
            "a2"
          ]
        },
        {
          "label": "A3",
          "match": [
            "A3",
            "a3",
            "آ۳"
          ]
        },
        {
          "label": "A4",
          "match": [
            "A4",
            "a4"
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
      "hint": "قطر میلگرد بر حسب میلی‌متر",
      "options": [
        {
          "label": "۸",
          "match": [
            "8"
          ]
        },
        {
          "label": "۱۰",
          "match": [
            "10"
          ]
        },
        {
          "label": "۱۲",
          "match": [
            "12"
          ]
        },
        {
          "label": "۱۴",
          "match": [
            "14"
          ]
        },
        {
          "label": "۱۶",
          "match": [
            "16"
          ]
        },
        {
          "label": "۱۸",
          "match": [
            "18"
          ]
        },
        {
          "label": "۲۰",
          "match": [
            "20"
          ]
        },
        {
          "label": "۲۲",
          "match": [
            "22"
          ]
        },
        {
          "label": "۲۵",
          "match": [
            "25"
          ]
        },
        {
          "label": "۳۲",
          "match": [
            "32"
          ]
        }
      ]
    },
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "آجدار",
          "match": [
            "آجدار"
          ]
        },
        {
          "label": "ساده",
          "match": [
            "ساده"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "length",
      "label": "طول شاخه",
      "options": [
        {
          "label": "۶ متری",
          "match": [
            "6 متری",
            "6متری"
          ]
        },
        {
          "label": "۱۲ متری",
          "match": [
            "12 متری",
            "12متری"
          ]
        }
      ]
    }
  ],
  "metals.steel.beam": [
    {
      "key": "ctype",
      "label": "نوع تیرآهن",
      "options": [
        {
          "label": "بال یک (IPE)",
          "match": [
            "بال یک",
            "IPE",
            "ipe"
          ]
        },
        {
          "label": "بال دو (INP)",
          "match": [
            "بال دو",
            "INP",
            "inp"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "شماره",
      "hint": "شمارهٔ تیرآهن (مثلاً ۱۶)",
      "options": [
        {
          "label": "۱۲",
          "match": [
            "12"
          ]
        },
        {
          "label": "۱۴",
          "match": [
            "14"
          ]
        },
        {
          "label": "۱۶",
          "match": [
            "16"
          ]
        },
        {
          "label": "۱۸",
          "match": [
            "18"
          ]
        },
        {
          "label": "۲۰",
          "match": [
            "20"
          ]
        },
        {
          "label": "۲۲",
          "match": [
            "22"
          ]
        },
        {
          "label": "۲۴",
          "match": [
            "24"
          ]
        },
        {
          "label": "۲۷",
          "match": [
            "27"
          ]
        },
        {
          "label": "۳۰",
          "match": [
            "30"
          ]
        }
      ]
    }
  ],
  "metals.steel.sheet": [
    {
      "key": "ctype",
      "label": "نوع ورق",
      "options": [
        {
          "label": "سیاه (گرم‌نورد)",
          "match": [
            "سیاه"
          ]
        },
        {
          "label": "اسیدی (پیکل)",
          "match": [
            "اسیدی",
            "اسیدواش",
            "پیکل"
          ]
        },
        {
          "label": "روغنی (سرد)",
          "match": [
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
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "زیر ۱ میل",
          "match": [
            "0.5",
            "0/5",
            "0.7",
            "0/7"
          ]
        },
        {
          "label": "۱ میل",
          "match": [
            "1 میل"
          ]
        },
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
          "label": "۵ میل و بیشتر",
          "match": [
            "5 میل"
          ]
        }
      ]
    },
    {
      "key": "brand",
      "label": "کارخانه / مبدأ",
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
          "label": "فولاد مبارکه",
          "match": [
            "مبارکه"
          ]
        },
        {
          "label": "چین (وارداتی)",
          "match": [
            "چین",
            "چینی"
          ]
        },
        {
          "label": "روسیه (وارداتی)",
          "match": [
            "روسیه",
            "روسی"
          ]
        },
        {
          "label": "ترکیه (وارداتی)",
          "match": [
            "ترک",
            "ترکیه"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.steel.galvanized": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "ساده (بدون رنگ)",
          "match": [
            "گالوانیزه"
          ]
        },
        {
          "label": "رنگی (پیش‌رنگ)",
          "match": [
            "رنگی",
            "ورق رنگی"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۰.۵ میل",
          "match": [
            "0.5",
            "0/5"
          ]
        },
        {
          "label": "۰.۷ میل",
          "match": [
            "0.7",
            "0/7"
          ]
        },
        {
          "label": "۱ میل",
          "match": [
            "1 میل"
          ]
        },
        {
          "label": "۱.۵ میل",
          "match": [
            "1.5",
            "1/5"
          ]
        },
        {
          "label": "۲ میل",
          "match": [
            "2 میل"
          ]
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ",
      "when": {
        "key": "ctype",
        "any": [
          "رنگی (پیش‌رنگ)"
        ]
      },
      "options": [
        {
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "قرمز",
          "match": [
            "قرمز"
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
    }
  ],
  "metals.steel.pipe": [
    {
      "key": "ctype",
      "label": "نوع لوله",
      "options": [
        {
          "label": "مانیسمان (بدون درز)",
          "match": [
            "مانیسمان",
            "مانسمان",
            "seamless"
          ]
        },
        {
          "label": "گوشتدار (ضخیم)",
          "match": [
            "گوشتدار",
            "گوشتی"
          ]
        },
        {
          "label": "درزدار",
          "match": [
            "درزدار",
            "درز دار"
          ]
        },
        {
          "label": "اسپیرال",
          "match": [
            "اسپیرال",
            "اسپایرال"
          ]
        },
        {
          "label": "سفید (گالوانیزه)",
          "match": [
            "سفید"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "hint": "قطر اسمی لوله بر حسب اینچ",
      "options": [
        {
          "label": "½ اینچ",
          "match": [
            "1/2",
            "نیم اینچ"
          ]
        },
        {
          "label": "¾ اینچ",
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
          "label": "۱.۵ اینچ",
          "match": [
            "1.5 اینچ",
            "1/5 اینچ"
          ]
        },
        {
          "label": "۲ اینچ",
          "match": [
            "2 اینچ"
          ]
        },
        {
          "label": "۳ اینچ",
          "match": [
            "3 اینچ"
          ]
        },
        {
          "label": "۴ اینچ",
          "match": [
            "4 اینچ"
          ]
        },
        {
          "label": "۶ اینچ و بزرگ‌تر",
          "match": [
            "6 اینچ",
            "8 اینچ"
          ]
        }
      ]
    },
    {
      "key": "brand",
      "label": "کارخانه",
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
          "label": "فولاد اهواز",
          "match": [
            "اهواز"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.steel.box": [
    {
      "key": "size",
      "label": "سایز",
      "hint": "ابعاد مقطع قوطی (میلی‌متر)",
      "options": [
        {
          "label": "۴۰×۴۰",
          "match": [
            "40x40",
            "40*40",
            "40×40"
          ]
        },
        {
          "label": "۵۰×۵۰",
          "match": [
            "50x50",
            "50*50",
            "50×50"
          ]
        },
        {
          "label": "۶۰×۶۰",
          "match": [
            "60x60",
            "60*60",
            "60×60"
          ]
        },
        {
          "label": "۸۰×۸۰",
          "match": [
            "80x80",
            "80*80",
            "80×80"
          ]
        },
        {
          "label": "۱۰۰×۱۰۰",
          "match": [
            "100x100",
            "100*100",
            "100×100"
          ]
        }
      ]
    },
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "سبک (مبلی / روغنی)",
          "match": [
            "سبک",
            "مبلی"
          ]
        },
        {
          "label": "سنگین (ساختمانی)",
          "match": [
            "سنگین",
            "ساختمانی"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۰.۸ تا ۱.۲۵ میل",
          "match": [
            "0.8",
            "0/8",
            "1.25",
            "1/25"
          ]
        },
        {
          "label": "۱.۵ میل",
          "match": [
            "1.5",
            "1/5"
          ]
        },
        {
          "label": "۲ میل",
          "match": [
            "2 میل"
          ]
        },
        {
          "label": "۲.۵ میل",
          "match": [
            "2.5",
            "2/5"
          ]
        },
        {
          "label": "۳ میل و بیشتر",
          "match": [
            "3 میل"
          ]
        }
      ]
    }
  ],
  "metals.steel.angle": [
    {
      "key": "size",
      "label": "سایز",
      "hint": "شمارهٔ نبشی؛ هر شماره حدود ۱۰ میلی‌متر بال",
      "options": [
        {
          "label": "۲",
          "match": [
            "2"
          ]
        },
        {
          "label": "۳",
          "match": [
            "3"
          ]
        },
        {
          "label": "۴",
          "match": [
            "4"
          ]
        },
        {
          "label": "۵",
          "match": [
            "5"
          ]
        },
        {
          "label": "۶",
          "match": [
            "6"
          ]
        },
        {
          "label": "۸",
          "match": [
            "8"
          ]
        },
        {
          "label": "۱۰",
          "match": [
            "10"
          ]
        }
      ]
    },
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "متساوی‌الاضلاع",
          "match": [
            "متساوی"
          ]
        },
        {
          "label": "نامساوی‌الاضلاع",
          "match": [
            "نامساوی"
          ]
        }
      ]
    }
  ],
  "metals.steel.channel": [
    {
      "key": "size",
      "label": "شماره",
      "hint": "شمارهٔ ناودانی (ارتفاع مقطع بر حسب سانتی‌متر)",
      "options": [
        {
          "label": "۸",
          "match": [
            "8"
          ]
        },
        {
          "label": "۱۰",
          "match": [
            "10"
          ]
        },
        {
          "label": "۱۲",
          "match": [
            "12"
          ]
        },
        {
          "label": "۱۴",
          "match": [
            "14"
          ]
        },
        {
          "label": "۱۶",
          "match": [
            "16"
          ]
        },
        {
          "label": "۲۰",
          "match": [
            "20"
          ]
        },
        {
          "label": "۲۵",
          "match": [
            "25"
          ]
        },
        {
          "label": "۳۰",
          "match": [
            "30"
          ]
        }
      ]
    }
  ],
  "metals.steel.profile": [
    {
      "key": "ctype",
      "label": "نوع پروفیل",
      "options": [
        {
          "label": "ستونی",
          "match": [
            "ستونی"
          ]
        },
        {
          "label": "سبک (مبلی)",
          "match": [
            "سبک",
            "مبلی"
          ]
        },
        {
          "label": "سنگین (ساختمانی)",
          "match": [
            "سنگین",
            "ساختمانی"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "hint": "ابعاد مقطع (میلی‌متر)",
      "options": [
        {
          "label": "۲۰×۲۰",
          "match": [
            "20x20",
            "20*20"
          ]
        },
        {
          "label": "۳۰×۳۰",
          "match": [
            "30x30",
            "30*30"
          ]
        },
        {
          "label": "۴۰×۴۰",
          "match": [
            "40x40",
            "40*40"
          ]
        },
        {
          "label": "۵۰×۵۰",
          "match": [
            "50x50",
            "50*50"
          ]
        }
      ]
    }
  ],
  "metals.steel.mesh": [
    {
      "key": "ctype",
      "label": "نوع توری",
      "options": [
        {
          "label": "پرسی",
          "match": [
            "پرسی"
          ]
        },
        {
          "label": "جوش‌دار",
          "match": [
            "جوش‌دار",
            "جوش دار",
            "جوش"
          ]
        },
        {
          "label": "حصیری",
          "match": [
            "حصیری"
          ]
        },
        {
          "label": "گابیون",
          "match": [
            "گابیون"
          ]
        }
      ]
    }
  ],
  "metals.steel.fence": [
    {
      "key": "ctype",
      "label": "نوع فنس",
      "options": [
        {
          "label": "حصیری",
          "match": [
            "حصیری"
          ]
        },
        {
          "label": "پنلی",
          "match": [
            "پنل",
            "پنلی"
          ]
        },
        {
          "label": "سیمی",
          "match": [
            "سیمی"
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
      "label": "پوشش",
      "options": [
        {
          "label": "گالوانیزه",
          "match": [
            "گالوانیزه"
          ]
        },
        {
          "label": "پلیمر (PVC)",
          "match": [
            "پلیمر",
            "PVC",
            "pvc"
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
      "label": "ارتفاع",
      "options": [
        {
          "label": "۱ متر",
          "match": [
            "1 متر"
          ]
        },
        {
          "label": "۱.۵ متر",
          "match": [
            "1.5",
            "1/5"
          ]
        },
        {
          "label": "۲ متر",
          "match": [
            "2 متر"
          ]
        },
        {
          "label": "۲.۵ متر و بالاتر",
          "match": [
            "2.5",
            "2/5",
            "3 متر"
          ]
        }
      ]
    }
  ],
  "metals.steel.barbed": [
    {
      "key": "ctype",
      "label": "نوع سیم خاردار",
      "options": [
        {
          "label": "خطی",
          "match": [
            "خطی"
          ]
        },
        {
          "label": "حلقوی (کلاف)",
          "match": [
            "حلقوی",
            "کلاف"
          ]
        },
        {
          "label": "سوزنی",
          "match": [
            "سوزنی"
          ]
        },
        {
          "label": "تبری / تیغی",
          "match": [
            "تبری",
            "تیغی",
            "کنسرتینا"
          ]
        }
      ]
    }
  ],
  "metals.steel.ingot": [
    {
      "key": "ctype",
      "label": "نوع شمش",
      "options": [
        {
          "label": "بیلت",
          "match": [
            "بیلت",
            "billet"
          ]
        },
        {
          "label": "بلوم",
          "match": [
            "بلوم",
            "bloom"
          ]
        },
        {
          "label": "اسلب",
          "match": [
            "اسلب",
            "slab"
          ]
        }
      ]
    }
  ],
  "metals.steel.steel": [
    {
      "key": "ctype",
      "label": "نوع فولاد",
      "options": [
        {
          "label": "سازه‌ای (کربنی)",
          "match": [
            "سازه"
          ]
        },
        {
          "label": "آلیاژی",
          "match": [
            "آلیاژی"
          ]
        },
        {
          "label": "ابزار",
          "match": [
            "ابزار"
          ]
        },
        {
          "label": "فنری / بهاره",
          "match": [
            "فنری",
            "بهاره"
          ]
        }
      ]
    },
    {
      "key": "standard",
      "label": "استاندارد",
      "options": [
        {
          "label": "St37",
          "match": [
            "St37",
            "st37",
            "ST37"
          ]
        },
        {
          "label": "St44",
          "match": [
            "St44",
            "st44"
          ]
        },
        {
          "label": "St52",
          "match": [
            "St52",
            "st52"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.stainless": [
    {
      "key": "standard",
      "label": "گرید استیل",
      "options": [
        {
          "label": "۲۰۱",
          "match": [
            "201"
          ]
        },
        {
          "label": "۳۰۴",
          "match": [
            "304"
          ]
        },
        {
          "label": "۳۱۶",
          "match": [
            "316"
          ]
        },
        {
          "label": "۴۳۰",
          "match": [
            "430"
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
          "label": "صنایع غذایی و دارویی",
          "match": [
            "غذایی",
            "دارویی"
          ]
        },
        {
          "label": "آشپزخانه صنعتی و رستوران",
          "match": [
            "رستوران",
            "آشپزخانه"
          ]
        },
        {
          "label": "نما و معماری",
          "match": [
            "نما",
            "معماری"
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
      "label": "ضخامت/قطر اسمی",
      "options": [
        { "label": "نازک (تا ۱ میل)", "match": ["0.5", "1"] },
        { "label": "متوسط (۱ تا ۳)", "match": ["2", "3"] },
        { "label": "ضخیم (بالای ۳)", "match": ["5", "8"] }
      ]
    }
  ],
  "metals.stainless.sheet": [
    {
      "key": "ctype",
      "label": "نوع ورق",
      "options": [
        {
          "label": "آینه‌ای (براق)",
          "match": [
            "آینه‌ای",
            "براق",
            "آینه"
          ]
        },
        {
          "label": "مات (سنباده‌ای)",
          "match": [
            "مات",
            "سنباده"
          ]
        },
        {
          "label": "طرح‌دار",
          "match": [
            "طرح‌دار",
            "طرح دار"
          ]
        },
        {
          "label": "رنگی",
          "match": [
            "رنگی"
          ]
        }
      ]
    },
    {
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۰.۵ میل",
          "match": [
            "0.5",
            "0/5"
          ]
        },
        {
          "label": "۱ میل",
          "match": [
            "1 میل"
          ]
        },
        {
          "label": "۱.۵ میل",
          "match": [
            "1.5",
            "1/5"
          ]
        },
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
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ",
      "when": {
        "key": "ctype",
        "any": [
          "رنگی"
        ]
      },
      "options": [
        {
          "label": "طلایی",
          "match": [
            "طلایی"
          ]
        },
        {
          "label": "مشکی",
          "match": [
            "مشکی"
          ]
        },
        {
          "label": "رزگلد",
          "match": [
            "رزگلد",
            "رز گلد"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.stainless.pipe": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "درزدار",
          "match": [
            "درزدار",
            "درز دار"
          ]
        },
        {
          "label": "بدون درز (مانیسمان)",
          "match": [
            "بدون درز",
            "مانیسمان"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "hint": "قطر اسمی بر حسب اینچ",
      "options": [
        {
          "label": "½ اینچ",
          "match": [
            "1/2",
            "نیم اینچ"
          ]
        },
        {
          "label": "¾ اینچ",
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
          "label": "۱.۵ اینچ",
          "match": [
            "1.5 اینچ",
            "1/5 اینچ"
          ]
        },
        {
          "label": "۲ اینچ",
          "match": [
            "2 اینچ"
          ]
        },
        {
          "label": "۳ اینچ",
          "match": [
            "3 اینچ"
          ]
        },
        {
          "label": "۴ اینچ",
          "match": [
            "4 اینچ"
          ]
        }
      ]
    }
  ],
  "metals.stainless.rebar": [
    {
      "key": "size",
      "label": "سایز",
      "hint": "قطر بر حسب میلی‌متر",
      "options": [
        {
          "label": "۱۰",
          "match": [
            "10"
          ]
        },
        {
          "label": "۱۲",
          "match": [
            "12"
          ]
        },
        {
          "label": "۱۴",
          "match": [
            "14"
          ]
        },
        {
          "label": "۱۶",
          "match": [
            "16"
          ]
        },
        {
          "label": "۱۸",
          "match": [
            "18"
          ]
        },
        {
          "label": "۲۰",
          "match": [
            "20"
          ]
        },
        {
          "label": "۲۲",
          "match": [
            "22"
          ]
        },
        {
          "label": "۲۵",
          "match": [
            "25"
          ]
        }
      ]
    },
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "آجدار",
          "match": [
            "آجدار"
          ]
        },
        {
          "label": "ساده",
          "match": [
            "ساده"
          ]
        }
      ]
    }
  ],
  "metals.stainless.fittings": [
    {
      "key": "ctype",
      "label": "نوع اتصال",
      "options": [
        {
          "label": "زانویی",
          "match": [
            "زانو",
            "زانویی"
          ]
        },
        {
          "label": "سه‌راهی",
          "match": [
            "سه‌راه",
            "سه راه",
            "سه‌راهی"
          ]
        },
        {
          "label": "تبدیل",
          "match": [
            "تبدیل"
          ]
        },
        {
          "label": "فلنج",
          "match": [
            "فلنج"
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
      "hint": "قطر اسمی بر حسب اینچ",
      "options": [
        {
          "label": "½ اینچ",
          "match": [
            "1/2",
            "نیم اینچ"
          ]
        },
        {
          "label": "¾ اینچ",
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
          "label": "۱.۵ اینچ",
          "match": [
            "1.5 اینچ",
            "1/5 اینچ"
          ]
        },
        {
          "label": "۲ اینچ",
          "match": [
            "2 اینچ"
          ]
        },
        {
          "label": "۳ اینچ",
          "match": [
            "3 اینچ"
          ]
        },
        {
          "label": "۴ اینچ",
          "match": [
            "4 اینچ"
          ]
        }
      ]
    }
  ],
  "metals.stainless.profile": [
    {
      "key": "ctype",
      "label": "مقطع",
      "options": [
        {
          "label": "چهارگوش (قوطی)",
          "match": [
            "چهارگوش"
          ]
        },
        {
          "label": "گرد",
          "match": [
            "گرد"
          ]
        },
        {
          "label": "تسمه",
          "match": [
            "تسمه"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "سایز",
      "options": [
        {
          "label": "۴۰×۴۰",
          "match": [
            "40x40",
            "40*40"
          ]
        },
        {
          "label": "۵۰×۵۰",
          "match": [
            "50x50",
            "50*50"
          ]
        },
        {
          "label": "۶۰×۶۰",
          "match": [
            "60x60",
            "60*60"
          ]
        },
        {
          "label": "۸۰×۸۰",
          "match": [
            "80x80",
            "80*80"
          ]
        }
      ]
    }
  ],
  "metals.aluminum": [
    {
      "key": "standard",
      "label": "آلیاژ",
      "options": [
        {
          "label": "۶۰۶۳",
          "match": [
            "6063"
          ]
        },
        {
          "label": "۶۰۶۱",
          "match": [
            "6061"
          ]
        },
        {
          "label": "ADC12 (ریخته‌گری)",
          "match": [
            "ADC12",
            "adc12"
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
          "label": "ساختمان (درب و پنجره)",
          "match": [
            "پنجره",
            "درب",
            "ساختمان"
          ]
        },
        {
          "label": "نما و دکوراسیون",
          "match": [
            "نما",
            "دکوراسیون"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "برق و الکترونیک",
          "match": [
            "برق"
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
        { "label": "ورق/کویل", "match": ["ورق", "کویل"] },
        { "label": "شاخه/میلگرد", "match": ["شاخه", "میلگرد"] },
        { "label": "پروفیل", "match": ["پروفیل"] }
      ]
    }
  ],
  "metals.aluminum.ingot": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "شمش خالص",
          "match": [
            "شمش"
          ]
        },
        {
          "label": "باریکه / بیلت",
          "match": [
            "باریکه",
            "بیلت",
            "billet"
          ]
        },
        {
          "label": "شمش ADC12 (ریخته‌گری)",
          "match": [
            "ADC12",
            "adc12"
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
      "label": "برند / کارخانه",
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
          "label": "آلومینیوم المهدی",
          "match": [
            "المهدی"
          ]
        },
        {
          "label": "آلومینیوم ایران (ایرانالکو)",
          "match": [
            "ایرانالکو",
            "آلومینیوم ایران"
          ]
        },
        {
          "label": "امارات (وارداتی)",
          "match": [
            "امارات",
            "اماراتی"
          ]
        },
        {
          "label": "چین (وارداتی)",
          "match": [
            "چین",
            "چینی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.aluminum.profile": [
    {
      "key": "ctype",
      "label": "نوع پروفیل",
      "options": [
        {
          "label": "درب و پنجره",
          "match": [
            "پنجره",
            "درب"
          ]
        },
        {
          "label": "نما",
          "match": [
            "نما"
          ]
        },
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "شیاردار",
          "match": [
            "شیاردار",
            "شیار دار"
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
      "label": "سطح و پرداخت",
      "options": [
        {
          "label": "آنودایز",
          "match": [
            "آنودایز",
            "آندایز"
          ]
        },
        {
          "label": "رنگ کوره‌ای (پودری)",
          "match": [
            "رنگ کوره",
            "کوره‌ای",
            "پودری"
          ]
        },
        {
          "label": "خام (بدون پرداخت)",
          "match": [
            "خام"
          ]
        }
      ]
    },
    {
      "key": "color",
      "label": "رنگ",
      "options": [
        {
          "label": "نقره‌ای (آلومینیومی)",
          "match": [
            "نقره"
          ]
        },
        {
          "label": "طلایی / شامپاینی",
          "match": [
            "طلایی",
            "شامپاینی"
          ]
        },
        {
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "مشکی / برنزی",
          "match": [
            "مشکی",
            "برنزی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.aluminum.sheet": [
    {
      "key": "ctype",
      "label": "نوع ورق",
      "options": [
        {
          "label": "ساده",
          "match": [
            "ساده"
          ]
        },
        {
          "label": "طرح‌دار (الماس)",
          "match": [
            "طرح‌دار",
            "طرح دار"
          ]
        },
        {
          "label": "رنگی",
          "match": [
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
      "key": "thickness",
      "label": "ضخامت",
      "options": [
        {
          "label": "۰.۵ میل",
          "match": [
            "0.5",
            "0/5"
          ]
        },
        {
          "label": "۱ میل",
          "match": [
            "1 میل"
          ]
        },
        {
          "label": "۱.۵ میل",
          "match": [
            "1.5",
            "1/5"
          ]
        },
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
        }
      ]
    }
  ],
  "metals.aluminum.pipe": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "درزدار",
          "match": [
            "درزدار",
            "درز دار"
          ]
        },
        {
          "label": "بدون درز",
          "match": [
            "بدون درز"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "قطر",
      "hint": "قطر خارجی بر حسب میلی‌متر",
      "options": [
        {
          "label": "۱۶",
          "match": [
            "16"
          ]
        },
        {
          "label": "۲۰",
          "match": [
            "20"
          ]
        },
        {
          "label": "۲۵",
          "match": [
            "25"
          ]
        },
        {
          "label": "۳۲",
          "match": [
            "32"
          ]
        },
        {
          "label": "۴۰",
          "match": [
            "40"
          ]
        },
        {
          "label": "۵۰",
          "match": [
            "50"
          ]
        }
      ]
    }
  ],
  "metals.aluminum.box": [
    {
      "key": "size",
      "label": "سایز",
      "hint": "ابعاد مقطع (میلی‌متر)",
      "options": [
        {
          "label": "۲۰×۲۰",
          "match": [
            "20x20",
            "20*20"
          ]
        },
        {
          "label": "۳۰×۳۰",
          "match": [
            "30x30",
            "30*30"
          ]
        },
        {
          "label": "۴۰×۴۰",
          "match": [
            "40x40",
            "40*40"
          ]
        },
        {
          "label": "۵۰×۵۰",
          "match": [
            "50x50",
            "50*50"
          ]
        },
        {
          "label": "۶۰×۶۰",
          "match": [
            "60x60",
            "60*60"
          ]
        }
      ]
    }
  ],
  "metals.aluminum.angle": [
    {
      "key": "size",
      "label": "سایز",
      "hint": "شمارهٔ نبشی؛ هر شماره حدود ۱۰ میلی‌متر بال",
      "options": [
        {
          "label": "۲",
          "match": [
            "2"
          ]
        },
        {
          "label": "۳",
          "match": [
            "3"
          ]
        },
        {
          "label": "۴",
          "match": [
            "4"
          ]
        },
        {
          "label": "۵",
          "match": [
            "5"
          ]
        }
      ]
    },
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "متساوی‌الاضلاع",
          "match": [
            "متساوی"
          ]
        },
        {
          "label": "نامساوی‌الاضلاع",
          "match": [
            "نامساوی"
          ]
        }
      ]
    }
  ],
  "metals.aluminum.cable": [
    {
      "key": "ctype",
      "label": "نوع هادی",
      "options": [
        {
          "label": "مفتول لخت (هوایی)",
          "match": [
            "مفتول",
            "لخت",
            "هوایی"
          ]
        },
        {
          "label": "کابل روکش‌دار (چندرشته)",
          "match": [
            "روکش",
            "کابل"
          ]
        }
      ]
    },
    {
      "key": "size",
      "label": "سطح مقطع",
      "hint": "سطح مقطع هادی بر حسب میلی‌متر مربع",
      "options": [
        {
          "label": "۲۵",
          "match": [
            "25"
          ]
        },
        {
          "label": "۳۵",
          "match": [
            "35"
          ]
        },
        {
          "label": "۵۰",
          "match": [
            "50"
          ]
        },
        {
          "label": "۷۰",
          "match": [
            "70"
          ]
        },
        {
          "label": "۹۵",
          "match": [
            "95"
          ]
        },
        {
          "label": "۱۲۰",
          "match": [
            "120"
          ]
        },
        {
          "label": "۱۵۰",
          "match": [
            "150"
          ]
        },
        {
          "label": "۲۴۰",
          "match": [
            "240"
          ]
        }
      ]
    }
  ],
  "metals.aluminum.powder": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "پودر فلزی (آلومینیوم)",
          "match": [
            "پودر"
          ]
        },
        {
          "label": "اکسید آلومینیوم (آلومینا)",
          "match": [
            "اکسید",
            "آلومینا"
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
      "label": "دانه‌بندی",
      "hint": "ریزی پودر بر حسب مش",
      "options": [
        {
          "label": "زیر ۱۰۰ مش",
          "match": []
        },
        {
          "label": "۱۰۰ تا ۲۰۰ مش",
          "match": [
            "100",
            "150",
            "200"
          ]
        },
        {
          "label": "۲۰۰ تا ۳۲۵ مش",
          "match": [
            "250",
            "300"
          ]
        },
        {
          "label": "۳۲۵ مش و ریزتر",
          "match": [
            "325"
          ]
        }
      ]
    }
  ],
  "metals.copper": [
    {
      "key": "form",
      "label": "شکل عرضه",
      "options": [
        {
          "label": "شمش / کاتد",
          "match": [
            "شمش",
            "کاتد"
          ]
        },
        {
          "label": "میل و مفتول",
          "match": [
            "میل",
            "مفتول"
          ]
        },
        {
          "label": "ورق و تسمه",
          "match": [
            "ورق",
            "تسمه"
          ]
        },
        {
          "label": "سیم / کلاف",
          "match": [
            "سیم",
            "کلاف"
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
      "label": "خلوص",
      "options": [
        {
          "label": "خالص (۹۹٪+)",
          "match": [
            "99.9",
            "99.99",
            "خالص"
          ]
        },
        {
          "label": "۹۵ تا ۹۹٪",
          "match": [
            "95",
            "96",
            "97",
            "98"
          ]
        },
        {
          "label": "آلیاژی",
          "match": [
            "آلیاژ"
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
      "options": [
        { "label": "صنایع برق/سیم", "match": ["سیم", "برق"] },
        { "label": "تاسیسات/لوله", "match": ["لوله"] },
        { "label": "زرگری/صنایع", "match": ["زرگری"] }
      ]
    }
  ],
  "metals.copper.copper": [
    {
      "key": "ctype",
      "label": "نوع مس",
      "options": [
        {
          "label": "کاتد",
          "match": [
            "کاتد"
          ]
        },
        {
          "label": "ذوبی (شمش)",
          "match": [
            "ذوبی"
          ]
        },
        {
          "label": "مفتول (راد)",
          "match": [
            "مفتول",
            "راد"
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
          "label": "مس ایران (ملی صنایع)",
          "match": [
            "مس ایران",
            "ملی صنایع"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.copper.brass": [
    {
      "key": "ctype",
      "label": "شکل",
      "options": [
        {
          "label": "میل",
          "match": [
            "میل"
          ]
        },
        {
          "label": "چهارپهلو",
          "match": [
            "چهارپهلو"
          ]
        },
        {
          "label": "ورق",
          "match": [
            "ورق"
          ]
        },
        {
          "label": "لوله",
          "match": [
            "لوله"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "شیرآلات و اتصالات",
          "match": [
            "شیرآلات",
            "اتصالات",
            "شیر"
          ]
        },
        {
          "label": "ریخته‌گری",
          "match": [
            "ریخته"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.copper.lead": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "باطری‌سازی",
          "match": [
            "باطری",
            "باتری"
          ]
        },
        {
          "label": "ضد اشعه (رادیولوژی)",
          "match": [
            "ضد اشعه",
            "رادیولوژی",
            "اشعه"
          ]
        },
        {
          "label": "کابل و غلاف",
          "match": [
            "کابل",
            "غلاف"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.copper.nickel": [
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "آبکاری",
          "match": [
            "آبکاری"
          ]
        },
        {
          "label": "آلیاژسازی",
          "match": [
            "آلیاژ"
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
  "metals.ore": [
    {
      "key": "form",
      "label": "نوع ماده",
      "options": [
        {
          "label": "سنگ خام",
          "match": [
            "سنگ"
          ]
        },
        {
          "label": "کنسانتره",
          "match": [
            "کنسانتره"
          ]
        },
        {
          "label": "نرمه / پودر",
          "match": [
            "نرمه",
            "پودر"
          ]
        },
        {
          "label": "گندله",
          "match": [
            "گندله"
          ]
        }
      ]
    },
    {
      "key": "usage",
      "label": "مصرف نهایی",
      "options": [
        {
          "label": "فولادسازی",
          "match": [
            "فولاد"
          ]
        },
        {
          "label": "ذوب و تصفیه",
          "match": [
            "ذوب"
          ]
        },
        {
          "label": "صنایع شیمیایی و رنگ",
          "match": [
            "شیمیایی",
            "رنگ"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "grade",
      "label": "عیار/درجه",
      "options": [
        { "label": "پرعیار", "match": ["پرعیار"] },
        { "label": "معمولی", "match": ["معمولی"] },
        { "label": "کنسانتره", "match": ["کنسانتره"] }
      ]
    },
    {
      "key": "packtype",
      "label": "بستهٔ عمده",
      "options": [
        { "label": "فله/تناژ", "match": ["فله", "تناژ"] },
        { "label": "جامد (کیسه)", "match": ["جامد", "کیسه"] }
      ]
    }
  ],
  "metals.ore.iron": [
    {
      "key": "ctype",
      "label": "نوع سنگ",
      "options": [
        {
          "label": "هماتیت",
          "match": [
            "هماتیت"
          ]
        },
        {
          "label": "مگنتیت",
          "match": [
            "مگنتیت",
            "مگنتیتی"
          ]
        },
        {
          "label": "لیمونیت",
          "match": [
            "لیمونیت"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "grade",
      "label": "عیار آهن",
      "options": [
        {
          "label": "زیر ۵۰٪",
          "match": []
        },
        {
          "label": "۵۰ تا ۵۵٪",
          "match": [
            "52",
            "54"
          ]
        },
        {
          "label": "۵۵ تا ۶۰٪",
          "match": [
            "57",
            "58"
          ]
        },
        {
          "label": "بالای ۶۰٪",
          "match": [
            "60",
            "62"
          ]
        }
      ]
    },
    {
      "key": "brand",
      "label": "معدن / تولیدکننده",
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
          "label": "گل گهر",
          "match": [
            "گل گهر"
          ]
        },
        {
          "label": "چادرملو",
          "match": [
            "چادرملو",
            "چادر ملو"
          ]
        },
        {
          "label": "سنگان",
          "match": [
            "سنگان"
          ]
        },
        {
          "label": "بافق",
          "match": [
            "بافق"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.ore.pellet": [
    {
      "key": "grade",
      "label": "عیار آهن",
      "options": [
        {
          "label": "۶۲ تا ۶۴٪",
          "match": [
            "62",
            "63"
          ]
        },
        {
          "label": "۶۴ تا ۶۵٪",
          "match": [
            "64.5",
            "64/5",
            "64"
          ]
        },
        {
          "label": "بالای ۶۵٪",
          "match": [
            "65.5",
            "65/5",
            "66"
          ]
        }
      ]
    },
    {
      "key": "brand",
      "label": "کارخانه",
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
          "label": "چادرملو",
          "match": [
            "چادرملو",
            "چادر ملو"
          ]
        },
        {
          "label": "گل گهر",
          "match": [
            "گل گهر"
          ]
        },
        {
          "label": "سنگان",
          "match": [
            "سنگان"
          ]
        },
        {
          "label": "زرند ایرانیان",
          "match": [
            "زرند"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.ore.copper": [
    {
      "key": "ctype",
      "label": "نوع سنگ",
      "options": [
        {
          "label": "سولفوره",
          "match": [
            "سولفوره"
          ]
        },
        {
          "label": "اکسیدی",
          "match": [
            "اکسیدی"
          ]
        },
        {
          "label": "مخلوط",
          "match": [
            "مخلوط"
          ]
        }
      ]
    },
    {
      "key": "grade",
      "label": "عیار مس",
      "options": [
        {
          "label": "زیر ۱٪",
          "match": []
        },
        {
          "label": "۱ تا ۲٪",
          "match": [
            "1",
            "2"
          ]
        },
        {
          "label": "بالای ۲٪",
          "match": []
        }
      ]
    }
  ],
  "metals.ore.lead": [
    {
      "key": "ctype",
      "label": "نوع سنگ",
      "options": [
        {
          "label": "گالنا (سولفوره)",
          "match": [
            "گالنا",
            "گالن"
          ]
        },
        {
          "label": "اکسیدی",
          "match": [
            "اکسیدی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "grade",
      "label": "عیار سرب",
      "options": [
        {
          "label": "زیر ۳۰٪",
          "match": []
        },
        {
          "label": "۳۰ تا ۵۰٪",
          "match": []
        },
        {
          "label": "بالای ۵۰٪",
          "match": []
        }
      ]
    }
  ],
  "metals.ore.magnetite": [
    {
      "key": "grade",
      "label": "عیار آهن",
      "options": [
        {
          "label": "زیر ۴۵٪",
          "match": []
        },
        {
          "label": "۴۵ تا ۶۰٪",
          "match": []
        },
        {
          "label": "بالای ۶۰٪",
          "match": []
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "شستشوی زغال (مدیای سنگین)",
          "match": [
            "زغال"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.ore.chrome": [
    {
      "key": "grade",
      "label": "عیار",
      "options": [
        {
          "label": "زیر ۳۵٪",
          "match": []
        },
        {
          "label": "۳۵ تا ۴۰٪",
          "match": [
            "35",
            "38"
          ]
        },
        {
          "label": "۴۰ تا ۴۵٪",
          "match": [
            "40",
            "42",
            "45"
          ]
        },
        {
          "label": "بالای ۴۵٪",
          "match": []
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "فولادسازی (فروآلیاژ)",
          "match": [
            "فولاد"
          ]
        },
        {
          "label": "نسوز",
          "match": [
            "نسوز"
          ]
        },
        {
          "label": "رنگ و دباغی",
          "match": [
            "رنگ",
            "دباغی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.ore.chromite": [
    {
      "key": "form",
      "label": "دانه‌بندی",
      "options": [
        {
          "label": "درشت‌دانه (لامپ)",
          "match": [
            "لامپ",
            "درشت"
          ]
        },
        {
          "label": "ریزدانه (نرمه)",
          "match": [
            "نرمه"
          ]
        },
        {
          "label": "کنسانتره",
          "match": [
            "کنسانتره"
          ]
        }
      ]
    },
    {
      "key": "grade",
      "label": "عیار",
      "options": [
        {
          "label": "زیر ۳۵٪",
          "match": []
        },
        {
          "label": "۳۵ تا ۴۰٪",
          "match": [
            "35",
            "38"
          ]
        },
        {
          "label": "۴۰ تا ۴۵٪",
          "match": [
            "40",
            "42",
            "45"
          ]
        },
        {
          "label": "بالای ۴۵٪",
          "match": []
        }
      ]
    }
  ],
  "metals.ore.manganese": [
    {
      "key": "grade",
      "label": "عیار",
      "options": [
        {
          "label": "زیر ۲۵٪",
          "match": []
        },
        {
          "label": "۲۵ تا ۳۵٪",
          "match": []
        },
        {
          "label": "بالای ۳۵٪",
          "match": []
        }
      ]
    },
    {
      "key": "usage",
      "label": "کاربری",
      "options": [
        {
          "label": "فولادسازی",
          "match": [
            "فولاد"
          ]
        },
        {
          "label": "باتری‌سازی",
          "match": [
            "باتری",
            "باطری"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.scrap": [
    {
      "key": "form",
      "label": "شکل بار",
      "options": [
        {
          "label": "درهم (فله)",
          "match": [
            "درهم"
          ]
        },
        {
          "label": "بالر / پرس‌شده",
          "match": [
            "بالر",
            "باله",
            "پرسی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    },
    {
      "key": "grade",
      "label": "درجهٔ بار",
      "hint": "نسخهٔ تخصصی درجه کیفیت برای ضایعات",
      "options": [
        {
          "label": "سورت‌شده (تفکیک‌شده)",
          "match": [
            "سورت",
            "تفکیک"
          ]
        },
        {
          "label": "مخلوط (درهم)",
          "match": [
            "مخلوط"
          ]
        },
        {
          "label": "آلوده / کم‌کیفیت",
          "match": [
            "آلوده"
          ]
        }
      ]
    },
    {
      "key": "source",
      "label": "منبع ضایعات",
      "options": [
        {
          "label": "صنعتی",
          "match": [
            "صنعتی"
          ]
        },
        {
          "label": "شهری / خانگی",
          "match": [
            "خانگی",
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
      "key": "usage",
      "label": "کاربرد",
      "options": [
        { "label": "ذوب/ریختگی", "match": ["ذوب", "ریختگی"] },
        { "label": "بازیافت/صادر", "match": ["بازیافت", "صادر"] }
      ]
    }
  ],
  "metals.scrap.iron": [
    {
      "key": "ctype",
      "label": "نوع بار",
      "options": [
        {
          "label": "ورق و بدنه",
          "match": [
            "ورق"
          ]
        },
        {
          "label": "میلگرد و مقاطع",
          "match": [
            "میلگرد",
            "تیرآهن",
            "قوطی"
          ]
        },
        {
          "label": "لوله و بشکه",
          "match": [
            "لوله",
            "بشکه"
          ]
        },
        {
          "label": "قطعات صنعتی و موتورخانه",
          "match": [
            "موتورخانه",
            "قطعات"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.scrap.steel": [
    {
      "key": "ctype",
      "label": "نوع بار",
      "options": [
        {
          "label": "ورق",
          "match": [
            "ورق"
          ]
        },
        {
          "label": "مقاطع ساختمانی (تیرآهن و قوطی)",
          "match": [
            "تیرآهن",
            "قوطی",
            "ناودانی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.scrap.copper": [
    {
      "key": "ctype",
      "label": "نوع بار",
      "options": [
        {
          "label": "سیم و کابل",
          "match": [
            "سیم",
            "کابل"
          ]
        },
        {
          "label": "قطعات و ورق",
          "match": [
            "قطعات",
            "ورق"
          ]
        },
        {
          "label": "شمش ذوبی (ضایعات)",
          "match": [
            "شمش"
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
      "label": "عیار",
      "options": [
        {
          "label": "۹۹٪+ (درجه ۱)",
          "match": [
            "99"
          ]
        },
        {
          "label": "۹۵ تا ۹۸٪",
          "match": [
            "95",
            "96",
            "97",
            "98"
          ]
        },
        {
          "label": "مخلوط / ناخالص",
          "match": [
            "مخلوط"
          ]
        }
      ]
    }
  ],
  "metals.scrap.brass": [
    {
      "key": "ctype",
      "label": "نوع بار",
      "options": [
        {
          "label": "سیم و مفتول",
          "match": [
            "سیم",
            "مفتول"
          ]
        },
        {
          "label": "قطعات (سنگین)",
          "match": [
            "قطعه",
            "سنگین"
          ]
        },
        {
          "label": "تراشه",
          "match": [
            "تراشه",
            "خارخار"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.scrap.stainless": [
    {
      "key": "standard",
      "label": "گرید",
      "options": [
        {
          "label": "۳۰۴",
          "match": [
            "304"
          ]
        },
        {
          "label": "۳۱۶",
          "match": [
            "316"
          ]
        },
        {
          "label": "۲۰۱",
          "match": [
            "201"
          ]
        },
        {
          "label": "مخلوط",
          "match": [
            "مخلوط"
          ]
        }
      ]
    },
    {
      "key": "ctype",
      "label": "نوع بار",
      "options": [
        {
          "label": "ورق",
          "match": [
            "ورق"
          ]
        },
        {
          "label": "لوله و پروفیل",
          "match": [
            "لوله",
            "پروفیل"
          ]
        },
        {
          "label": "ظروف و لوازم",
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
  "metals.scrap.nickel": [
    {
      "key": "ctype",
      "label": "نوع بار",
      "options": [
        {
          "label": "خالص",
          "match": [
            "خالص"
          ]
        },
        {
          "label": "آلیاژی",
          "match": [
            "آلیاژ"
          ]
        },
        {
          "label": "ضایعات آبکاری",
          "match": [
            "آبکاری"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.scrap.plastic": [
    {
      "key": "ctype",
      "label": "نوع پلاستیک",
      "options": [
        {
          "label": "پلی‌اتیلن (PE)",
          "match": [
            "پلی اتیلن",
            "پلی‌اتیلن",
            "PE"
          ]
        },
        {
          "label": "پلی‌پروپیلن (PP)",
          "match": [
            "پلی پروپیلن",
            "پلی‌پروپیلن",
            "PP"
          ]
        },
        {
          "label": "ABS",
          "match": [
            "ABS",
            "abs"
          ]
        },
        {
          "label": "پلی‌کربنات",
          "match": [
            "پلی کربنات",
            "پلی‌کربنات"
          ]
        },
        {
          "label": "نایلون",
          "match": [
            "نایلون"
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
      "label": "شکل بار",
      "options": [
        {
          "label": "قطعه و ظروف",
          "match": [
            "قطعه",
            "ظروف"
          ]
        },
        {
          "label": "گرانول (ری‌گرانوله)",
          "match": [
            "گرانول"
          ]
        },
        {
          "label": "فیلم و نایلون",
          "match": [
            "فیلم"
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
          "label": "شفاف",
          "match": [
            "شفاف"
          ]
        },
        {
          "label": "سفید",
          "match": [
            "سفید"
          ]
        },
        {
          "label": "رنگی",
          "match": [
            "رنگی"
          ]
        },
        {
          "label": "مشکی",
          "match": [
            "مشکی"
          ]
        },
        {
          "label": "مخلوط",
          "match": [
            "مخلوط"
          ]
        }
      ]
    }
  ],
  "metals.scrap.pet": [
    {
      "key": "form",
      "label": "شکل بار",
      "options": [
        {
          "label": "زنده (بطری)",
          "match": [
            "زنده"
          ]
        },
        {
          "label": "پرسی (باله)",
          "match": [
            "پرسی"
          ]
        },
        {
          "label": "فلک (شسته‌شده)",
          "match": [
            "فلک"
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
          "label": "شفاف (بی‌رنگ)",
          "match": [
            "شفاف"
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
          "label": "مخلوط",
          "match": [
            "مخلوط"
          ]
        }
      ]
    }
  ],
  "metals.scrap.paper": [
    {
      "key": "ctype",
      "label": "نوع کاغذ",
      "options": [
        {
          "label": "پوشال (مخلوط)",
          "match": [
            "پوشال"
          ]
        },
        {
          "label": "سفید اداری",
          "match": [
            "سفید",
            "دفتری"
          ]
        },
        {
          "label": "کتاب و مجله",
          "match": [
            "کتاب",
            "مجله"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.scrap.carton": [
    {
      "key": "ctype",
      "label": "نوع کارتن",
      "options": [
        {
          "label": "موزی (OCC)",
          "match": [
            "موزی"
          ]
        },
        {
          "label": "سه‌لایه",
          "match": [
            "سه لایه",
            "سه‌لایه"
          ]
        },
        {
          "label": "پنج‌لایه",
          "match": [
            "پنج لایه",
            "پنج‌لایه"
          ]
        },
        {
          "label": "درهم",
          "match": [
            "درهم"
          ]
        }
      ]
    }
  ],
  "metals.scrap.glass": [
    {
      "key": "ctype",
      "label": "نوع شیشه",
      "options": [
        {
          "label": "درهم (شکسته / کالت)",
          "match": [
            "درهم",
            "شکسته"
          ]
        },
        {
          "label": "مسطح (ساختمانی)",
          "match": [
            "مسطح",
            "ساختمانی"
          ]
        },
        {
          "label": "بطری",
          "match": [
            "بطری"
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
          "label": "شفاف",
          "match": [
            "شفاف"
          ]
        },
        {
          "label": "سبز",
          "match": [
            "سبز"
          ]
        },
        {
          "label": "قهوه‌ای",
          "match": [
            "قهوه‌ای"
          ]
        },
        {
          "label": "مخلوط",
          "match": [
            "مخلوط"
          ]
        }
      ]
    }
  ],
  "metals.scrap.rubber": [
    {
      "key": "ctype",
      "label": "نوع لاستیک",
      "options": [
        {
          "label": "تایر مستعمل",
          "match": [
            "تایر",
            "لاستیک"
          ]
        },
        {
          "label": "لوله داخلی (تیوب)",
          "match": [
            "تیوب",
            "داخلی"
          ]
        },
        {
          "label": "گرانول لاستیک",
          "match": [
            "گرانول"
          ]
        },
        {
          "label": "ضایعات صنعتی",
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
  "metals.scrap.e-waste": [
    {
      "key": "ctype",
      "label": "نوع",
      "options": [
        {
          "label": "برد الکترونیکی",
          "match": [
            "برد"
          ]
        },
        {
          "label": "موبایل و تلفن",
          "match": [
            "موبایل",
            "تلفن"
          ]
        },
        {
          "label": "کامپیوتر و لپ‌تاپ",
          "match": [
            "کامپیوتر",
            "لپ‌تاپ",
            "لپ تاپ"
          ]
        },
        {
          "label": "لوازم خانگی",
          "match": [
            "خانگی",
            "لوازم"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.scrap.battery": [
    {
      "key": "ctype",
      "label": "نوع باطری",
      "options": [
        {
          "label": "سربی (اسیدی)",
          "match": [
            "سربی",
            "اسیدی"
          ]
        },
        {
          "label": "لیتیومی",
          "match": [
            "لیتیوم",
            "لیتیومی"
          ]
        },
        {
          "label": "خشک (قلیایی)",
          "match": [
            "خشک",
            "قلیایی"
          ]
        },
        {
          "label": "سایر",
          "match": []
        }
      ]
    }
  ],
  "metals.scrap.faucet": [
    {
      "key": "material",
      "label": "جنس",
      "options": [
        {
          "label": "برنجی",
          "match": [
            "برنجی",
            "برنج"
          ]
        },
        {
          "label": "برنزی / مسی",
          "match": [
            "برنزی",
            "مس"
          ]
        },
        {
          "label": "مخلوط فلزات",
          "match": [
            "مخلوط",
            "درهم"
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
