/**
 * Sanity check: taxonomy-v2 + universal/branch attrs — after today's edits.
 * Only structural checks (no DB). Runs against the tsc-compiled JS copy.
 *   npx tsc src/admin/ads-report/taxonomy-v2.ts --outDir /tmp/tax-junk ...
 *   node scripts/taxonomy-sanity.mjs
 */
const { TAXONOMY_V2_ROOTS, flattenTaxonomy, effectiveAttrs } = require('/tmp/tax-junk/taxonomy-v2.js');

const leaves = flattenTaxonomy(TAXONOMY_V2_ROOTS);
console.log('leaves:', leaves.length);

let universalBrand = 0;
let brandList = 0;
const problems = [];
for (const leaf of leaves) {
  const attrs = effectiveAttrs(leaf.key);
  for (const a of attrs) {
    if (a.key === 'grade') {
      for (const o of a.options) {
        if (String(o.label).includes('لوکس') || String(o.label).includes('سوپر')) {
          problems.push(`grade lux at ${leaf.key}: ${o.label}`);
        }
      }
    }
    if (a.key === 'brand') {
      const labels = a.options.map((o) => o.label);
      if (labels.includes('برند ایرانی') || labels.includes('برند خارجی')) {
        problems.push(`brand meta at ${leaf.key}`);
      }
      if (!labels.includes('بدون برند') && !labels.includes('بدون برند (فله)')) {
        problems.push(`brand without none-option at ${leaf.key}: ${labels.join('|')}`);
      }
      if (labels.length === 2) universalBrand++;
      else brandList++;
    }
  }
}
console.log('leaves with universal brand (بدون برند+سایر):', universalBrand);
console.log('leaves with brand list:', brandList);
console.log('problems:', problems.length ? problems.slice(0, 10) : 'none');

const rice = leaves.find((n) => n.key === 'agri.grain.rice');
if (rice) {
  const brand = (rice.attrs || []).find((a) => a.key === 'brand');
  if (brand) {
    const withWhen = brand.options.filter((o) => o.when);
    console.log('rice brand options:', brand.options.length, '| with when:', withWhen.length);
  }
}
console.log('DONE');
