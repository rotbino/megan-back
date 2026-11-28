/**
 * ─── نگاشت اتریبیوت‌های تاکسونومی v2 (۲۹-۱۱) — نقطهٔ تجمیع ────────────────
 *
 * فایل‌های شاخه‌ای (agri.ts، food.ts، …) اتریبیوت‌های «تکمیلی» گره‌ها را
 * نگه می‌دارند — جدا از تعریف‌های درون‌خطی taxonomy-v2.ts (که عمداً سر جای
 * خودشان ماندند). تجمیع:
 *  • اتریبیوت‌های یونیورسال به ۱۵ ریشه می‌چسبند (قانون کلی — خواستهٔ مالک)؛
 *  • هر شاخه فقط برای گره‌های خودش تعریف دارد؛
 *  • nodeAttrs(n) در taxonomy-v2: [...درون‌خطی, ...نگاشت] را می‌دهد و
 *    ارث‌بری/effectiveAttrs بقیه را انجام می‌دهد.
 *
 * برای افزودن اتریبیوت به یک شاخه، فایل همان شاخه را پر کن — این index
 * دست‌نخورده می‌ماند.
 */

import type { TaxonomyAttr } from '../taxonomy-v2';
import { TAXONOMY_UNIVERSAL_ATTRS, TAXONOMY_ROOT_KEYS } from './universal';
import { AGRI_ATTRS } from './agri';
import { LIVESTOCK_ATTRS } from './livestock';
import { FOOD_ATTRS } from './food';
import { INPUTS_ATTRS } from './inputs';
import { MACHINERY_ATTRS } from './machinery';
import { TOOLS_ATTRS } from './tools';
import { PACKAGING_ATTRS } from './packaging';
import { CONSTRUCTION_ATTRS } from './construction';
import { METALS_ATTRS } from './metals';
import { CHEMICALS_ATTRS } from './chemicals';
import { AUTOMOTIVE_ATTRS } from './automotive';
import { APPAREL_ATTRS } from './apparel';
import { HOME_ATTRS } from './home';
import { HEALTH_ATTRS } from './health';
import { SPORTS_ATTRS } from './sports';

/** کلید گره → اتریبیوت‌های تکمیلی (تجمیع ۱۵ شاخه) */
export const TAXONOMY_ATTRS_V2: Record<string, TaxonomyAttr[]> = {
  // یونیورسال‌ها روی ریشه‌ها — همهٔ برگ‌ها به‌ارث می‌برند
  ...Object.fromEntries(TAXONOMY_ROOT_KEYS.map((k) => [k, TAXONOMY_UNIVERSAL_ATTRS])),
  ...AGRI_ATTRS,
  ...LIVESTOCK_ATTRS,
  ...FOOD_ATTRS,
  ...INPUTS_ATTRS,
  ...MACHINERY_ATTRS,
  ...TOOLS_ATTRS,
  ...PACKAGING_ATTRS,
  ...CONSTRUCTION_ATTRS,
  ...METALS_ATTRS,
  ...CHEMICALS_ATTRS,
  ...AUTOMOTIVE_ATTRS,
  ...APPAREL_ATTRS,
  ...HOME_ATTRS,
  ...HEALTH_ATTRS,
  ...SPORTS_ATTRS,
};
