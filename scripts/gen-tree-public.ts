/**
 * مولد درخت عمومی v2 از تاکسونومی محلی (۲۳-۱۲) — خروجی /tmp/pf-tree-v3.json
 * برای موک‌بک‌اند تست E2E صفحهٔ لیست با اتریبیوت‌های ساده‌شده.
 * اجرا (داخل megan-back): JWT_SECRET=... npx ts-node --transpile-only ../../scripts/gen-tree-public.ts
 */
import { writeFileSync } from 'node:fs';
import {
  TAXONOMY_V2_ROOTS,
  nodeAttrs,
  flattenTaxonomy,
  type TaxonomyNode,
  type TaxonomyAttr,
} from '../src/admin/ads-report/taxonomy-v2';

const COUNTS: Record<string, number> = {
  'agri.fruit.pear': 640,
  'agri.fruit.apple': 950,
  'agri.fruit.peach': 520,
};

const publicAttr = (a: TaxonomyAttr) => ({
  key: a.key,
  label: a.label,
  ...(a.group ? { group: a.group } : {}),
  ...(a.type && a.type !== 'select' ? { type: a.type } : {}),
  ...(a.unit ? { unit: a.unit } : {}),
  ...(a.strict ? { strict: true } : {}),
  ...(a.filter ? { filter: true } : {}),
  ...(a.hint ? { hint: a.hint } : {}),
  ...(a.when ? { when: a.when } : {}),
  ...(a.bands?.length ? { bands: a.bands.map((b) => ({ label: b.label })) } : {}),
  options: a.options.map((o) => ({ label: o.label, ...(o.when ? { when: o.when } : {}) })),
});

const build = (n: TaxonomyNode): any => ({
  key: n.key,
  name: n.name,
  count: COUNTS[n.key] ?? Math.floor(Math.random() * 200),
  ...(n.icon ? { icon: n.icon } : {}),
  ...(n.example ? { example: n.example } : {}),
  ...(n.attrs?.length || nodeAttrs(n).length ? { attrs: nodeAttrs(n).map(publicAttr) } : {}),
  ...(n.children?.length ? { children: n.children.map(build) } : {}),
});

const roots = TAXONOMY_V2_ROOTS.map(build);
const total = flattenTaxonomy().length;
writeFileSync(
  '/tmp/pf-tree-v3.json',
  JSON.stringify({ totalProducts: 12000, mapped: 12000, unmapped: 0, total, roots }),
);
console.log(`tree written: ${roots.length} roots, ${total} nodes`);
