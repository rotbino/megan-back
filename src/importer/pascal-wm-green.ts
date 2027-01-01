/**
 * تشخیص واترمارک «لنگرِ سبز» (v5 — ۰۱-۰۱) + پورت TS تمپلیت‌های v6.
 *
 * ریشه: پاسکال از دی/آذر طرح واترمارک را عوض کرد — دیگر بجِ ثابتِ پایین-راست
 * نیست؛ «buskool» با o سبز، در «جای تصادفی» (بالا-وسط، بالا-راست، وسط،
 * پایین-چپ…) و در دو حالت چاپ می‌شود: بج/پیل سفید نیمه‌شفاف با حروف تیره، یا
 * متن سفید با دور خط تیره. تمپلیت طلایی قدیمی (حروف سرمه‌ای روی بج پایین-راست)
 * روی این طرح فقط score ۰٫۲–۰٫۴ می‌گیرد و جعبه‌اش روی نویز می‌نشیند →
 * not_found → واترمارک خام بالا می‌رود (گزارش مالک ۰۱-۰۱).
 *
 * امضای پایدار طرح نو در هر دو حالت: «o سبز» — چند پیکسل اشباع سبز که جای
 * دقیق واترمارک را می‌دهد (در همهٔ نمونه‌های گریختهٔ واقعی تأیید شد). این ماژول
 * دور هر لکهٔ سبز، تمپلیت را فقط در «پنجرهٔ پیشینی» می‌سنجد (o در ~۷۵٪ عرض و
 * ~۵۵٪ ارتفاع کلمه) و با دو قاعدهٔ کالیبره تصمیم می‌گیرد (۲۶ تصویر زندهٔ
 * واترمارک‌دار پاسکال + ۳۰ تصویر تمیز سبزدار — گوجه/کاهو/سویا/برنج…):
 *
 *   قاعدهٔ A (بج/پیل — هم‌قطب):  ncc ≥ ۰٫۵۵ + حلقهٔ روشنِ دور لکه ≥ ۰٫۴۰
 *     — واترمارک‌های واقعی: ncc ۰٫۶۵–۰٫۹۴، حلقهٔ روشن ۰٫۶۱–۱٫۰
 *     — تمیزهای سبزدار: ncc ≤ ۰٫۳۹ (حتی با حلقهٔ روشن ۰٫۹۸)
 *   قاعدهٔ B (متن کم‌نور/دورخط — وارون‌قطب): ncc منفی ≤ −۰٫۴۷
 *     — دو نمونهٔ واقعیِ چالشی: −۰٫۶۱ و −۰٫۵۳ (متن سفیدِ دورخط‌دار دقیقاً
 *       وارونِ تمپلیت حروف سرمه‌ای است)؛ بدترین تمیز: −۰٫۴۴
 *
 * آستانه‌ها با حاشیهٔ امن انتخاب شده‌اند؛ جعبهٔ خروجی = جعبهٔ قلهٔ NCC.
 * بدون DI؛ هرگز استثنا نمی‌اندازد (خطا = null = گریختن از تشخیص، نه شکستن
 * ایمپورت).
 */

import { loadMaps, dogResponse, areaResize } from './pascal-wm-core';

// ─── تنظیمات (کالیبره روی ۵۶ تصویر واقعی) ───────────────────────────────────
/** حداقل/حداکثر پیکسل سبزِ یک لکهٔ o (زیرِ این = نویز فشرده‌سازی) */
const BLOB_MIN_N = 6;
const BLOB_MAX_DIM = 48;
/** حداکثر لکهٔ ارزیابی‌شونده (o واقعی ≤ ~۴۰px؛ اجسام سبز بزرگ‌ترند) */
const BLOB_MAX_N = 400;
const BLOB_MAX_EVAL = 16;
/** قاعدهٔ A — بج روشن: NCC مثبت + حلقهٔ روشن */
const NCC_POS = 0.55;
const RING_BRIGHT = 0.4;
/** قاعدهٔ B — متن وارون: NCC منفی (فقط لکه‌های درشت‌تر) */
const NCC_NEG = -0.47;
const NEG_MIN_N = 9;
/** مرزهای جعبهٔ منطقی واترمارک (نسبت به ابعاد تصویر) */
const BOX_WMIN = 0.05, BOX_WMAX = 0.5;
const BOX_HMIN = 0.008, BOX_HMAX = 0.15;
const BOX_RATIO_MIN = 1.8, BOX_RATIO_MAX = 8;

// ─── ابزارهای عددی ──────────────────────────────────────────────────────────
function stdOf(m: Float32Array, n: number): number {
  let s = 0;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    s += m[i];
    s2 += m[i] * m[i];
  }
  return Math.sqrt(Math.max(0, s2 / n - (s / n) * (s / n)));
}

function pearson(T: Float32Array, P: Float32Array, n: number): number {
  let st = 0;
  let sp = 0;
  let st2 = 0;
  let sp2 = 0;
  let stp = 0;
  for (let i = 0; i < n; i++) {
    st += T[i];
    sp += P[i];
    st2 += T[i] * T[i];
    sp2 += P[i] * P[i];
    stp += T[i] * P[i];
  }
  const cov = stp / n - (st / n) * (sp / n);
  const tt = Math.sqrt(Math.max(1e-12, st2 / n - (st / n) ** 2));
  const pp = Math.sqrt(Math.max(1e-12, sp2 / n - (sp / n) ** 2));
  return cov / (tt * pp);
}

// ─── ۱) لکه‌های سبز ─────────────────────────────────────────────────────────
export interface GreenBlob {
  x: number; y: number; w: number; h: number; n: number; cx: number; cy: number;
  /** روشنیِ حلقهٔ دور لکه — فقط بعد از مرحلهٔ اولویت‌دهی پر می‌شود */
  ring?: number;
}

/** ماسک سبزِ اشباع — o باسکول در همهٔ نمونه‌های واقعی با این آستانه‌ها پیدا شد. */
export function greenAnchors(rgb: Uint8Array, w: number, h: number): GreenBlob[] {
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgb[i * 3];
    const g = rgb[i * 3 + 1];
    const b = rgb[i * 3 + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    if (g > 40 && g >= r * 1.15 && g > b * 1.05 && mx > 0 && (mx - mn) / mx > 0.18) mask[i] = 1;
  }
  const seen = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  const out: GreenBlob[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    let head = 0;
    let tail = 0;
    q[tail++] = i;
    seen[i] = 1;
    let minX = w, minY = h, maxX = 0, maxY = 0, n = 0;
    while (head < tail) {
      const p = q[head++];
      const x = p % w;
      const y = (p - x) / w;
      n++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; q[tail++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; q[tail++] = p + 1; }
      if (y > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; q[tail++] = p - w; }
      if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; q[tail++] = p + w; }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (n < BLOB_MIN_N) continue;
    if (bw > BLOB_MAX_DIM || bh > BLOB_MAX_DIM) continue;
    if (n / (bw * bh) < 0.22) continue; // توپُر بودن
    if (bw / bh > 3.2 || bh / bw > 3.2) continue; // تقریباً مربع (یک o)
    out.push({ x: minX, y: minY, w: bw, h: bh, n, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 });
  }
  return out;
}

// ─── ۲) حلقهٔ دور لکه — روشنیِ پیل/دورخط ────────────────────────────────────
/** کسر پیکسل‌های روشن (lum≥۱۶۰) در حلقهٔ dil-پیکسلی دور جعبهٔ لکه. */
function ringBrightFrac(gray: Float32Array, w: number, h: number, a: GreenBlob, dil = 3): number {
  const x0 = Math.max(0, a.x - dil);
  const y0 = Math.max(0, a.y - dil);
  const x1 = Math.min(w, a.x + a.w + dil);
  const y1 = Math.min(h, a.y + a.h + dil);
  let n = 0;
  let bright = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) continue;
      n++;
      if (gray[y * w + x] >= 160) bright++;
    }
  }
  return n ? bright / n : 0;
}

// ─── ۳) جستجوی تمپلیت فقط در پنجرهٔ پیشینی ──────────────────────────────────
interface LocalNccResult {
  pos: number; posBox: { x: number; y: number; w: number; h: number } | null;
  neg: number; negBox: { x: number; y: number; w: number; h: number } | null;
}

/** جستجوی تمپلیت فقط در پنجرهٔ پیشینی — o در ~۷۵٪ عرض/۵۵٪ ارتفاع کلمه؛
 *  هم قلهٔ مثبت (بج) و هم قلهٔ منفی (متن وارون) برمی‌گردد. */
function localNCC(
  R: Float32Array, w: number, h: number,
  a: GreenBlob, dMap: Float32Array, tw0: number, th0: number,
): LocalNccResult {
  const res: LocalNccResult = { pos: -2, posBox: null, neg: 2, negBox: null };
  const SCALES = [0.5, 0.55, 0.62, 0.7, 0.78, 0.85, 0.92, 1.0, 1.08, 1.15, 1.25, 1.35, 1.5, 1.65];
  for (const s of SCALES) {
    const tw = Math.round(tw0 * s);
    const th = Math.round(th0 * s);
    if (tw < 40 || w < tw + 2 || h < th + 2) continue;
    const T = areaResize(dMap, tw0, th0, tw, th);
    if (stdOf(T, T.length) < 0.003) continue;
    const xs0 = Math.round(a.cx - 0.95 * tw);
    const xs1 = Math.round(a.cx - 0.55 * tw);
    const ys0 = Math.round(a.cy - 0.8 * th);
    const ys1 = Math.round(a.cy - 0.3 * th);
    for (let y = ys0; y <= ys1; y++) {
      if (y < 0 || y + th > h) continue;
      for (let x = xs0; x <= xs1; x++) {
        if (x < 0 || x + tw > w) continue;
        const patch = new Float32Array(tw * th);
        for (let j = 0; j < th; j++) {
          const ro = (y + j) * w + x;
          patch.set(R.subarray(ro, ro + tw), j * tw);
        }
        if (stdOf(patch, patch.length) < 1.0) continue;
        const sc = pearson(T, patch, tw * th);
        if (sc > res.pos) { res.pos = sc; res.posBox = { x, y, w: tw, h: th }; }
        if (sc < res.neg) { res.neg = sc; res.negBox = { x, y, w: tw, h: th }; }
      }
    }
  }
  return res;
}

function boxSane(box: { w: number; h: number } | null, w: number, h: number): boolean {
  if (!box) return false;
  if (box.w < w * BOX_WMIN || box.w > w * BOX_WMAX) return false;
  if (box.h < h * BOX_HMIN || box.h > h * BOX_HMAX) return false;
  const r = box.w / box.h;
  return r >= BOX_RATIO_MIN && r <= BOX_RATIO_MAX;
}

// ─── ۴) درِ اصلی ────────────────────────────────────────────────────────────
export interface GreenDetection {
  x: number; y: number; w: number; h: number; score: number; rule: 'A' | 'B';
}

/**
 * تشخیص واترمارک طرح نو با لنگر سبز. پاس DoG فقط وقتی محاسبه می‌شود که
 * لکهٔ سبزِ کاندید وجود داشته باشد (هزینه روی تصاویر بی‌سبز = صفر).
 * خروجی: جعبهٔ واترمارک + قاعدهٔ پذیرش (A=پیل، B=متن وارون)، یا null.
 */
export async function findGreenWatermark(
  gray: Float32Array, w: number, h: number, rgb: Uint8Array,
): Promise<GreenDetection | null> {
  let anchors = greenAnchors(rgb, w, h);
  if (!anchors.length) return null;
  // o واقعی کوچک است؛ اجسام سبز بزرگ (میوه/سبزی) با سقفِ n کنار می‌روند.
  // اولویت ارزیابی (تجربهٔ کالیبراسیون): حلقهٔ روشن = امضای پیل — لکه‌های
  // بی‌حلقه (نویز/برگ) بعد از اون‌ها؛ در هر دسته، کوچک‌ها (اندازهٔ o) اول.
  // بدون این مرتب‌سازی، لکهٔ واقعیِ n=26 پشت ۸ نقطهٔ نویزِ n=6 گم می‌شد.
  anchors = anchors
    .filter((a) => a.n <= BLOB_MAX_N)
    .map((a) => ({ a, ring: ringBrightFrac(gray, w, h, a) }))
    // صرفه‌جویی سرعت: لکه‌ای که هیچ قاعده‌ای نمی‌پذیرد (A حلقهٔ روشن می‌خواهد،
    // B می‌خواهد n≥۹) اصلاً NCC نمی‌شود — نویزِ n<۹ بی‌حلقه حذف می‌شود
    .filter((p) => p.ring >= RING_BRIGHT || p.a.n >= NEG_MIN_N)
    .sort((p, q) =>
      (p.ring >= RING_BRIGHT ? 0 : 1) - (q.ring >= RING_BRIGHT ? 0 : 1) || p.a.n - q.a.n)
    .slice(0, BLOB_MAX_EVAL)
    .map((p) => ({ ...p.a, ring: p.ring }));
  if (!anchors.length) return null;
  const maps = loadMaps();
  const R = await dogResponse(gray, w, h, 7.0);
  let best: GreenDetection | null = null;
  let bestAbs = 0;
  for (const a of anchors) {
    const nc = localNCC(R, w, h, a, maps.d, maps.w, maps.h);
    // قاعدهٔ A — بج روشنِ هم‌قطب
    if (nc.pos >= NCC_POS && nc.posBox && (a.ring ?? 0) >= RING_BRIGHT && boxSane(nc.posBox, w, h)) {
      const abs = nc.pos;
      if (!best || abs > bestAbs) {
        best = { ...nc.posBox, score: Math.round(nc.pos * 1000) / 1000, rule: 'A' };
        bestAbs = abs;
      }
      // پذیرش مطمئن — جستجوی بقیهٔ لکه‌ها فقط وقت می‌سوزاند (تصاویر سبزدار)
      if (nc.pos >= 0.75) break;
      continue;
    }
    // قاعدهٔ B — متن وارون‌قطب (کم‌نور/دورخط‌دار)
    if (a.n >= NEG_MIN_N && nc.neg <= NCC_NEG && nc.negBox && boxSane(nc.negBox, w, h)) {
      const abs = -nc.neg;
      if (!best || abs > bestAbs) {
        best = { ...nc.negBox, score: Math.round(nc.neg * 1000) / 1000, rule: 'B' };
        bestAbs = abs;
      }
    }
  }
  return best;
}
