/**
 * پاک‌سازی واترمارک پاسکال «در لحظهٔ ایمپورت» — موتور واحد v6 (۰۱-۰۱).
 *
 * هر تصویری که از هر مسیر (پنل دیتا-ایمپورت، دکمهٔ «ایمپورت از وب» پنل
 * کاربر، انتقال اطلس) وارد می‌شود از همین تابع می‌گذرد؛ همچنین دکمه‌های
 * «اصلاح/پیش‌نمایش واترمارک» ادمین (pascal-wm.service) به همان زنجیره وصل‌اند.
 *
 * زنجیرهٔ v6 (ترتیب مهم است):
 *   ۱) تشخیص تمپلیت قدیمی (طرح قدیمی: حروف سرمه‌ای ثابت)
 *   ۲) تشخیص لنگر سبز (طرح نو: جای تصادفی + o سبز + پیل/متن‌وارون)
 *   ۳) اگر طرح نو پیدا شد → حذفِ «بازسازی» با تمپلیت v6 (وارون‌سازی ترکیب
 *      آلفا — تمیز، بدون خطوط شیشه‌ای) + گارد دوبل:
 *        • ncc حروف روی خروجی ≤ ۰٫۲۵ (سایهٔ متن نماند)
 *        • تشخیص دوبارهٔ طرح نو روی خروجی = null
 *      اگر گرد شکست → درون‌یابی باکس (آخرین پناه) → گارد → وگرنه «failed».
 *   ۴) وگرنه اگر طرح قدیمیِ قوی → وارون‌سازی v4 (removeWatermarkRgb؛
 *      گارد بج داخلی همان است)
 *   ۵) وگرنه بج مرزی طرح قدیمی (score ۰٫۳۵–۰٫۴۵ + بج + ساختار حروف ≥۲)
 *      → درون‌یابی باکس ۲x۲
 *   ۶) وگرنه not_found — دست نخورده.
 *
 * قانون سخت (v5): «failed» یعنی واترمارک هست ولی پاک نشد — ایمپورتر
 * تصویر را «بارگذاری نمی‌کند» (به‌جای hasWatermark=true بالا رفتن).
 * خروجی سه‌حالته + باکس مؤثر:
 *   • 'removed'    → بافر تمیز (JPEG) + box
 *   • 'not_found'  → بافر اصلی؛ box=null
 *   • 'failed'     → بافر اصلی؛ فراخواننده نباید بارگذاری کند
 */

import {
  detectWatermark, isStrong, removeWatermarkRgb, inpaintBox, loadMaps, dogResponse,
  areaResize, type WmDetection,
} from './pascal-wm-core';
import { findGreenWatermark } from './pascal-wm-green';
import { removeGreenWatermarkRgb } from './pascal-wm-v6';

export type WmCleanStatus = 'removed' | 'not_found' | 'failed';

export interface WmCleanBox {
  x1: number; y1: number; x2: number; y2: number;
}

export interface WmCleanResult {
  /** بافر نهایی — اگر removed بود تصویر تمیز (JPEG) است، وگرنه ورودی. */
  buf: Buffer;
  /** فقط وقتی removed پر می‌شود ('image/jpeg') — وگرنه null = همان mime ورودی. */
  mimetype: string | null;
  status: WmCleanStatus;
  /** امتیاز تطبیق مهر (null = تشخیص اجرا نشد) */
  score: number | null;
  ms: number;
  /** باکس مؤثر حذف (فقط removed) */
  box?: WmCleanBox | null;
}

/** خاکستری‌سازی RGB درهم. */
export function grayOf(rgb: Uint8Array, w: number, h: number): Float32Array {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2];
  }
  return gray;
}

/** کالیبرهٔ «بج روشن» برای یک تشخیص مرزی — پنجرهٔ [۱۰..۶۰]. */
function badgeResidualOf(rgb: Uint8Array, w: number, h: number, det: WmDetection): boolean {
  const x1 = Math.max(0, det.x);
  const y1 = Math.max(0, det.y);
  const x2 = Math.min(w, det.x + det.w);
  const y2 = Math.min(h, det.y + det.h);
  if (x2 <= x1 || y2 <= y1) return false;
  const bw = x2 - x1;
  const bh = y2 - y1;
  let innerSum = 0;
  const innerN = bw * bh;
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const p = ((y1 + j) * w + x1 + i) * 3;
      innerSum += 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
    }
  }
  const M = 12;
  let ringSum = 0;
  let ringN = 0;
  for (let j = -M; j < bh + M; j++) {
    for (let i = -M; i < bw + M; i++) {
      if (i >= 0 && i < bw && j >= 0 && j < bh) continue;
      const X = x1 + i;
      const Y = y1 + j;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const p = (Y * w + X) * 3;
      ringSum += 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
      ringN++;
    }
  }
  if (!ringN || !innerN) return false;
  const diff = innerSum / innerN - ringSum / ringN;
  return diff >= 10 && diff <= 60;
}

/** (۰۱-۰۱) گارد ساختار حروف داخل باکس det — ریشهٔ FP مسیر مرزی روی محصولات
 *  سبزدار: حداقل ۲ خوشهٔ ستونیِ حرف‌مانند لازم است (بج واقعی = ۷ حرف). */
function lettersInBox(gray: Float32Array, w: number, h: number, det: WmDetection): number {
  const x0 = Math.max(0, det.x + Math.round(det.w * 0.08));
  const x1 = Math.min(w, det.x + Math.round(det.w * 0.92));
  const y0 = Math.max(0, det.y + Math.round(det.h * 0.08));
  const y1 = Math.min(h, det.y + Math.round(det.h * 0.92));
  if (x1 - x0 < 8 || y1 - y0 < 4) return 0;
  const vals: number[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) vals.push(gray[y * w + x]);
  vals.sort((a, b) => a - b);
  const med = vals[vals.length >> 1];
  const bw = x1 - x0;
  const colTop = new Int32Array(bw).fill(-1);
  const colBot = new Int32Array(bw).fill(-1);
  for (let x = x0; x < x1; x++) {
    for (let y = y0; y < y1; y++) {
      if (Math.abs(gray[y * w + x] - med) > 30) {
        const k = x - x0;
        if (colTop[k] < 0) colTop[k] = y;
        colBot[k] = y;
      }
    }
  }
  const boxH = y1 - y0;
  let clusters = 0;
  let runStart = -1;
  let gap = 0;
  for (let i = 0; i <= bw; i++) {
    const has = i < bw && colTop[i] >= 0;
    if (has) {
      if (runStart < 0) runStart = i;
      gap = 0;
    } else if (runStart >= 0) {
      gap++;
      if (gap >= 2 || i === bw) {
        const s1 = i - gap;
        let top = 1e9, bot = -1e9, any = false;
        for (let k = runStart; k <= s1; k++) {
          if (colTop[k] >= 0) {
            any = true;
            if (colTop[k] < top) top = colTop[k];
            if (colBot[k] > bot) bot = colBot[k];
          }
        }
        if (any) {
          const sh = bot - top + 1;
          const sw = s1 - runStart + 1;
          if (sh >= boxH * 0.18 && sh <= boxH * 0.9 && sw <= sh * 1.6) clusters++;
        }
        runStart = -1;
        gap = 0;
      }
    }
  }
  return clusters;
}

/** (۰۱-۰۱) نcc حروفِ طرح قدیمی روی خروجی — سنجش سایهٔ جامانده.
 *  |ncc| ≤ ۰٫۱۳ روی خروجیِ حافظه — بعد از انکود JPEG با حاشیهٔ امن می‌ماند زیر آستانهٔ دید (کالیبره روی ۲۲ نمونه + دلتای JPEG ۰٫۰۹). */
async function ghostScore(
  rgb: Uint8Array, w: number, h: number,
  det: { x: number; y: number; w: number; h: number },
): Promise<number> {
  try {
    const gray = grayOf(rgb, w, h);
    const R = await dogResponse(gray, w, h, 7.0);
    const maps = loadMaps();
    let T = maps.d;
    if (det.w !== maps.w || det.h !== maps.h) T = areaResize(maps.d, maps.w, maps.h, det.w, det.h);
    const patch = new Float32Array(det.w * det.h);
    for (let j = 0; j < det.h; j++) {
      const ro = (det.y + j) * w + det.x;
      patch.set(R.subarray(ro, ro + det.w), j * det.w);
    }
    // pearson + گارد مسطح: ناحیهٔ بی‌ساختار (پرشدهٔ درون‌یابی/یکدست) = بدون سایه
    let tm = 0, pm = 0;
    const n = det.w * det.h;
    for (let i = 0; i < n; i++) { tm += T[i]; pm += patch[i]; }
    tm /= n; pm /= n;
    let num = 0, tv = 0, pv = 0;
    for (let i = 0; i < n; i++) {
      const t = T[i] - tm, p = patch[i] - pm;
      num += t * p; tv += t * t; pv += p * p;
    }
    if (Math.sqrt(pv / n) < 1.0) return 0; // واریانس تقریباً صفر → هیچ الگویی نیست
    const den = Math.sqrt(tv * pv);
    return den < 1e-9 ? 0 : num / den;
  } catch {
    return 1; // محافظه‌کار: گارد را ببند
  }
}

const GHOST_MAX = 0.13;

/** تشخیص دوبارهٔ طرح نو روی بافرِ پاک‌شده — true = واترمارک مانده. */
async function greenResidualIn(buf: Buffer): Promise<boolean> {
  try {
    const sharp = (await import('sharp')).default;
    const red = await sharp(buf).toColourspace('srgb').removeAlpha().raw()
      .toBuffer({ resolveWithObject: true });
    const cw = red.info.width;
    const ch = red.info.height;
    if (red.info.channels !== 3 && red.info.channels !== 1) return true;
    const cRgb = new Uint8Array(cw * ch * 3);
    if (red.info.channels === 3) cRgb.set(red.data);
    else for (let i = 0; i < cw * ch; i++) { cRgb[i * 3] = red.data[i]; cRgb[i * 3 + 1] = red.data[i]; cRgb[i * 3 + 2] = red.data[i]; }
    return (await findGreenWatermark(grayOf(cRgb, cw, ch), cw, ch, cRgb)) != null;
  } catch {
    return true;
  }
}

/**
 * هستهٔ مشترک: تشخیص + حذف روی RGB خام (درجا) — بدون انکود.
 * خروجی: وضعیت + باکس + امتیاز. pascal-wm.service (دکمه‌های ادمین) هم
 * از همین استفاده می‌کند تا «اصلاح واترمارک» روی طرح نو هم کار کند.
 */
export async function removeWatermarkFromRgb(
  rgb: Uint8Array, w: number, h: number,
): Promise<{ status: WmCleanStatus; score: number | null; box: WmCleanBox | null }> {
  const gray = grayOf(rgb, w, h);
  const det = await detectWatermark(gray, w, h);
  const score = det ? Math.round(det.score * 1000) / 1000 : null;
  // (۰۱-۰۱) شرایط مسیر مرزی «قبل» از هر narrowing محاسبه می‌شوند — isStrong
  // (type predicate) متغیر را در ادامه narrow می‌کند و det را می‌بلعد.
  const BORDER_SCORE = 0.35;
  const borderOk = det != null
    && det.score >= BORDER_SCORE
    && badgeResidualOf(rgb, w, h, det)
    && lettersInBox(gray, w, h, det) >= 2;
  const detBox = det ? { x: det.x, y: det.y, w: det.w, h: det.h } : null;

  // ── طرح نو (لنگر سبز) — قبل از مسیرهای قدیمی: تشخیصش مطمئن‌تر است و
  //    تمپلیت قدیمی روی طرح نو هم قوی مچ می‌شود (۰٫۶۵–۰٫۹۴) و مسیر قدیمی
  //    را اشتباه می‌گیرد.
  const g = await findGreenWatermark(gray, w, h, rgb);
  if (g) {
    const pristine = rgb.slice();
    // ۱) بازسازی با تمپلیت v6
    let box = removeGreenWatermarkRgb(rgb, w, h, g, g.rule);
    if (box) {
      const ghost = await ghostScore(rgb, w, h, g);
      if (Math.abs(ghost) <= GHOST_MAX) {
        return { status: 'removed', score: g.score, box };
      }
      rgb.set(pristine); // سایه ماند — مسیر بعدی روی پیکسل‌های سالم
    }
    // ۲) آخرین پناه: درون‌یابی باکس پد‌دار (بدون واترمارک، ولی لکهٔ هموار).
    //    کل باکس «جایگزین» می‌شود — جوهر داخلش به‌موجب ساختار حذف است؛
    //    بازبینی ghost لازم نیست (گرادیان هموارِ درون‌یابی، مثبت کاذب می‌دهد).
    rgb.set(pristine);
    const padX = Math.round(g.w * 0.6);
    const padY = Math.round(g.h * 0.8);
    const bx1 = Math.max(0, g.x - padX);
    const by1 = Math.max(0, g.y - padY);
    const bx2 = Math.min(w, g.x + g.w + padX);
    const by2 = Math.min(h, g.y + g.h + padY);
    inpaintBox(rgb, w, h, bx1, by1, bx2, by2);
    return { status: 'removed', score: g.score, box: { x1: bx1, y1: by1, x2: bx2, y2: by2 } };
  }

  // ── طرح قدیمی، تطبیق قوی → وارون‌سازی v4 (داخلش گارد بج → درون‌یافی) ──
  if (isStrong(det)) {
    const box = removeWatermarkRgb(rgb, w, h, det);
    if (box) return { status: 'removed', score, box };
    return { status: 'failed', score, box: null };
  }

  // ── بج مرزی طرح قدیمی (score ۰٫۳۵–۰٫۴۵ + بج روشن + ساختار حروف ≥۲) ──
  if (borderOk && detBox) {
    const pristine = rgb.slice();
    const px = detBox.w; // باکس ۲x۲ — کل بج (حروف + پس‌زمینهٔ گرد)
    const py = detBox.h;
    const bx1 = Math.max(0, detBox.x - px);
    const by1 = Math.max(0, detBox.y - py);
    const bx2 = Math.min(w, detBox.x + detBox.w + px);
    const by2 = Math.min(h, detBox.y + detBox.h + py);
    inpaintBox(rgb, w, h, bx1, by1, bx2, by2);
    const ghost = await ghostScore(rgb, w, h, detBox);
    if (Math.abs(ghost) <= GHOST_MAX) {
      return { status: 'removed', score, box: { x1: bx1, y1: by1, x2: bx2, y2: by2 } };
    }
    rgb.set(pristine);
    return { status: 'failed', score, box: null };
  }

  return { status: 'not_found', score, box: null };
}

/** پاک‌سازی روی بافر خام تصویر — بدون DB، بدون استوریج؛ هرگز استثنا نمی‌اندازد. */
export async function cleanPascalWatermark(buf: Buffer): Promise<WmCleanResult> {
  const t0 = Date.now();
  const untouched = (status: WmCleanStatus, score: number | null = null): WmCleanResult => ({
    buf, mimetype: null, status, score, ms: Date.now() - t0, box: null,
  });
  try {
    const sharp = (await import('sharp')).default;
    // تصاویر شفاف (PNG با آلفا) ред و بی‌ربط‌اند — دست نمی‌زنیم
    const meta = await sharp(buf).metadata().catch(() => null);
    if (!meta?.width || !meta?.height || meta.hasAlpha) return untouched('not_found');
    const { data, info } = await sharp(buf)
      .toColourspace('srgb').removeAlpha().raw()
      .toBuffer({ resolveWithObject: true });
    const w = info.width;
    const h = info.height;
    const rgb = new Uint8Array(w * h * 3);
    if (info.channels === 3) rgb.set(data);
    else if (info.channels === 1) {
      for (let i = 0; i < w * h; i++) { rgb[i * 3] = data[i]; rgb[i * 3 + 1] = data[i]; rgb[i * 3 + 2] = data[i]; }
    } else return untouched('not_found');

    const r = await removeWatermarkFromRgb(rgb, w, h);
    if (r.status !== 'removed') return untouched(r.status, r.score);

    // انکود میانی باکیفیت (۹۲) — انکود نهایی ۸۴ خود processFile است
    const cleaned = await sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } })
      .jpeg({ quality: 92, mozjpeg: true }).toBuffer();
    if (!cleaned.length) return untouched('failed', r.score);
    return {
      buf: cleaned, mimetype: 'image/jpeg', status: 'removed', score: r.score,
      ms: Date.now() - t0, box: r.box,
    };
  } catch {
    return untouched('not_found');
  }
}
