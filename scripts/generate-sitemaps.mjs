// iMach — مولد سایت‌مپ استاتیک کالاها + فروشندگان (کرون روزانه)
// اجرا: cd /var/www/megan-back && node scripts/generate-sitemaps.mjs
import { PrismaClient } from '@prisma/client';
import { v2KeyForBuskol } from '../dist/common/taxonomy.js';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = '/var/www/megan-web/public/sitemaps';
const BASE = 'https://imach.ir';
const FILE_MAX = 5000;
const prisma = new PrismaClient();

const esc = (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const urlenc = (s) => encodeURIComponent(String(s));

function writer(prefix) {
  let files = [], buf = [], n = 0;
  const flush = () => {
    if (!buf.length) return;
    n += 1;
    const name = `${prefix}-${n}.xml`;
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + buf.map(u => `  <url><loc>${esc(u.loc)}</loc><changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`).join('\n')
      + '\n</urlset>\n';
    writeFileSync(`${OUT}/${name}`, xml);
    files.push(`${BASE}/sitemaps/${name}`);
    buf = [];
  };
  return {
    push(u) { buf.push(u); if (buf.length >= FILE_MAX) flush(); },
    done() { flush(); return files; },
  };
}

async function main() {
  mkdirSync(OUT, { recursive: true });

  // نام دسته‌ها برای fallback بخش category URL
  const goods = await prisma.good.findMany({ select: { id: true, name: true } });
  const goodName = new Map(goods.map(g => [g.id, g.name]));

  const pw = writer('sitemap-products');
  const sw = writer('sitemap-sellers');
  const sellers = new Map(); // userName -> true

  let cursor = 0, totalProducts = 0;
  for (;;) {
    const batch = await prisma.product.findMany({
      where: { status: 'confirmed', ownerPaused: false, id: { gt: cursor } },
      select: {
        id: true, slug: true, categoryId: true, subCategoryId: true, isLadder: true,
        user: { select: { userName: true, productsHidden: true } },
      },
      orderBy: { id: 'asc' },
      take: 1000,
    });
    if (!batch.length) break;
    cursor = batch[batch.length - 1].id;
    for (const p of batch) {
      const v2 = v2KeyForBuskol(p.subCategoryId, goodName.get(p.subCategoryId));
      const seg = v2 ?? goodName.get(p.categoryId) ?? 'c';
      pw.push({
        loc: `${BASE}/product-view/${urlenc(p.slug)}/${urlenc(seg)}/${p.id}`,
        freq: 'daily',
        pri: p.isLadder ? '0.7' : '0.5',
      });
      totalProducts += 1;
      if (p.user && !p.user.productsHidden && !sellers.has(p.user.userName)) {
        sellers.set(p.user.userName, true);
      }
    }
  }
  const productFiles = pw.done();

  for (const name of [...sellers.keys()].sort()) {
    sw.push({ loc: `${BASE}/c/${urlenc(name)}`, freq: 'weekly', pri: '0.4' });
  }
  const sellerFiles = sw.done();

  const allFiles = [
    `${BASE}/sitemap.xml`,
    ...productFiles,
    ...sellerFiles,
  ];
  const idx = '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + allFiles.map(f => `  <sitemap><loc>${esc(f)}</loc></sitemap>`).join('\n')
    + '\n</sitemapindex>\n';
  writeFileSync(`${OUT}/sitemap-index.xml`, idx);

  console.log(`محصولات: ${totalProducts} URL در ${productFiles.length} فایل`);
  console.log(`فروشندگان: ${sellers.size} URL در ${sellerFiles.length} فایل`);
  console.log(`ایندکس: ${OUT}/sitemap-index.xml (${allFiles.length} سایت‌مپ)`);
}

main().catch(e => { console.error('خطا:', e.message); process.exit(1); }).finally(() => prisma.$disconnect());
