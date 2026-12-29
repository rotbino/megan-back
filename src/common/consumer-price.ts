/**
 * (۳۰-۱۲ — الهام سلام‌تامین) اقتصاد واحد مصرف‌کننده — منطق واحد سود خریدار.
 *
 * مدل داده (همهٔ فیلدهای اختیاری — آگهی‌های قدیمی/ایمپورتی ندارند):
 *  • minSalePrice        قیمت عمدهٔ هر واحد فروش (تومان) — ۰ = تماس بگیرید
 *  • consumerUnitAmount  هر واحد عمده چند واحد مصرف دارد (جعبهٔ ۱۲ عددی → 12)
 *  • consumerUnit        واحد مصرف (عدد/کیلوگرم/گرم/لیتر/…)
 *  • consumerPrice       «قیمت مصرف‌کننده» — قیمت خردهٔ هر واحد مصرف
 *  • profitPercent       denorm حاشیه سود خریدار (٪ رند) — با هر تغییر
 *                        قیمت/قیمت مصرف‌کننده تازه می‌شود؛ فیلتر سود همین است
 *
 * سود خریدار = (قیمت مصرف − قیمت عمده بر واحد مصرف) ÷ قیمت عمده بر واحد مصرف
 * مثال: جعبه ۱۲ عددی ۳۲۴٬۰۰۰ تومان (هر عدد عمده ۲۷٬۰۰۰)، قیمت مصرف ۴۰٬۰۰۰
 * ⇒ سود ≈ ۴۸٪.
 */

export interface TieredDiscount {
  /** آستانهٔ مقدار خرید به واحد عمده (از این مقدار به بالا) */
  min: number;
  /** درصد تخفیف از کف قیمت (۱ تا ۹۰) */
  percent: number;
}

/**
 * حاشیه سود خریدار (٪ رند) — null یعنی داده ناکافی:
 * قیمت عمده ۰/اعلام‌نشده، تعداد در بسته نامعتبر یا قیمت مصرف اعلام‌نشده.
 * منفی هم ممکن است (فروشنده زیر قیمت خرده فروخته) — همان‌طور نگه داشته
 * می‌شود؛ صادقانه‌تر از دروغ‌گوییِ «بدون سود» است.
 */
export function computeProfitPercent(
  minSalePrice: number,
  consumerPrice: number | null | undefined,
  consumerUnitAmount: number | null | undefined,
): number | null {
  if (!minSalePrice || minSalePrice <= 0) return null;
  if (!consumerPrice || consumerPrice <= 0) return null;
  if (!consumerUnitAmount || consumerUnitAmount <= 0) return null;
  const perConsumer = minSalePrice / consumerUnitAmount;
  if (perConsumer <= 0) return null;
  return Math.round(((consumerPrice - perConsumer) / perConsumer) * 100);
}

/** پله‌های تخفیف پاک‌شده — مرتب بر اساس min صعودی، min یکتا، سقف ۴ پله.
 *  ورودی خراب (غیرعددی/منفی) دور ریخته می‌شود؛ خالی ⇒ null (بدون تخفیف). */
export function normalizeTiers(
  tiers: Array<{ min: number; percent: number }> | null | undefined,
): TieredDiscount[] | null {
  if (!Array.isArray(tiers) || tiers.length === 0) return null;
  const byMin = new Map<number, number>();
  for (const t of tiers) {
    if (!t || !Number.isFinite(t.min) || !Number.isFinite(t.percent)) continue;
    const min = Math.floor(t.min);
    const percent = Math.floor(t.percent);
    if (min < 1 || percent < 1 || percent > 90) continue;
    // min تکراری → بزرگ‌ترین درصد می‌ماند
    byMin.set(min, Math.max(byMin.get(min) ?? 0, percent));
  }
  const list = [...byMin.entries()]
    .map(([min, percent]) => ({ min, percent }))
    .sort((a, b) => a.min - b.min)
    .slice(0, 4);
  return list.length > 0 ? list : null;
}

/** پلهٔ برخورده برای مقدار خرید داده‌شده — بزرگ‌ترین min ≤ qty؛ null = بدون تخفیف */
export function tierFor(
  tiers: TieredDiscount[] | null | undefined,
  qty: number,
): TieredDiscount | null {
  if (!tiers || tiers.length === 0 || !Number.isFinite(qty)) return null;
  let hit: TieredDiscount | null = null;
  for (const t of tiers) if (t.min <= qty && (!hit || t.min > hit.min)) hit = t;
  return hit;
}
