/**
 * حذف واترمارک طرح نو پاسکال (v6 — ۰۱-۰۱ شب): بازسازی با وارون‌سازی
 * ترکیب آلفا، نه درون‌یابیِ محو («خطوط شیشه‌ای» که مالک دید).
 *
 * تمپلیت (a،c) هر دو طرح از ۲۰+۲ نمونهٔ واقعی «کور» ساخته شده (بدون اصل
 * تمیز): زمینهٔ هر نمونه از حلقهٔ دور مهر برآورد می‌شود، بعد برازش مقاومِ
 * I = a·c + (1−a)·B روی ۲۰ نمونه — چون جوهر ثابت است، (a،c) مستقل از
 * زمینه درمی‌آید و وارون‌سازی، زمینهٔ «واقعیِ زیر واترمارک» را بازمی‌گرداند
 * (همان کیفیتی که کد پایتون قدیمی می‌داد).
 *
 * زنجیرهٔ حذف (کالیبره — ncc حروف ۰٫۷–۰٫۹۲ → ≤۰٫۱۵):
 *   ۱) وارون‌سازی مرکب با تمپلیت طرح (پیل + حروف + فلش با هم)
 *   ۲) پاس دوم حروف: سنجش جوهرِ جامانده با میانهٔ ۵x۵ (ضد-خط‌ریز) → LSQ
 *      ناحیه‌ای روی پیکسل‌های حروف → تا ۳ پاس (اگر ریزتراز زیرپیکسلی
 *      تمپلیت جوهر جامانده باشد پاک می‌شود)
 *   ۳) پاس پیل (فقط طرح A): گامِ روشنیِ لبهٔ پیل روی «خروجی» سنجیده می‌شود
 *      (نمونهٔ ۳px بیرون/۲px داخل — پیکسل واقعی تصویر، نه برآورد) → اگر
 *      جوهر پیل مانده باشد (α نمونه‌ای ۰٫۴۵–۰٫۷ است) با r·W پاک می‌شود؛
 *      تا ۲ تکرار
 *   ۴) دینویز تطبیقی-باند: تقویت نویز وارون‌سازی ۱/(1−a) است (تا ×۵ روی
 *      هستهٔ حروف) — σ هر باندِ آلفا متناسب با تقویتش (کروما ۱٫۵x)
 *
 * مقیاس: اگر det در مقیاس s باشد (det.w ≠ ۱۱۱)، همهٔ نقشه‌ها با areaResize
 * به مقیاس نمونه می‌شوند. خارج از پشتیبان هیچ پیکسلی دست نمی‌خورد.
 */

import { areaResize } from './pascal-wm-core';
import {
  V6_TEMPLATE_W, V6_TEMPLATE_H, V6_PAD_X, V6_PAD_Y,
  RAW_A, RAW_B, type V6Maps,
} from './pascal-template-v6';

const TW = V6_TEMPLATE_W;
const TH = V6_TEMPLATE_H;
const INK_THRESHOLD = 0.03;
/** حداقل جوهرِ حروف برای پاس دوم (کالیبره: زیرش نویز است) */
const LETTERS_R_MIN = 0.05;
const LETTERS_R_MAX = 0.6;
const LETTERS_MAX_ITERS = 3;
/** آستانهٔ اجرای پاس پیل (|گامِ باقی‌ماندهٔ α|) */
const PILL_R_MIN = 0.06;
const PILL_MAX_ITERS = 2;
const PILL_C_GRAY = 250.0;
/** باندهای دینویز: [حدپایین آلفا، σ لوما] (کروما ۱٫۵x) */
const DENOISE_BANDS: Array<[number, number]> = [
  [0.03, 0.6], [0.35, 1.0], [0.55, 1.6], [0.70, 2.6], [0.85, 3.2],
];

let cachedA: V6Maps | null = null;
let cachedB: V6Maps | null = null;

function f32(b64: string): Float32Array {
  return new Float32Array(Buffer.from(b64, 'base64').buffer, 0, Buffer.from(b64, 'base64').length / 4);
}

function u8(b64: string): Float32Array {
  return Float32Array.from(new Uint8Array(Buffer.from(b64, 'base64')));
}

/** نقشه‌های طرح (A=پیل، B=متن وارون) — کش ماژول. */
export function loadV6Maps(variant: 'A' | 'B'): V6Maps {
  if (variant === 'A' && cachedA) return cachedA;
  if (variant === 'B' && cachedB) return cachedB;
  const raw = variant === 'A' ? RAW_A : RAW_B;
  const maps: V6Maps = {
    a: f32(raw.a),
    cR: f32(raw.cR),
    cG: f32(raw.cG),
    cB: f32(raw.cB),
  };
  if (variant === 'A') {
    maps.letters = u8(raw.letters!);
    maps.lettersD = u8(raw.lettersD!);
    maps.pill = u8(raw.pill!);
    maps.pillW = f32(raw.pillW!);
    maps.probes = f32(raw.probes!);
  }
  if (variant === 'A') cachedA = maps;
  else cachedB = maps;
  return maps;
}

// ─── ابزارهای پنجره ──────────────────────────────────────────────────────────
/** بلور گاوسی جداشدنی روی نقشهٔ دوبعدی float کوچک (بدون sharp — سریع). */
function blur2D(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const ksize = radius * 2 + 1;
  const k = new Float32Array(ksize);
  let ksum = 0;
  for (let i = 0; i < ksize; i++) {
    const t = (i - radius) / sigma;
    k[i] = Math.exp(-0.5 * t * t);
    ksum += k[i];
  }
  for (let i = 0; i < ksize; i++) k[i] /= ksum;
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = 0; i < ksize; i++) {
        const xx = Math.min(w - 1, Math.max(0, x + i - radius));
        s += k[i] * src[row + xx];
      }
      tmp[row + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = 0; i < ksize; i++) {
        const yy = Math.min(h - 1, Math.max(0, y + i - radius));
        s += k[i] * tmp[yy * w + x];
      }
      out[y * w + x] = s;
    }
  }
  return out;
}

/** میانهٔ ۵x۵ روی نقشهٔ gray پنجره (برای سنجش جوهر جاماندهٔ خط‌ریز). */
function median5(src: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const win = new Float32Array(25);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy));
        for (let dx = -2; dx <= 2; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x + dx));
          win[n++] = src[yy * w + xx];
        }
      }
      // مرتب‌سازی درجی ۲۵ عضوی — سریع و بدون تخصیص
      for (let i = 1; i < 25; i++) {
        const v = win[i];
        let j = i - 1;
        while (j >= 0 && win[j] > v) { win[j + 1] = win[j]; j--; }
        win[j + 1] = v;
      }
      out[y * w + x] = win[12];
    }
  }
  return out;
}

/** RGB→YCrCb (BT.601) روی پنجره — خروجی سه نقشهٔ h×w. */
function toYCrCb(win: Float32Array, w: number, h: number): [Float32Array, Float32Array, Float32Array] {
  const n = w * h;
  const Y = new Float32Array(n), Cr = new Float32Array(n), Cb = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = win[i * 3], g = win[i * 3 + 1], b = win[i * 3 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    Y[i] = y;
    Cr[i] = (r - y) * 0.713 + 128;
    Cb[i] = (b - y) * 0.564 + 128;
  }
  return [Y, Cr, Cb];
}

function fromYCrCb(Y: Float32Array, Cr: Float32Array, Cb: Float32Array, n: number): Float32Array {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = Y[i], cr = Cr[i] - 128, cb = Cb[i] - 128;
    out[i * 3] = y + 1.403 * cr;             // R
    out[i * 3 + 1] = y - 0.714 * cr - 0.344 * cb; // G
    out[i * 3 + 2] = y + 1.773 * cb;         // B
  }
  return out;
}

export interface GreenBox { x1: number; y1: number; x2: number; y2: number }

/**
 * حذف واترمارک طرح نو درجا روی RGB — پنجرهٔ det ± (pad مقیاس‌شده).
 * فقط پیکسل‌های پشتیبان تمپلیت تغییر می‌کنند. هرگز استثنا نمی‌اندازد؛
 * خروجی: باکس مؤثر یا null (نامناسب — فراخواننده مسیر جایگزین می‌رود).
 */
export function removeGreenWatermarkRgb(
  rgb: Uint8Array, w: number, h: number,
  det: { x: number; y: number; w: number; h: number },
  variant: 'A' | 'B',
): GreenBox | null {
  const maps = loadV6Maps(variant);
  // مقیاس پنجره: قالب ۱۴۷x۶۳ → پنجرهٔ تصویر؛ پدها هم‌ نسبت
  const scale = det.w / 111;
  const px = Math.max(2, Math.round(V6_PAD_X * scale));
  const py = Math.max(1, Math.round(V6_PAD_Y * scale));
  let x1 = det.x - px;
  let y1 = det.y - py;
  let x2 = det.x + det.w + px;
  let y2 = det.y + det.h + py;
  if (x2 - x1 < 16 || y2 - y1 < 8) return null;
  x1 = Math.max(0, x1); y1 = Math.max(0, y1);
  x2 = Math.min(w, x2); y2 = Math.min(h, y2);
  if (x2 <= x1 || y2 <= y1) return null;
  const bw = x2 - x1;
  const bh = y2 - y1;

  // ── نمونهٔ نقشه‌ها به مقیاس پنجره ──
  const winScale = bw / TW;
  let a: Float32Array, cR: Float32Array, cG: Float32Array, cB: Float32Array;
  let letters: Float32Array | null, lettersD: Float32Array | null;
  let pill: Float32Array | null, pillW: Float32Array | null, probes: Float32Array | null;
  if (Math.abs(scale - 1) < 0.02) {
    a = maps.a; cR = maps.cR; cG = maps.cG; cB = maps.cB;
    letters = maps.letters ?? null; lettersD = maps.lettersD ?? null;
    pill = maps.pill ?? null; pillW = maps.pillW ?? null; probes = maps.probes ?? null;
    if (bh !== TH || bw !== TW) return null; // نباید رخ دهد (scale≈۱ ولی ارتفاع عجیب)
  } else {
    a = areaResize(maps.a, TW, TH, bw, bh);
    cR = areaResize(maps.cR, TW, TH, bw, bh);
    cG = areaResize(maps.cG, TW, TH, bw, bh);
    cB = areaResize(maps.cB, TW, TH, bw, bh);
    const bin = (m: Float32Array | undefined): Float32Array | null => {
      if (!m) return null;
      const r = areaResize(m, TW, TH, bw, bh);
      const o = new Float32Array(r.length);
      for (let i = 0; i < r.length; i++) o[i] = r[i] > 0.5 ? 1 : 0;
      return o;
    };
    letters = bin(maps.letters);
    lettersD = bin(maps.lettersD);
    pill = bin(maps.pill);
    pillW = maps.pillW ? areaResize(maps.pillW, TW, TH, bw, bh) : null;
    probes = maps.probes ?? null; // مختصات قالب — با scale جابه‌جا می‌شوند (پایین)
  }

  // ── پنجرهٔ کاری float (RGB درهم) ──
  const cur = new Float32Array(bw * bh * 3);
  for (let j = 0; j < bh; j++) {
    const ro = ((y1 + j) * w + x1) * 3;
    for (let i = 0; i < bw * 3; i++) cur[j * bw * 3 + i] = rgb[ro + i];
  }
  const n = bw * bh;
  const mm = new Uint8Array(n);
  for (let i = 0; i < n; i++) mm[i] = a[i] > INK_THRESHOLD ? 1 : 0;

  // ── ۱) وارون‌سازی مرکب ──
  const inv = (src: Float32Array, alpha: Float32Array, gain: number): void => {
    for (let i = 0; i < n; i++) {
      const ga = Math.max(-0.6, Math.min(0.95, alpha[i] * gain));
      const den = Math.max(1 - ga, 0.10);
      src[i * 3] = (src[i * 3] - ga * cR[i]) / den;
      src[i * 3 + 1] = (src[i * 3 + 1] - ga * cG[i]) / den;
      src[i * 3 + 2] = (src[i * 3 + 2] - ga * cB[i]) / den;
    }
  };
  inv(cur, a, 1.0);

  // ── ۲) پاس دوم حروف (سنجش میانه‌ای LSQ) ──
  const grayOf = (buf: Float32Array): Float32Array => {
    const g = new Float32Array(n);
    for (let i = 0; i < n; i++) g[i] = (buf[i * 3] + buf[i * 3 + 1] + buf[i * 3 + 2]) / 3;
    return g;
  };
  const cg = new Float32Array(n);
  for (let i = 0; i < n; i++) cg[i] = (cR[i] + cG[i] + cB[i]) / 3;
  for (let it = 0; it < LETTERS_MAX_ITERS; it++) {
    const gray = grayOf(cur);
    const med = median5(gray, bw, bh);
    let num = 0;
    let den = 0;
    let cnt = 0;
    for (let i = 0; i < n; i++) {
      if (!letters || !letters[i]) continue;
      const inkEff = a[i] * (cg[i] - med[i]);
      if (Math.abs(inkEff) <= 15) continue;
      const resid = gray[i] - med[i];
      num += resid * inkEff;
      den += inkEff * inkEff;
      cnt++;
    }
    if (cnt < 20 || den < 1e-9) break;
    const r = Math.max(-0.1, Math.min(LETTERS_R_MAX, num / den));
    if (r < LETTERS_R_MIN) break;
    const gain = r;
    const nxt = new Float32Array(cur.length);
    nxt.set(cur);
    for (let i = 0; i < n; i++) {
      if (!lettersD || !lettersD[i]) continue;
      const ga = Math.max(-0.6, Math.min(0.95, a[i] * gain));
      const den2 = Math.max(1 - ga, 0.10);
      nxt[i * 3] = (cur[i * 3] - ga * cR[i]) / den2;
      nxt[i * 3 + 1] = (cur[i * 3 + 1] - ga * cG[i]) / den2;
      nxt[i * 3 + 2] = (cur[i * 3 + 2] - ga * cB[i]) / den2;
    }
    cur.set(nxt);
  }

  // ── ۳) پاس پیل (طرح A): گام لبه روی خروجی → r·W ──
  if (variant === 'A' && probes && pillW && pill && probes.length >= 32) {
    for (let it = 0; it < PILL_MAX_ITERS; it++) {
      const gray = grayOf(cur);
      const rs: number[] = [];
      for (let p = 0; p + 3 < probes.length; p += 4) {
        const tx = probes[p] * winScale, ty = probes[p + 1] * winScale;
        const nx = probes[p + 2], ny = probes[p + 3];
        const jo = Math.round(ty - ny * 3 * winScale);
        const io = Math.round(tx - nx * 3 * winScale);
        const ji = Math.round(ty + ny * 2 * winScale);
        const ii = Math.round(tx + nx * 2 * winScale);
        if (jo < 0 || io < 0 || io >= bw || ji < 0 || ii < 0 || ii >= bw || jo >= bh || ji >= bh) continue;
        const bOut = gray[jo * bw + io];
        const bIn = gray[ji * bw + ii];
        if (Math.abs(PILL_C_GRAY - bOut) < 30 * winScale) continue;
        const rE = (bIn - bOut) / (PILL_C_GRAY - bOut);
        if (rE > -0.6 && rE < 0.6) rs.push(rE);
      }
      if (rs.length < 8) break;
      rs.sort((x, y) => x - y);
      const rFix = Math.max(-0.5, Math.min(0.5, rs[rs.length >> 1]));
      if (Math.abs(rFix) < PILL_R_MIN) break;
      const nxt = new Float32Array(cur.length);
      nxt.set(cur);
      for (let i = 0; i < n; i++) {
        const rMap = rFix * pillW[i];
        if (Math.abs(rMap) <= 0.02) continue;
        const gaa = Math.max(-0.5, Math.min(0.5, rMap));
        const den3 = Math.max(1 - gaa, 0.10);
        nxt[i * 3] = (cur[i * 3] - gaa * 250) / den3;
        nxt[i * 3 + 1] = (cur[i * 3 + 1] - gaa * 250) / den3;
        nxt[i * 3 + 2] = (cur[i * 3 + 2] - gaa * 250) / den3;
        mm[i] = 1;
      }
      cur.set(nxt);
    }
  }

  // ── ۴) دینویز تطبیقی-باند (Y/Cr/Cb) ──
  const [Y, Cr, Cb] = toYCrCb(cur, bw, bh);
  for (const [lo, sig] of DENOISE_BANDS) {
    const hi = DENOISE_BANDS.find(([l2]) => l2 > lo)?.[0] ?? 1.01;
    let any = false;
    for (let i = 0; i < n; i++) {
      if (mm[i] && a[i] > lo && a[i] <= hi) { any = true; break; }
    }
    if (!any) continue;
    const yb = blur2D(Y, bw, bh, sig);
    const crb = blur2D(Cr, bw, bh, sig * 1.5);
    const cbb = blur2D(Cb, bw, bh, sig * 1.5);
    for (let i = 0; i < n; i++) {
      if (mm[i] && a[i] > lo && a[i] <= hi) {
        Y[i] = yb[i];
        Cr[i] = crb[i];
        Cb[i] = cbb[i];
      }
    }
  }
  const out = fromYCrCb(Y, Cr, Cb, n);

  // ── نوشتن با ماسک mm + clip ──
  for (let j = 0; j < bh; j++) {
    const ro = ((y1 + j) * w + x1) * 3;
    const wo = j * bw * 3;
    for (let i = 0; i < bw; i++) {
      if (!mm[j * bw + i]) continue;
      for (let c = 0; c < 3; c++) {
        const v = out[(j * bw + i) * 3 + c];
        rgb[ro + i * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
      }
    }
  }
  return { x1, y1, x2, y2 };
}
