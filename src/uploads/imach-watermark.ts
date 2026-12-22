/**
 * واترمارک «آیمچ» — ماژول مستقلِ مشترک برای پایپ‌لاین‌های خارج از اپلودسرویس
 * (الان: انتقال اطلس/باسکول). عین منطق uploads.service (دور ۲۸): «یک» نشانِ
 * محوشده در مرکز تصویر با چرخش ملایم — نه الگوی قطری تکرارشونده. Asset
 * ریشهٔ ریپو (assets/watermark-tile.png) — از src/uploads و dist/uploads هر
 * دو دو سطح بالاتر ریشه‌اند. تصاویر کوچک (کمتر از ۱۶۰×۱۲۰) واترمارک
 * نمی‌گیرند. خطای واترمارک هرگز جریان اصلی را نمی‌شکند (best-effort).
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** ابعاد PNG نشان — برای حفظ نسبت در resize */
const WM_TILE_W = 354;
const WM_TILE_H = 150;
/** شفافیت نهایی نشان — تعادل ضدسرقت/دید جنس */
const WM_OPACITY = 0.28;
/** زاویهٔ چرخش نشان مرکزی (درجه) */
const WM_ANGLE = -25;

/** کاشی یک‌بار خوانده و کش می‌شود */
let wmTileCache: Buffer | null = null;
async function watermarkTile(): Promise<Buffer> {
    wmTileCache ??= await readFile(join(__dirname, '..', '..', 'assets', 'watermark-tile.png'));
    return wmTileCache;
}

/**
 * لایهٔ واترمارک w×h (PNG شفاف) — «یک» نشان در مرکز، عرض ~۴۵٪ عرض تصویر
 * مقید ۱۴۰..۵۲۰px. عین watermarkLayer دور ۲۸ در uploads.service.
 */
export async function watermarkLayer(w: number, h: number): Promise<Buffer | null> {
    if (w < 160 || h < 120) return null;
    try {
        const sharp = (await import('sharp')).default;
        const tw = Math.max(140, Math.min(520, Math.round(w * 0.45)));
        const th = Math.round((tw * WM_TILE_H) / WM_TILE_W);
        const base = await sharp(await watermarkTile()).resize(tw, th).png().toBuffer();
        const fade = Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}">` +
            `<rect width="100%" height="100%" fill="#000" fill-opacity="${WM_OPACITY}"/></svg>`,
        );
        const tile = await sharp(base).composite([{ input: fade, blend: 'dest-in' }]).png().toBuffer();
        const cx = Math.round(w / 2);
        const cy = Math.round(h / 2);
        const svg = Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
            `<image href="data:image/png;base64,${tile.toString('base64')}" x="${cx - Math.round(tw / 2)}" y="${cy - Math.round(th / 2)}" width="${tw}" height="${th}" transform="rotate(${WM_ANGLE} ${cx} ${cy})"/>` +
            `</svg>`,
        );
        return await sharp(svg).png().toBuffer();
    } catch {
        return null; // بهترین‌حال — هرگز جریان اصلی نشکند
    }
}

/**
 * اعمال واترمارک روی بافر تصویر «آماده» (ریسایزشده) — ابعاد از خود بافر
 * خوانده می‌شود تا لایه دقیقاً هم‌اندازهٔ خروجی باشد. فرمت ورودی حفظ می‌شود.
 * اگر تصویر کوچک بود یا خطا رفت، بافر اصلی دست‌نخورده برمی‌گردد.
 */
export async function applyImachWatermark(buf: Buffer): Promise<Buffer> {
    try {
        const sharp = (await import('sharp')).default;
        const meta = await sharp(buf).metadata();
        const wm = await watermarkLayer(meta.width ?? 0, meta.height ?? 0);
        if (!wm) return buf;
        return await sharp(buf).composite([{ input: wm, left: 0, top: 0 }]).toBuffer();
    } catch {
        return buf;
    }
}