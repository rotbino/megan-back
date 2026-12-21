/**
 * ─── سرویس فایل‌ها (پورت imach-back، منطبق مدل‌های مگان) ──────────────────────
 * یک جدول چندریختی File هر موجودیتی که تصویر می‌خواهد را تزئین می‌کند:
 * User.avatar و Product.gallery — کلاینت اسلات را با fieldKey انتخاب می‌کند و
 * با همان کلید آن را می‌خواند. بایت‌ها روی درایور ذخیره‌سازی (آروان) هستند.
 *
 * نظم ضد-فایل-سرگردان (خواسته‌ی کاربر):
 *   • فرانت فقط وقتی آپلود می‌کند که مدل مقصد وجود دارد (یا لحظه‌ی ثبت نهایی) —
 *     هرگز حدسی وسط پرکردن فرم.
 *   • جریان replace اول آپلود می‌کند، ردیف قبلی فقط بعد از امن‌شدن بایت‌های
 *     جدید حذف می‌شود — عکس قدیمی به‌خاطر خطای آپلود هیچ‌وقت گم نمی‌شود.
 *   • حذف از ذخیره‌سازی بهترین‌حال است؛ ردیف DB منبع حقیقت است و عروسک
 *     دوره‌ای ادمین بایت‌ها و ردیف‌های جامانده را جمع می‌کند.
 *
 * خواندن‌ها URL عمومی مستقیم برمی‌گردانند — کلاینت بایت‌ها را مستقیم از
 * ابر می‌گیرد، بدون توکن، بدون پروکسی.
 */

import { Injectable, HttpStatus, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import { readFile, mkdir, writeFile, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { PrismaService } from '../common/prisma/prisma.module';
import { CacheService } from '../common/cache/cache.module';
import { storage, FILES_STAGING_TTL_DAYS } from '../common/config/env';
import { AppError } from '../common/errors/app-error';
import type { AuthUser } from '../common/guards';
import { buildStorage, type StorageDriver } from './storage';

/** مدل‌هایی که فایل تزئین می‌کند — کلاینت نمی‌تواند دیگری بسازد. */
export const RELATED_MODELS = ['User', 'Product', 'Verification', 'ChargeOrder', 'PackageOrder'] as const;
export type RelatedModel = (typeof RELATED_MODELS)[number];

/** ObjectIdهای ارسالی کلاینت قبل از لمس Prisma اعتبارسنجی می‌شوند (۲۴hex → 404 تمیز) */
const OID_RE = /^[0-9a-fA-F]{24}$/;
function oidOr404(id: string | null | undefined): string {
  if (!id || !OID_RE.test(id)) throw AppError.notFound('فایل یافت نشد.');
  return id;
}

/** قواعد تصویر پاسکال: jpeg/jpg/png — به‌علاوه webp برای آینده */
const ALLOWED_MIME = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'] as const;

/**
 * حداقل حجم معنادار تصویر.
 * پاسکال ۲۰KB بود، اما بهینه‌سازی سمت کلاینت (canvas ≤‌۱۲۰۰px/۵۰۰KB) تصاویر
 * تمیز (پس‌زمینه ساده/عکس‌های کاتالوگی) را گاهی زیر ۲۰KB می‌برد و رد کردنشان
 * یعنی گم‌شدن بی‌صدای تصویر آگهی کاربر. کف ۴KB کافی است زباله‌ها را بگیرد؛
 * اعتبارسنجی واقعی ابعاد (≥۲۰۰px پس از پردازش sharp) جداگانه انجام می‌شود.
 */
const MIN_IMAGE_BYTES = 4 * 1024;

/** حداقل عرض معنادار پس از پردازش — عکس‌های ریز/آیکون‌وار رد می‌شوند */
const MIN_IMAGE_WIDTH = 200;

/**
 * اسلات آواتار (User/avatar) قاعدهٔ ملایم‌تری دارد (خواستهٔ مالک ۱۳-۱۱):
 * کف‌های بالا برای «گالری آگهی» طراحی شده‌اند (آیکون‌های زباله در لیست‌ها)،
 * اما پاسکال خودش عکس پروفایل را کوچک ذخیره می‌کند — نمونه‌های واقعی:
 * ۱۹۶×۲۰۰، ۱۱۳×۱۵۰ و حتی ۱۵۰×۷۳ با ۳.۶KB — همهٔ این‌ها آواتار سالم‌اند چون
 * آواتار در ≤۱۲۰px نمایش داده می‌شود؛ رد کردنشان یعنی ایمپورت بدون عکس.
 * کف آواتار فقط ضد زبالهٔ بی‌معناست (۱×۱ و امثال آن).
 */
const AVATAR_MIN_IMAGE_BYTES = 1024;
const AVATAR_MIN_IMAGE_WIDTH = 32;
const isAvatarSlot = (model: RelatedModel, fieldKey: string) =>
  model === 'User' && fieldKey === 'avatar';

/** نام پوشه‌های درست — «users» نه «user» (جمع ساده‌انگارانه) */
const MODEL_FOLDER: Record<RelatedModel, string> = {
  User: 'users',
  Product: 'products',
  Verification: 'verifications',
  ChargeOrder: 'charge-orders',
  PackageOrder: 'package-orders',
};

const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface ProcessedImage {
  main: Buffer;
  mainMime: string;
  mainExt: string;
  thumb: Buffer | null;
  width: number;
  height: number;
  /** واترمارک ایمچ داخل پیکسل‌های فایل ذخیره شد؟ (خواسته مالک ۸-۱۱ دور ۲۷) */
  watermarked: boolean;
  /** معادلِ بدون واترمارک برای آینهٔ لوکال (سیاست ۱۴-۱۱) — وقتی واترمارک
   *  فعال است با main فرق دارد؛ وگرنه همان بایت‌های main است. */
  mainClean: Buffer;
  /** معادلِ بدون واترمارک تامبنیل — همیشه هم‌نالیابیِ thumb. */
  thumbClean: Buffer | null;
}

// ─── واترمارک دائمی تصاویر آگهی (خواسته مالک ۸-۱۱ دور ۲۷؛ اصلاح دور ۲۸) ────
// واترمارک باید «جزء عکس» باشد نه لایهٔ نمایشی CSS — لایهٔ نمایشی با ذخیره‌کردن
// عکس از بین می‌رود و ضد سرقت نیست. اینجا نشانِ ایمچ (سفید + دورخط تیره — روی
// هر پس‌زمینه‌ای خوانا) قبل از ذخیره داخل پیکسل‌های اصلی و تامبنیل می‌نشیند تا
// هر نسخهٔ ذخیره/کپی/برش‌شده هم واترمارک را با خود داشته باشد.
// دور ۲۸ (خواستهٔ مالک ۸-۱۱): فقط «یک» نشان در مرکز تصویر — الگوی قطریِ
// تکرارشونده حذف شد چون چندین نشانِ پخش‌شده خودِ عکس را خراب می‌کرد.
// فقط تصاویر «Product» واترمارک می‌گیرند (آواتار/مدارک نه).
// Asset: assets/watermark-tile.png — رندر یک‌بار با scripts/make-watermark-asset.mjs
// (فونت قفل‌شده؛ در زمان اجرا هیچ SVG/فونتی پردازش نمی‌شود).
//
// از ۱۴-۱۱ (خواستهٔ مالک): واترمارک فقط روی نسخهٔ «ابری» می‌نشیند؛ نسخهٔ
// معادل در آینهٔ لوکال (mainClean/thumbClean) بدون واترمارک نوشته می‌شود تا
// مالک همیشه «سورس تمیز» در دیسک داشته باشد — اگر روزی واترمارک عوض شود،
// عکس اصلی موجود است و نسخهٔ ابری از نو ساخته می‌شود. WATERMARK_ENABLED در
// env پیش‌فرض true است؛ با false کل مسیر (ابر و آینه) بدون واترمارک می‌شود.

/** ابعاد PNG نشان — برای حفظ نسبت در resize */
const WM_TILE_W = 354;
const WM_TILE_H = 150;
/** شفافیت نهایی نشان — تعادل ضدسرقت/دید جنس */
const WM_OPACITY = 0.28;
/** زاویهٔ چرخش نشان مرکزی (درجه) */
const WM_ANGLE = -25;

/** کاشی یک‌بار خوانده و کش می‌شود (src و dist هر دو دو سطح بالاتر ریشه‌اند) */
let wmTileCache: Buffer | null = null;
async function watermarkTile(): Promise<Buffer> {
  wmTileCache ??= await readFile(join(__dirname, '..', '..', 'assets', 'watermark-tile.png'));
  return wmTileCache;
}

/** شکل عمومی برگشتی به کلاینت — کلید ذخیره‌سازی هرگز لو نمی‌رود. */
export interface FileDto {
  id: string;
  fieldKey: string;
  url: string;
  thumbUrl: string | null;
  description: string | null;
  size: number;
  mimeType: string;
  createdAt: Date;
}

@Injectable()
export class UploadsService implements OnModuleInit, OnModuleDestroy {
  private readonly driver: StorageDriver;
  private reaperTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {
    this.driver = buildStorage(); // بوت با credentials غیب فوری می‌شکند
  }

  /**
   * ضدفایل‌سرگردان (خواسته کاربر: «اصلا نباید فایل اضافی در سرور بمونه»):
   * ردیف‌های staged (relatedId=null) که تا سقف TTL به مدلی نچسبیده‌اند — به
   * همراه بایت‌های‌شان — خودکار حذف می‌شوند؛ یک‌بار دیرهنگام بعد از بوت و بعد
   * هر ۶ ساعت. حذف idempotent است، پس چند اینستنس هم تداخل نمی‌کنند.
   */
  onModuleInit(): void {
    const bootDelay = setTimeout(() => {
      void this.reapStaged();
    }, 45_000);
    bootDelay.unref?.();
    this.reaperTimer = setInterval(() => {
      void this.reapStaged();
    }, 6 * 60 * 60 * 1000);
    this.reaperTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.reaperTimer) clearInterval(this.reaperTimer);
  }

  /** حذف کامل (بایت + ردیف) آپلودهای staged رسوب‌کرده — خودکار و بی‌صدا. */
  private async reapStaged(): Promise<void> {
    try {
      const cutoff = new Date(Date.now() - FILES_STAGING_TTL_DAYS * 86_400_000);
      const rows = await this.prisma.file.findMany({
        where: { relatedId: null, createdAt: { lt: cutoff } },
        select: { id: true, storageKey: true, thumbStorageKey: true },
        take: 500,
      });
      for (const f of rows) {
        try {
          if (f.storageKey) await this.driver.delete(f.storageKey);
          if (f.thumbStorageKey) await this.driver.delete(f.thumbStorageKey).catch(() => undefined);
        } catch {
          /* بایت‌ها بهترین‌حال — قرارداد، حذف ردیف است */
        }
        await this.prisma.file.delete({ where: { id: f.id } }).catch(() => undefined);
      }
      if (rows.length > 0) {
        // پنج ثانیه بعد، دسته بعدی (تخلیه تدریجی انباشتگاه‌های بزرگ)
        const next = setTimeout(() => void this.reapStaged(), 5_000);
        next.unref?.();
      }
    } catch {
      /* reaper هرگز نباید کاربران را بیدار کند */
    }
  }

  // ─── پاین‌لاین تصویر (sharp) ────────────────────────────────────────────────

  /**
   * یک‌بار فشرده/تغییراندازه، دو بار ذخیره (اصلی + تامبنیل) — عین خواسته مالک:
   *  • تصویر اصلی: حداکثر عرض ۱۲۰۰px (طول به‌تناسب)؛ اگر بعد از کوچک‌شدن حجم
   *    از ۵۰۰KB بیشتر بود کیفیت پله‌ای کم می‌شود تا زیر سقف بیاید (کیفیت
   *    هر پله فقط ~۸٪ کم می‌شود تا عکس زیاد افت نکند).
   *  • تامبنیل: حداکثر عرض ۵۰۰px (طول اتوماتیک) — برای کارت‌های لیست.
   * (سرعت: کارت لیست هرگز تصویر ۱۲۰۰px نمی‌کشد)
   */
  private static readonly MAIN_MAX_WIDTH = 1200;
  private static readonly MAIN_MAX_BYTES = 500 * 1024;
  private static readonly THUMB_MAX_WIDTH = 500;

  /** لایهٔ واترمارک — «یک» نشانِ محوشده در مرکز تصویر با چرخش ملایم
   *  (خواستهٔ مالک ۸-۱۱ دور ۲۸: چندین نشانِ تکرارشونده عکس را خراب می‌کرد؛
   *  عرض نشان ~۴۵٪ عرض تصویر، مقید ۱۴۰..۵۲۰px). تصاویر خیلی کوچک واترمارک
   *  نمی‌گیرند (جا نیست). */
  private async watermarkLayer(w: number, h: number): Promise<Buffer | null> {
    if (w < 160 || h < 120) return null;
    try {
      const sharp = (await import('sharp')).default;
      const tw = Math.max(140, Math.min(520, Math.round(w * 0.45)));
      const th = Math.round((tw * WM_TILE_H) / WM_TILE_W);
      // محو کردن نشان — آلفای PNG با dest-in در ضرب می‌شود (شفافیت یکنواخت)
      const base = await sharp(await watermarkTile()).resize(tw, th).png().toBuffer();
      const fade = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}">` +
          `<rect width="100%" height="100%" fill="#000" fill-opacity="${WM_OPACITY}"/></svg>`,
      );
      const tile = await sharp(base).composite([{ input: fade, blend: 'dest-in' }]).png().toBuffer();
      // نشانِ تنها در مرکز، چرخیده حول مرکز تصویر — بیرون‌زدگی گوشه‌ها
      // توسط خود بوم SVG (w×h) بریده می‌شود
      const cx = Math.round(w / 2);
      const cy = Math.round(h / 2);
      const svg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
          `<image href="data:image/png;base64,${tile.toString('base64')}" x="${cx - Math.round(tw / 2)}" y="${cy - Math.round(th / 2)}" width="${tw}" height="${th}" transform="rotate(${WM_ANGLE} ${cx} ${cy})"/>` +
          `</svg>`,
      );
      return await sharp(svg).png().toBuffer();
    } catch {
      // واترمارک بهترین‌حال است — خطای آن هرگز آپلود را نمی‌شکند
      return null;
    }
  }

  /** ابعاد خروجی resize «inside» بدون بزرگ‌سازی — برای ساختن لایهٔ واترمارک
   *  قبل از اجرای پایپ‌لاین (چون composite باید داخل همان پایپ‌لاین بنشیند
   *  تا انکود دوباره و افت کیفیت نباشد). EXIF orientation ≥ ۵ عرض/طول را جابه‌جا می‌کند. */
  private static fittedSize(
    meta: { width?: number; height?: number; orientation?: number },
    maxW: number,
    maxH: number,
  ): { w: number; h: number } {
    const swap = (meta.orientation ?? 1) >= 5;
    const rw = (swap ? meta.height : meta.width) || maxW;
    const rh = (swap ? meta.width : meta.height) || maxH;
    const scale = Math.min(maxW / rw, maxH / rh, 1);
    return { w: Math.max(1, Math.round(rw * scale)), h: Math.max(1, Math.round(rh * scale)) };
  }

  private async processFile(
    buffer: Buffer,
    mime: string,
    watermark = false,
  ): Promise<ProcessedImage> {
    try {
      const sharp = (await import('sharp')).default;
      const meta = await sharp(buffer).metadata();
      const hasAlpha = !!meta.hasAlpha;
      const isWebp = mime === 'image/webp';

      // لایهٔ واترمارک (خواسته مالک ۸-۱۱ دور ۲۷) — قبل از انکود، داخل همان
      // پایپ‌لاین؛ ابعاد پس از rotate/resize از پیش حساب می‌شود. سیاست ۱۴-۱۱:
      // لایه فقط روی نسخهٔ ابری می‌نشیند؛ نسخهٔ آینهٔ لوکال از همان پایپ‌لاین
      // «بدون» لایه ساخته می‌شود (سورس تمیز مالک برای تعویض واترمارک آینده).
      const applyWatermark = watermark && storage.WATERMARK_ENABLED;
      const mainFit = UploadsService.fittedSize(meta, UploadsService.MAIN_MAX_WIDTH, UploadsService.MAIN_MAX_WIDTH);
      const wmMain = applyWatermark ? await this.watermarkLayer(mainFit.w, mainFit.h) : null;
      const thumbFit = UploadsService.fittedSize(meta, UploadsService.THUMB_MAX_WIDTH, UploadsService.THUMB_MAX_WIDTH);
      const wmThumb = applyWatermark ? await this.watermarkLayer(thumbFit.w, thumbFit.h) : null;

      // انکودر اصلی — پارامتری به لایهٔ واترمارک؛ با wm=null عین پایپ‌لاین
      // قدیمیِ بدون واترمارک است (پلهٔ فشرده‌سازی هم عیناً همان).
      const encodeMain = async (wm: Buffer | null): Promise<Buffer> => {
        const format = isWebp ? 'webp' : hasAlpha ? 'png' : 'jpeg';
        const options = isWebp ? { quality: 84 } : hasAlpha ? { compressionLevel: 9 } : { quality: 84, mozjpeg: true };
        let pipeline = sharp(buffer).rotate().resize(
          UploadsService.MAIN_MAX_WIDTH,
          UploadsService.MAIN_MAX_WIDTH,
          { fit: 'inside', withoutEnlargement: true },
        );
        if (wm) pipeline = pipeline.composite([{ input: wm, left: 0, top: 0 }]);
        let out = await pipeline.toFormat(format, options).toBuffer();

        // پله‌ای فشرده‌تر — تا زیر ۵۰۰KB بیاید (فقط jpeg/webp؛ png شفاف را دست نمی‌زنیم)
        if (!hasAlpha && out.length > UploadsService.MAIN_MAX_BYTES) {
          for (const quality of [78, 72, 66, 60, 54, 48]) {
            let rePipeline = sharp(buffer).rotate().resize(
              UploadsService.MAIN_MAX_WIDTH,
              UploadsService.MAIN_MAX_WIDTH,
              { fit: 'inside', withoutEnlargement: true },
            );
            if (wm) rePipeline = rePipeline.composite([{ input: wm, left: 0, top: 0 }]);
            out = await rePipeline
              .toFormat(isWebp ? 'webp' : 'jpeg', isWebp ? { quality } : { quality, mozjpeg: true })
              .toBuffer();
            if (out.length <= UploadsService.MAIN_MAX_BYTES) break;
          }
        }
        return out;
      };

      // تصویر اصلی — فقط عرض محدود می‌شود؛ طول خودکار/تناسبی (fit inside با عرض ۱۲۰۰)
      const main = await encodeMain(wmMain); // نسخهٔ ابری — واترمارک‌دار
      // نسخهٔ تمیز فقط وقتی انکود می‌شود که واقعاً جایی مصرف شود (آینهٔ لوکال
      // روشن + واترمارک فعال) — وگرنه انکود دوم فقط CPU می‌سوزاند (۱۵-۱۱)
      const mainClean = wmMain && storage.MIRROR_LOCAL ? await encodeMain(null) : main;

      const encodeThumb = async (wm: Buffer | null): Promise<Buffer> => {
        let pipeline = sharp(buffer)
          .rotate()
          .resize(UploadsService.THUMB_MAX_WIDTH, UploadsService.THUMB_MAX_WIDTH, { fit: 'inside', withoutEnlargement: true });
        if (wm) pipeline = pipeline.composite([{ input: wm, left: 0, top: 0 }]);
        return pipeline
          .toFormat('jpeg', { quality: 78, mozjpeg: true }) // تامبنیل همیشه jpeg
          .toBuffer();
      };
      const thumb = await encodeThumb(wmThumb); // نسخهٔ ابری — واترمارک‌دار
      const thumbClean = wmThumb && storage.MIRROR_LOCAL ? await encodeThumb(null) : thumb;

      const outMeta = await sharp(main).metadata();
      const mainMime = isWebp ? 'image/webp' : hasAlpha ? 'image/png' : 'image/jpeg';
      const mainExt = isWebp ? 'webp' : hasAlpha ? 'png' : 'jpg';
      return {
        main,
        mainMime,
        mainExt,
        thumb,
        width: outMeta.width ?? 0,
        height: outMeta.height ?? 0,
        watermarked: !!wmMain,
        mainClean,
        thumbClean,
      };
    } catch {
      // تصویر خراب/فرمت پشتیبانی‌نشده — بایت‌های اصلی را نگه دار، رد نکن
      return {
        main: buffer,
        mainMime: mime,
        mainExt: MIME_EXT[mime] ?? 'bin',
        thumb: null,
        width: 0,
        height: 0,
        watermarked: false,
        mainClean: buffer,
        thumbClean: null,
      };
    }
  }

  // ─── کلید و پوشه‌ها ────────────────────────────────────────────────────────

  /**
   * معماری پوشه (per-USER — خواسته مالک ۱۴۰۵/۰۸/۰۷):
   *   users/{ownerId}/avatars/… · users/{ownerId}/staging/…
   *   users/{ownerId}/products/{productId}/gallery/…
   *   users/{ownerId}/verifications/{orderId}/… · users/{ownerId}/charge-orders/{orderId}/…
   * همه‌ی فایل‌های یک شخص زیر پوشه خودش است — کالا، چت (آینده)، پروفایل — تا
   * سهمیه/هزینه فضای هر کاربر بعداً قابل اعمال شود (مصرف واقعی از جدول File
   * با ایندکس ownerId پاسخ داده می‌شود — نه اسکن ذخیره‌سازی).
   * فایل‌های قدیمی با کلید قبلی (products/{id}/…) در DB معتبرند و همچنان
   * سرو می‌شوند؛ ساختار جدید فقط برای آپلودهای تازه است.
   */
  private keyFor(ownerId: string, model: RelatedModel, modelId: string | null, fieldKey: string, ext: string): string {
    const stamp = Date.now().toString(36);
    const rand = randomBytes(5).toString('hex');
    // آواتار زیر پوشه خود کاربر است و نیازی به modelId ندارد
    const inner =
      model === 'User'
        ? 'avatars'
        : modelId
          ? `${MODEL_FOLDER[model]}/${modelId}`
          : 'staging';
    return `users/${ownerId}/${inner}/${fieldKey}/${stamp}-${rand}.${ext}`;
  }

  // ─── آپلود ────────────────────────────────────────────────────────────────

  /** تعیین اینکه فایل کجا می‌چسبد و چه کسی اجازه نوشتن دارد. */
  private async resolveTarget(user: AuthUser, model: RelatedModel, modelId: string | null) {
    if (!modelId) return null; // آپلود staged — هنوز مدلی برای چک نیست
    if (model === 'User') {
      if (modelId !== user.id && user.role !== 'ADMIN') {
        throw AppError.forbidden('شما اجازه‌ی این کار را ندارید.');
      }
      return { id: modelId };
    }
    // Verification — id آبجکت؛ فقط مالک سفارش
    if (model === 'Verification') {
      if (!OID_RE.test(modelId)) throw AppError.notFound('درخواست یافت نشد.');
      const order = await this.prisma.verificationOrder.findUnique({
        where: { id: modelId },
        select: { userId: true },
      });
      if (!order) throw AppError.notFound('درخواست یافت نشد.');
      if (order.userId !== user.id && user.role !== 'ADMIN') {
        throw AppError.forbidden('شما اجازه‌ی این کار را ندارید.');
      }
      return order;
    }
    // ChargeOrder — فیش واریزی کارت‌به‌کارت؛ id آبجکت، فقط مالک سفارش
    if (model === 'ChargeOrder') {
      if (!OID_RE.test(modelId)) throw AppError.notFound('سفارش شارژ یافت نشد.');
      const order = await this.prisma.chargeOrder.findUnique({
        where: { id: modelId },
        select: { userId: true },
      });
      if (!order) throw AppError.notFound('سفارش شارژ یافت نشد.');
      if (order.userId !== user.id && user.role !== 'ADMIN') {
        throw AppError.forbidden('شما اجازه‌ی این کار را ندارید.');
      }
      return order;
    }
    // PackageOrder — فیش خرید بسته اشتراک؛ id آبجکت، فقط مالک سفارش
    if (model === 'PackageOrder') {
      if (!OID_RE.test(modelId)) throw AppError.notFound('سفارش بسته یافت نشد.');
      const order = await this.prisma.packageOrder.findUnique({
        where: { id: modelId },
        select: { userId: true },
      });
      if (!order) throw AppError.notFound('سفارش بسته یافت نشد.');
      if (order.userId !== user.id && user.role !== 'ADMIN') {
        throw AppError.forbidden('شما اجازه‌ی این کار را ندارید.');
      }
      return order;
    }
    // Product — id عددی؛ فقط مالک
    if (!/^\d+$/.test(modelId)) throw AppError.notFound('محصول یافت نشد.');
    const product = await this.prisma.product.findUnique({
      where: { id: Number(modelId) },
      select: { id: true, userId: true },
    });
    if (!product) throw AppError.notFound('محصول یافت نشد.');
    if (product.userId !== user.id && user.role !== 'ADMIN') {
      throw AppError.forbidden('شما اجازه‌ی این کار را ندارید.');
    }
    return product;
  }

  /**
   * پارس multipart به فیلدها + بافر فایل (Fastify).
   *
   * ترتیب نسبی فیلدها نباید مهم باشد: مرورگرها FormData را به همان ترتیب append
   * می‌فرستند و بعضی کلاینت‌ها فایل را اول می‌گذارند، بعضی آخر. req.file() فقط
   * فیلدهای «قبل از فایل» را می‌دهد و بقیه را می‌باخت — ریشه‌ی باگ «عکس آپلود
   * می‌شود ولی هیچ‌وقت به کالا نمی‌چسبد». اینجا کل استریم با parts() مصرف
   * می‌شود تا modelId/replace/description از هر موقعیتی بیایند.
   */
  async readMultipart(req: FastifyRequest): Promise<{
    fields: Record<string, string>;
    file: { buffer: Buffer; mimetype: string; filename: string };
  }> {
    const fastifyReq = req as FastifyRequest & {
      parts: (opts?: unknown) => AsyncIterable<MultipartPart>;
      isMultipart: () => boolean;
    };
    if (!fastifyReq.isMultipart()) {
      throw AppError.badRequest('فایل ارسال نشده است.', 'NOT_MULTIPART');
    }

    const fields: Record<string, string> = {};
    let file: { buffer: Buffer; mimetype: string; filename: string } | null = null;
    try {
      for await (const part of fastifyReq.parts()) {
        if (part.type === 'file') {
          if (file) {
            // پلاگین files:1 است؛ فایل اضافه را هدر نده — ببلع
            await part.toBuffer().catch(() => undefined);
            continue;
          }
          const buffer = await part.toBuffer();
          file = { buffer, mimetype: part.mimetype, filename: part.filename };
        } else if (typeof part.value === 'string') {
          fields[part.fieldname] = part.value;
        }
      }
    } catch {
      // بدنه بریده (PrematureClose) = آپلود ناقص — رکورد نیم‌بند نساز
      throw AppError.badRequest('آپلود ناقص بود — دوباره تلاش کنید.', 'MULTIPART_TRUNCATED');
    }
    if (!file) {
      throw AppError.badRequest('فایل ارسال نشده است.', 'NOT_MULTIPART');
    }
    return { fields, file };
  }

  /**
   * پارس multipart چندفایلی — فایل‌ها با نام فیلدشان جمع می‌شوند
   * (nationalCard، selfie، …). فقط فیلدهای خواسته‌شده پذیرفته می‌شوند تا
   * کلاینت نتواند اسلات‌های ناشناس بسازد؛ فایل ناشناس ببلعیده می‌شود.
   */
  async readMultipartMulti(
    req: FastifyRequest,
    acceptedFields: string[],
  ): Promise<{
    fields: Record<string, string>;
    files: Map<string, { buffer: Buffer; mimetype: string; filename: string }>;
  }> {
    const fastifyReq = req as FastifyRequest & {
      parts: (opts?: unknown) => AsyncIterable<MultipartPart>;
      isMultipart: () => boolean;
    };
    if (!fastifyReq.isMultipart()) {
      throw AppError.badRequest('فایل ارسال نشده است.', 'NOT_MULTIPART');
    }

    const fields: Record<string, string> = {};
    const files = new Map<string, { buffer: Buffer; mimetype: string; filename: string }>();
    try {
      for await (const part of fastifyReq.parts()) {
        if (part.type === 'file') {
          if (part.fieldname && acceptedFields.includes(part.fieldname)) {
            if (files.has(part.fieldname)) {
              // تکراری — ببلع
              await part.toBuffer().catch(() => undefined);
              continue;
            }
            files.set(part.fieldname, {
              buffer: await part.toBuffer(),
              mimetype: part.mimetype ?? 'application/octet-stream',
              filename: part.filename ?? 'file',
            });
          } else {
            await part.toBuffer().catch(() => undefined);
          }
        } else if (typeof part.value === 'string') {
          fields[part.fieldname ?? ''] = part.value;
        }
      }
    } catch {
      throw AppError.badRequest('آپلود ناقص بود — دوباره تلاش کنید.', 'MULTIPART_TRUNCATED');
    }
    return { fields, files };
  }

  async upload(
    user: AuthUser,
    input: {
      model: RelatedModel;
      modelId?: string | null;
      fieldKey: string;
      description?: string | null;
      replace?: boolean;
    },
    file: { buffer: Buffer; mimetype: string; filename: string },
  ): Promise<FileDto> {
    if (file.buffer.length > storage.MAX_FILE_SIZE) {
      throw AppError.badRequest(
        `حجم فایل نباید از ${Math.floor(storage.MAX_FILE_SIZE / 1024 / 1024)} مگابایت بیشتر باشد.`,
        'FILE_TOO_LARGE',
      );
    }
    const avatarSlot = isAvatarSlot(input.model, input.fieldKey);
    if (file.buffer.length < (avatarSlot ? AVATAR_MIN_IMAGE_BYTES : MIN_IMAGE_BYTES)) {
      throw AppError.badRequest('حجم تصویر بسیار کم است.', 'FILE_TOO_SMALL');
    }
    if (!(ALLOWED_MIME as readonly string[]).includes(file.mimetype)) {
      throw AppError.badRequest('این نوع فایل پشتیبانی نمی‌شود.', 'FILE_TYPE_NOT_ALLOWED');
    }

    const modelId = input.modelId || null;
    await this.resolveTarget(user, input.model, modelId);

    // واترمارک دائمی فقط برای تصاویر آگهی (Product) — آواتار/مدارک/فیش نه.
    // سیاست ۱۴-۱۱: نسخهٔ ابری واترمارک‌دار، آینهٔ لوکال تمیز (سورس مالک).
    const processed = await this.processFile(file.buffer, file.mimetype, input.model === 'Product');
    // ابعاد واقعی (پس از decode با sharp) — عکس‌های ریز/زباله رد می‌شوند؛
    // width=0 یعنی sharp نتوانست decode کند → همان مسیر قدیمی ادامه می‌دهد.
    const minWidth = avatarSlot ? AVATAR_MIN_IMAGE_WIDTH : MIN_IMAGE_WIDTH;
    if (processed.width > 0 && processed.width < minWidth) {
      throw AppError.badRequest(
        `عرض تصویر باید حداقل ${minWidth} پیکسل باشد.`,
        'IMAGE_TOO_SMALL',
      );
    }
    const key = this.keyFor(user.id, input.model, modelId, input.fieldKey, processed.mainExt);
    // ابر = main (واترمارک‌دار) · آینهٔ لوکال = mainClean (بدون واترمارک) — ۱۴-۱۱
    // PUT اصلی و تامبنیل موازی‌اند (۱۵-۱۱) — دو رفت‌وبرگشت سری برای هر عکس
    const [url, thumbUrl] = await Promise.all([
      this.driver.put(key, processed.main, processed.mainMime, undefined, processed.mainClean),
      processed.thumb
        ? this.driver
            .put(`${key}.thumb.jpg`, processed.thumb, 'image/jpeg', undefined, processed.thumbClean ?? processed.thumb)
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    const thumbKey = thumbUrl ? `${key}.thumb.jpg` : null;

    // (۲۱-۱۲) اصلِ بدون واترمارک — فقط تصاویر آگهیِ واترمارک‌دار؛ همان کلید
    // در uploads-originals (بیرون از سرو عمومی). با درایور لوکال این تنها
    // نسخهٔ تمیز است (آینه‌ای در کار نیست) — روز ریبرند از بین نمی‌رود.
    if (processed.watermarked && processed.mainClean) {
      await this.writeOriginalClean(key, processed.mainClean);
    }

    const row = await this.prisma.file.create({
      data: {
        ownerId: user.id,
        relatedModel: input.model,
        relatedId: modelId,
        fieldKey: input.fieldKey,
        description: input.description?.trim().slice(0, 300) || null,
        name: file.filename.slice(0, 200),
        mimeType: processed.mainMime,
        size: processed.main.length,
        url,
        thumbUrl,
        storageKey: key,
        thumbStorageKey: thumbKey,
        metadata: {
          originalSize: file.buffer.length,
          width: processed.width,
          height: processed.height,
          ...(processed.watermarked ? { watermarked: true, originalKey: key } : {}),
        } as unknown as object,
      },
    });

    // معناشناسی replace (خواسته کاربر): آپلود جدید اول، بعد حذف قبلی‌ها —
    // اسلات‌های تک‌فایلی (avatar) هرگز ردیف انباشته نمی‌کنند؛ گالری‌ها با
    // replace=false خارج می‌شوند.
    if (input.replace !== false && modelId) {
      await this.removeSiblings(input.model, modelId, input.fieldKey, row.id);
    }
    await this.bustCaches(input.model, modelId);

    return this.toDto(row);
  }

  /**
   * ورود مستقیم بایت‌های تصویر از یک منبع بیرونی (ایمپورتر پاسکال) با «همان»
   * مسیر و پردازش آپلود عادی کاربر (خواستهٔ مالک ۱۳-۱۱): همان keyFor
   * (users/{ownerId}/products/{productId}/gallery/… · users/{ownerId}/avatars/avatar/…)،
   * همان پاین‌لاین sharp و همان ردیف File با storageKey کامل —
   * «انگار که آگهی توسط خود کاربر ایجاد شده». هیچ فولدر جداگانهٔ پاسکالی
   * ساخته نمی‌شود؛ فایل‌ها زیر پوشهٔ خودِ کاربر با id او می‌نشینند و (از
   * ۱۳-۱۱) همان لحظه روی دیسکِ بک‌اند (فولدر uploads، همان مسیر/نام)
   * هم آینه می‌شوند — MirroredStorage در storage.ts.
   *
   * تفاوت با upload(): بدون multipart و AuthUser — فراخوانندهٔ داخلی (ایمپورتر)
   * مالکیت رکوردها را خودش تضمین می‌کند؛ خروجی به‌جای استثنا، نتیجهٔ صریح است.
   */
  async ingestExternal(input: {
    ownerId: string;
    model: RelatedModel;
    modelId: string | null;
    fieldKey: string;
    buffer: Buffer;
    mimetype: string;
    filename: string;
    replace?: boolean;
    metadata?: Record<string, unknown>;
    /** (۲۰-۱۱) نتیجهٔ بررسی واترمارک در لحظهٔ ایمپورت — مهر ردیف File:
     *  removed = تمیز شد (fixed+reviewed) | not_found = بررسی‌شده، تمیز |
     *  failed = واترمارک دارد ولی پاک نشد → در صف اصلاح می‌ماند */
    watermarkOutcome?: 'removed' | 'not_found' | 'failed';
  }): Promise<
    | { ok: true; file: FileDto }
    | { ok: false; reason: 'FILE_TOO_LARGE' | 'FILE_TOO_SMALL' | 'FILE_TYPE_NOT_ALLOWED' | 'IMAGE_TOO_SMALL' }
  > {
    if (input.buffer.length > storage.MAX_FILE_SIZE) return { ok: false, reason: 'FILE_TOO_LARGE' };
    // آواتار پاسکال گاهی <۴KB و <۲۰۰px است (۱۵۰×۷۳/۳.۶KB دیده شده) — کف
    // ملایم اسلات آواتار عین upload() همین‌جا هم اعمال می‌شود
    const avatarSlot = isAvatarSlot(input.model, input.fieldKey);
    if (input.buffer.length < (avatarSlot ? AVATAR_MIN_IMAGE_BYTES : MIN_IMAGE_BYTES)) {
      return { ok: false, reason: 'FILE_TOO_SMALL' };
    }
    if (!(ALLOWED_MIME as readonly string[]).includes(input.mimetype)) {
      return { ok: false, reason: 'FILE_TYPE_NOT_ALLOWED' };
    }

    // واترمارک دائمی فقط برای تصاویر آگهی (Product) — عین upload().
    // سیاست ۱۴-۱۱: نسخهٔ ابری واترمارک‌دار، آینهٔ لوکال تمیز (سورس مالک).
    const processed = await this.processFile(input.buffer, input.mimetype, input.model === 'Product');
    const minWidth = avatarSlot ? AVATAR_MIN_IMAGE_WIDTH : MIN_IMAGE_WIDTH;
    if (processed.width > 0 && processed.width < minWidth) {
      return { ok: false, reason: 'IMAGE_TOO_SMALL' };
    }

    const key = this.keyFor(input.ownerId, input.model, input.modelId, input.fieldKey, processed.mainExt);
    // ابر = main (واترمارک‌دار) · آینهٔ لوکال = mainClean (بدون واترمارک) — ۱۴-۱۱
    // PUT اصلی و تامبنیل موازی‌اند (۱۵-۱۱) — دو رفت‌وبرگشت سری برای هر عکس
    const [url, thumbUrl] = await Promise.all([
      this.driver.put(key, processed.main, processed.mainMime, undefined, processed.mainClean),
      processed.thumb
        ? this.driver
            .put(`${key}.thumb.jpg`, processed.thumb, 'image/jpeg', undefined, processed.thumbClean ?? processed.thumb)
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    const thumbKey = thumbUrl ? `${key}.thumb.jpg` : null;

    // (۲۱-۱۲) اصلِ بدون واترمارک — عین upload()؛ فقط آگهی‌های واترمارک‌دار
    if (processed.watermarked && processed.mainClean) {
      await this.writeOriginalClean(key, processed.mainClean);
    }

    const row = await this.prisma.file.create({
      data: {
        ownerId: input.ownerId,
        relatedModel: input.model,
        relatedId: input.modelId,
        fieldKey: input.fieldKey,
        name: input.filename.slice(0, 200),
        mimeType: processed.mainMime,
        size: processed.main.length,
        url,
        thumbUrl,
        storageKey: key,
        thumbStorageKey: thumbKey,
        // (۲۰-۱۱) مهر بررسی/اصلاح در لحظهٔ ایمپورت — تصاویر تازه دیگر
        // در لیست «باقی‌مانده» نمی‌آیند؛ only failed در صف اصلاح می‌ماند
        ...(input.watermarkOutcome
          ? input.watermarkOutcome === 'failed'
            ? { hasWatermark: true }
            : {
                hasWatermark: false,
                watermarkReviewedAt: new Date(),
                ...(input.watermarkOutcome === 'removed' ? { watermarkFixedAt: new Date() } : {}),
              }
          : {}),
        metadata: {
          originalSize: input.buffer.length,
          width: processed.width,
          height: processed.height,
          ...(processed.watermarked ? { watermarked: true, originalKey: key } : {}),
          ...(input.metadata ?? {}),
        } as unknown as object,
      },
    });

    // اسلات‌های تک‌فایلی (avatar) فقط آخرین ردیف را نگه می‌دارند — عین upload()
    if (input.replace !== false && input.modelId) {
      await this.removeSiblings(input.model, input.modelId, input.fieldKey, row.id);
    }
    await this.bustCaches(input.model, input.modelId);
    return { ok: true, file: this.toDto(row) };
  }

  // ─── اریجینالِ بدون واترمارک (۲۱-۱۲ — ادامهٔ سیاست انتقال اطلس) ───────────
  // تصاویر آگهیِ واترمارک‌دار نسخهٔ تمیزشان با همان کلید در uploads-originals
  // (کنار uploads، بیرون از مسیر سرو عمومی) می‌نشیند + metadata.originalKey.
  // با درایور آروان «آینهٔ دیسک» همین کار را می‌کرد؛ درایور لوکال خودش
  // فایلِ سرو‌شده را می‌نویسد ⇒ اینجا مستقیماً اصلِ تمیز ذخیره می‌شود تا
  // روز ریبرند هیچ عکسی از دست نرود. آواتار/مدارک واترمارک نمی‌گیرند.

  /** ریشهٔ uploads-originals — عین resolveOriginalsRoot سرویس انتقال اطلس */
  private originalsRoot(): string {
    const p = process.env.ORIGINALS_UPLOAD_PATH?.trim();
    if (p) return resolve(__dirname, '..', '..', p);
    return resolve(__dirname, '..', '..', 'uploads-originals');
  }

  /** نوشتن اصلِ تمیز — بهترین‌حال؛ شکستش آپلود را نمی‌شکند */
  private async writeOriginalClean(key: string, clean: Buffer): Promise<void> {
    try {
      const abs = join(this.originalsRoot(), key);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, clean);
    } catch (err) {
      console.warn(`[uploads] اریجینال تمیز ننشست «${key}»: ${(err as Error).message}`);
    }
  }

  /** حذف اریجینالِ هم‌کلید + تامبنیل — بهترین‌حال (بدون فایل سرگردان) */
  private async deleteOriginalsOf(keys: (string | null | undefined)[]): Promise<void> {
    for (const key of keys) {
      if (!key) continue;
      try {
        await unlink(join(this.originalsRoot(), key)).catch(() => undefined);
      } catch {
        /* بهترین‌حال */
      }
    }
  }

  /** حذف همه فایل‌های دیگرِ همان اسلات (ذخیره‌سازی بهترین‌حال). */
  private async removeSiblings(model: RelatedModel, modelId: string, fieldKey: string, keepId: string): Promise<void> {
    const stale = await this.prisma.file.findMany({
      where: { relatedModel: model, relatedId: modelId, fieldKey, id: { not: keepId } },
      select: { id: true, storageKey: true, thumbStorageKey: true, metadata: true },
    });
    for (const f of stale) {
      try {
        if (f.storageKey) await this.driver.delete(f.storageKey);
        if (f.thumbStorageKey) await this.driver.delete(f.thumbStorageKey).catch(() => undefined);
      } catch {
        /* پاک‌سازی ذخیره‌سازی بهترین‌حال — حذف ردیف مهم است */
      }
      // (۲۱-۱۲) اریجینالِ بدون واترمارک هم حذف شود — فایل سرگردان نماند
      await this.deleteOriginalsOf([f.storageKey, (f.metadata as { originalKey?: string } | null)?.originalKey]);
      await this.prisma.file.delete({ where: { id: f.id } }).catch(() => undefined);
    }
  }

  // ─── خواندن ────────────────────────────────────────────────────────────────

  toDto(row: {
    id: string;
    fieldKey: string;
    url: string;
    thumbUrl: string | null;
    description: string | null;
    size: number;
    mimeType: string;
    createdAt: Date;
  }): FileDto {
    return {
      id: row.id,
      fieldKey: row.fieldKey,
      url: row.url,
      thumbUrl: row.thumbUrl,
      description: row.description,
      size: row.size,
      mimeType: row.mimeType,
      createdAt: row.createdAt,
    };
  }

  /** خواندن عمومی با اسلات — اندپوینتی که کلاینت قبل از <img src> می‌زند. */
  async getFileUrl(model: string, modelId: string, key: string): Promise<FileDto> {
    if (!(RELATED_MODELS as readonly string[]).includes(model)) {
      throw AppError.badRequest('مدل معتبر نیست.', 'BAD_MODEL');
    }
    const row = await this.prisma.file.findFirst({
      where: { relatedModel: model, relatedId: modelId, fieldKey: key },
      orderBy: { createdAt: 'desc' },
    });
    if (!row) throw AppError.notFound('فایل یافت نشد.');
    return this.toDto(row);
  }

  /**
   * نقشه گالری گروهی برای payload لیست‌ها (کارت‌های محصول) — یک کوئری in
   * برای کل صفحه، نه یکی برای هر ردیف. (الگوی imach-back)
   */
  async galleryMap(productIds: number[]): Promise<Map<number, FileDto[]>> {
    const map = new Map<number, FileDto[]>();
    if (productIds.length === 0) return map;
    const rows = await this.prisma.file.findMany({
      where: {
        relatedModel: 'Product',
        relatedId: { in: productIds.map((id) => String(id)) },
        fieldKey: 'gallery',
      },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    for (const r of rows) {
      const pid = Number(r.relatedId);
      const list = map.get(pid) ?? [];
      list.push(this.toDto(r));
      map.set(pid, list);
    }
    return map;
  }

  // ─── حذف ────────────────────────────────────────────────────────────────────

  /** «حذف» فرانت (مثلاً X پروفایل) — مالک یا ادمین. */
  async remove(user: AuthUser, fileId: string): Promise<{ ok: true }> {
    oidOr404(fileId);
    const row = await this.prisma.file.findUnique({ where: { id: fileId } });
    if (!row) throw AppError.notFound('فایل یافت نشد.');

    let allowed = user.role === 'ADMIN' || row.ownerId === user.id;
    if (!allowed && row.relatedModel === 'Product' && row.relatedId) {
      const product = await this.prisma.product.findUnique({
        where: { id: Number(row.relatedId) },
        select: { userId: true },
      });
      if (product) allowed = product.userId === user.id;
    }
    if (!allowed) throw AppError.forbidden('شما اجازه‌ی این کار را ندارید.');

    try {
      if (row.storageKey) await this.driver.delete(row.storageKey);
      if (row.thumbStorageKey) await this.driver.delete(row.thumbStorageKey).catch(() => undefined);
    } catch {
      /* بهترین‌حال — ردیف DB مرجع است */
    }
    // (۲۱-۱۲) اریجینالِ بدون واترمارک هم حذف شود — فایل سرگردان نماند
    await this.deleteOriginalsOf([row.storageKey, (row.metadata as { originalKey?: string } | null)?.originalKey]);
    await this.prisma.file.delete({ where: { id: row.id } });
    await this.bustCaches(row.relatedModel as RelatedModel, row.relatedId);
    return { ok: true };
  }

  /** حذف کل گالری یک محصول (هنگام حذف دائمی) — بایت + ردیف. */
  async removeAllForModel(model: RelatedModel, modelId: string): Promise<number> {
    const rows = await this.prisma.file.findMany({
      where: { relatedModel: model, relatedId: modelId },
      select: { id: true, storageKey: true, thumbStorageKey: true, metadata: true },
    });
    // پاک‌سازی ذخیره‌سازی «best-effort و غیرمسدودکننده» — درس تست ۲۸-۱۰: با
    // شبکه لرزان آروان، حذف سنکرون (۲۰s×۴ retry برای هر آبجکت) کل درخواست
    // ادمین را دقیقه‌ها معلق و سپس ۵۰۰ (شکستن پروکسی) می‌کرد، در حالی که
    // سند File منبع حقیقت است و همین‌جا حذف می‌شود؛ آبجکت‌های یتیم روی
    // ذخیره‌سازی بعداً توسط ابزار «آپلودهای یتیم» ادمین جمع می‌شوند.
    for (const f of rows) {
      if (f.storageKey) void this.driver.delete(f.storageKey).catch(() => undefined);
      if (f.thumbStorageKey) void this.driver.delete(f.thumbStorageKey).catch(() => undefined);
      // (۲۱-۱۲) اریجینالِ بدون واترمارک هم حذف شود — فایل سرگردان نماند
      void this.deleteOriginalsOf([
        f.storageKey,
        (f.metadata as { originalKey?: string } | null)?.originalKey,
      ]);
    }
    await this.prisma.file.deleteMany({ where: { relatedModel: model, relatedId: modelId } });
    await this.bustCaches(model, modelId);
    return rows.length;
  }

  // ─── تعویض درجا (دیتا ایمپورت → تصاویر آگهی‌ها) ─────────────────────────────

  /**
   * تعویض تصویر آگهی با «کلید نسخه‌دار تازه» (خواستهٔ مالک ۱۳-۱۱؛ رفع کش ۱۷-۱۱):
   * پاک‌کردن واترمارک پاسکال از تصاویر ایمپورت‌شده. گردش‌کار مالک: فایل اصلی را
   * ذخیره می‌کند → در Paint واترمارک پاسکال را پاک می‌کند → با دکمهٔ «ویرایش
   * عکس» همین‌جا آپلود می‌کند.
   *
   * چرا کلید تازه، نه بازنویسی همان کلید (درس ۱۷-۱۱ «سایت هنوز واترمارک
   * دارد»): کلیدها با Cache-Control: immutable (یک‌ساله) سرو می‌شوند؛
   * بازنویسی بایت‌ها روی همان کلید، پاسخ کش‌شدهٔ قدیمی را در مرورگر، CDN
   * آروان و بهینه‌ساز next/image تا یک سال زنده نگه می‌داشت — هدر کوتاه‌تر
   * روی PUT جدید هم چیزی را نمی‌شکست چون کلاینت اصلاً درخواست تازه نمی‌زد.
   * حالا هر تعویض کلید تازه «name.r<epoch-ms>.ext» در همان پوشه می‌سازد:
   * URL جدید ⇒ همهٔ کش‌ها همان لحظه می‌شکنند و هدر immutable یک‌ساله دوباره
   * صادق است. تامبنیل هم در کلید تازه «name.r<epoch>.ext.thumb.jpg» بازساخته
   * می‌شود؛ کلیدهای قدیمی (main+thumb) بعد از امن‌شدن بایت‌های تازه حذف و
   * کلید قبلی در metadata.replacedFromKey یادآوری می‌شود. ردیف File همان
   * می‌ماند — منبع حقیقت تغییر نمی‌کند.
   *
   * نکته‌ها:
   *   • سیاست ۱۴-۱۱: نسخهٔ ابری واترمارک آیمچ می‌گیرد و آینهٔ لوکال نسخهٔ
   *     تمیزِ ورودی را نگه می‌دارد — پس ورودی این مسیر باید «نسخهٔ تمیز» باشد
   *     (فایل آینهٔ لوکال را ویرایش کنید، نه خروجی واترمارک‌دار ابر را؛
   *     آپلود دوبارهٔ نسخهٔ واترمارک‌دار یعنی واترمارک دوبل).
   *   • فرمت خروجی به پسوند کلید موجود قفل می‌شود تا پوشه/نام صادق بماند؛
   *     PNG شفاف روی کلید jpg با پس‌زمینهٔ سفید flatten می‌شود.
   */
  async replaceInPlace(
    fileId: string,
    file: { buffer: Buffer; mimetype: string; filename: string },
    replacedBy: string,
  ): Promise<FileDto & { replacedAt: string; productId: string | null }> {
    oidOr404(fileId);
    const row = await this.prisma.file.findUnique({ where: { id: fileId } });
    if (!row) throw AppError.notFound('فایل یافت نشد.');
    if (row.relatedModel !== 'Product' || row.fieldKey !== 'gallery') {
      throw AppError.badRequest('تعویض درجا فقط برای تصاویر گالری آگهی تعریف شده است.', 'NOT_GALLERY');
    }
    if (!row.storageKey) {
      throw AppError.badRequest('این فایل کلید ذخیره‌سازی ندارد و قابل تعویض درجا نیست.', 'NO_STORAGE_KEY');
    }
    if (file.buffer.length > storage.MAX_FILE_SIZE) {
      throw AppError.badRequest(
        `حجم فایل نباید از ${Math.floor(storage.MAX_FILE_SIZE / 1024 / 1024)} مگابایت بیشتر باشد.`,
        'FILE_TOO_LARGE',
      );
    }
    if (file.buffer.length < MIN_IMAGE_BYTES) {
      throw AppError.badRequest('حجم تصویر بسیار کم است.', 'FILE_TOO_SMALL');
    }
    if (!(ALLOWED_MIME as readonly string[]).includes(file.mimetype)) {
      throw AppError.badRequest('این نوع فایل پشتیبانی نمی‌شود.', 'FILE_TYPE_NOT_ALLOWED');
    }

    // فرمت خروجی = پسوند کلید موجود (پوشه/نام صادق می‌ماند)
    const keyExt = row.storageKey.split('.').pop()?.toLowerCase();
    const format: 'jpeg' | 'png' | 'webp' = keyExt === 'png' ? 'png' : keyExt === 'webp' ? 'webp' : 'jpeg';
    const processed = await this.processReplacement(file.buffer, format);
    if (processed.width > 0 && processed.width < MIN_IMAGE_WIDTH) {
      throw AppError.badRequest(`عرض تصویر باید حداقل ${MIN_IMAGE_WIDTH} پیکسل باشد.`, 'IMAGE_TOO_SMALL');
    }

    // کلیدهای تازهٔ نسخه‌دار در همان پوشه — URL جدید، کش‌ها فوری می‌شکنند (۱۷-۱۱)
    const oldMainKey = row.storageKey;
    const oldThumbKey = row.thumbStorageKey;
    const mainKey = this.versionedKey(oldMainKey);
    const thumbKeyTarget = `${mainKey}.thumb.jpg`;

    // ابر = واترمارک‌دار · آینهٔ لوکال = تمیز (سیاست ۱۴-۱۱) — عین upload()؛
    // هدر کش = پیش‌فرض immutable یک‌سالهٔ درایور، چون کلید تازه هرگز عوض نمی‌شود
    const [url, thumbUrl] = await Promise.all([
      this.driver.put(mainKey, processed.main, processed.mimeType, undefined, processed.mainClean),
      processed.thumb
        ? this.driver
            .put(thumbKeyTarget, processed.thumb, 'image/jpeg', undefined, processed.thumbClean)
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    const thumbKey = thumbUrl ? thumbKeyTarget : null;

    const now = new Date();
    const metadata = {
      ...((row.metadata as Record<string, unknown> | null) ?? {}),
      originalSize: file.buffer.length,
      width: processed.width,
      height: processed.height,
      replacedAt: now.toISOString(),
      replacedBy,
      // نسخهٔ ابری واترمارک دارد؟ (سیاست ۱۴-۱۱ — آینهٔ لوکال همیشه تمیز است)
      watermarked: processed.watermarked,
      // (۲۱-۱۲) کلید اریجینالِ تمیزِ همین نسخه — عین سیاست آپلود/ایمپورت
      ...(processed.watermarked ? { originalKey: mainKey } : {}),
      // کلید اصلیِ قبل از این تعویض — رد پای تاریخچه (رفع کش ۱۷-۱۱)
      replacedFromKey: oldMainKey,
    };
    const updated = await this.prisma.file.update({
      where: { id: row.id },
      data: {
        size: processed.main.length,
        mimeType: processed.mimeType,
        url,
        storageKey: mainKey,
        thumbUrl,
        thumbStorageKey: thumbKey,
        metadata: metadata as unknown as object,
        // تعویض درجا = پاک‌سازی واترمارک (گردش‌کار رسمی همین صفحه): نسخهٔ
        // تازه تمیز است → از صف شکار خارج و با مهر «اصلاح شد» به تب
        // «اصلاح واترمارک» می‌رود (خواستهٔ مالک ۱۹-۱۱) — هم برای مسیر دستی
        // (Paint) و هم ربات AI که همین اندپوینت/الگو را صدا می‌زند.
        // (۲۱-۱۱) مهر بررسی هم می‌خورد — تعویض‌شده یعنی بررسی‌شده+اصلاح‌شده؛
        // دیگر هرگز در صفحهٔ بررسیِ تصاویر لود نمی‌شود.
        hasWatermark: false,
        watermarkReviewedAt: now,
        watermarkFixedAt: now,
      },
    });

    // (۲۱-۱۲) اریجینالِ تمیزِ نسخهٔ تازه — فقط اگر واترمارک واقعاً نشسته
    if (processed.watermarked && processed.mainClean) {
      await this.writeOriginalClean(mainKey, processed.mainClean);
    }

    // بایت‌های تازه امن شدند (PUT + DB) — حالا کلیدهای قدیمی را بهترین‌حال حذف کن؛
    // ردیف DB منبع حقیقت است و از این به بعد فقط کلید تازه را اشاره می‌کند
    if (oldMainKey !== mainKey) {
      await this.driver.delete(oldMainKey).catch(() => undefined);
    }
    if (oldThumbKey && oldThumbKey !== thumbKeyTarget) {
      await this.driver.delete(oldThumbKey).catch(() => undefined);
    }
    // (۲۱-۱۲) اریجینال‌های قدیمی هم پاک شوند — هیچ فایل سرگردانی نماند
    await this.deleteOriginalsOf([
      oldMainKey,
      (row.metadata as { originalKey?: string } | null)?.originalKey,
    ]);

    await this.bustCaches('Product', row.relatedId);
    return { ...this.toDto(updated), replacedAt: now.toISOString(), productId: row.relatedId };
  }

  /**
   * کلید تازهٔ «نسخه‌دار» برای تعویض تصویر — name.r<epoch-ms>.ext در همان پوشه.
   * کلیدهای قبلی immutable (یک‌ساله) کش شده‌اند؛ فقط کلید تازه/URL تازه است که
   * کش مرورگر/CDN/بهینه‌ساز را همان لحظه می‌شکند (رفع ۱۷-۱۱).
   */
  private versionedKey(key: string): string {
    const slash = key.lastIndexOf('/');
    const dot = key.lastIndexOf('.');
    if (dot > slash) {
      return `${key.slice(0, dot)}.r${Date.now()}.${key.slice(dot + 1)}`;
    }
    return `${key}.r${Date.now()}`;
  }

  /**
   * پایپ‌لاین تعویض درجا — عین processFile ولی با فرمت قفل‌شده به پسوند کلید.
   * سیاست ۱۴-۱۱: نسخهٔ ابری لایهٔ واترمارک می‌گیرد و نسخهٔ معادلِ تمیز برای
   * آینهٔ لوکال برمی‌گردد (mainClean/thumbClean) — ورودی باید نسخهٔ تمیز باشد.
   * تصویر نامفهوم اینجا «رد» می‌شود — نوشتن بایت خراب روی کلید یک فایل سالم
   * قابل قبول نیست (برخلاف آپلود اولیه که fallback دارد).
   */
  private async processReplacement(
    buffer: Buffer,
    format: 'jpeg' | 'png' | 'webp',
  ): Promise<{
    main: Buffer;
    mainClean: Buffer;
    thumb: Buffer;
    thumbClean: Buffer;
    width: number;
    height: number;
    mimeType: string;
    watermarked: boolean;
  }> {
    const sharp = (await import('sharp')).default;
    const meta = await sharp(buffer).metadata().catch(() => null);
    if (!meta?.width || !meta?.height) {
      throw AppError.badRequest('تصویر قابل پردازش نیست.', 'BAD_IMAGE');
    }
    const flatten = format === 'jpeg' && !!meta.hasAlpha;

    // لایهٔ واترمارک — فقط برای نسخهٔ ابری (سیاست ۱۴-۱۱)؛ این متد فقط برای
    // گالری آگهی‌ها صدا زده می‌شود، پس شرط «Product» اینجا ذاتی است.
    const mainFit = UploadsService.fittedSize(meta, UploadsService.MAIN_MAX_WIDTH, UploadsService.MAIN_MAX_WIDTH);
    const wmMain = storage.WATERMARK_ENABLED ? await this.watermarkLayer(mainFit.w, mainFit.h) : null;
    const thumbFit = UploadsService.fittedSize(meta, UploadsService.THUMB_MAX_WIDTH, UploadsService.THUMB_MAX_WIDTH);
    const wmThumb = storage.WATERMARK_ENABLED ? await this.watermarkLayer(thumbFit.w, thumbFit.h) : null;

    const buildMain = (quality: number | undefined, wm: Buffer | null) => {
      let p = sharp(buffer)
        .rotate()
        .resize(UploadsService.MAIN_MAX_WIDTH, UploadsService.MAIN_MAX_WIDTH, { fit: 'inside', withoutEnlargement: true });
      if (flatten) p = p.flatten({ background: '#ffffff' });
      if (wm) p = p.composite([{ input: wm, left: 0, top: 0 }]);
      return p.toFormat(
        format,
        format === 'png'
          ? { compressionLevel: 9 }
          : format === 'webp'
            ? { quality: quality ?? 84 }
            : { quality: quality ?? 84, mozjpeg: true },
      );
    };

    // پلهٔ فشرده‌سازی عین processFile — برای هر دو نسخه جداگانه اجرا می‌شود
    const encodeMain = async (wm: Buffer | null): Promise<Buffer> => {
      let out = await buildMain(undefined, wm).toBuffer();
      // پله‌ای فشرده‌تر تا زیر سقف (فقط jpeg/webp؛ png شفاف دست نمی‌خورد)
      if (format !== 'png' && out.length > UploadsService.MAIN_MAX_BYTES) {
        for (const quality of [78, 72, 66, 60, 54, 48]) {
          out = await buildMain(quality, wm).toBuffer();
          if (out.length <= UploadsService.MAIN_MAX_BYTES) break;
        }
      }
      return out;
    };
    const main = await encodeMain(wmMain); // نسخهٔ ابری — واترمارک‌دار
    // نسخهٔ تمیز فقط وقتی انکود می‌شود که مصرف‌کننده دارد (آینهٔ لوکال روشن) — ۱۵-۱۱
    const mainClean = wmMain && storage.MIRROR_LOCAL ? await encodeMain(null) : main;

    const buildThumb = async (wm: Buffer | null): Promise<Buffer> => {
      let p = sharp(buffer)
        .rotate()
        .resize(UploadsService.THUMB_MAX_WIDTH, UploadsService.THUMB_MAX_WIDTH, { fit: 'inside', withoutEnlargement: true });
      if (flatten) p = p.flatten({ background: '#ffffff' });
      if (wm) p = p.composite([{ input: wm, left: 0, top: 0 }]);
      return p.toFormat('jpeg', { quality: 78, mozjpeg: true }).toBuffer(); // تامبنیل همیشه jpeg
    };
    const thumb = await buildThumb(wmThumb);
    const thumbClean = wmThumb && storage.MIRROR_LOCAL ? await buildThumb(null) : thumb;

    const out = await sharp(main).metadata();
    return {
      main,
      mainClean,
      thumb,
      thumbClean,
      width: out.width ?? 0,
      height: out.height ?? 0,
      mimeType: format === 'jpeg' ? 'image/jpeg' : format === 'png' ? 'image/png' : 'image/webp',
      watermarked: !!wmMain,
    };
  }

  // ─── انسجام کش ──────────────────────────────────────────────────────────────

  /** عوض‌شدن گالری باید فوراً لیست‌های کش‌شده را تازه کند. */
  private async bustCaches(model: RelatedModel, modelId: string | null): Promise<void> {
    try {
      if (model === 'Product' && modelId) {
        this.cache.invalidateTag(`product:${modelId}`);
        // گالری آگهی در پروفایل عمومی فروشنده هم دیده می‌شود (۱۷-۱۱) —
        // کش seller:<userName> هم باید بشکند، نه فقط product:<id>
        if (/^\d+$/.test(modelId)) {
          const product = await this.prisma.product.findUnique({
            where: { id: Number(modelId) },
            select: { userId: true },
          });
          if (product) {
            const owner = await this.prisma.user.findUnique({
              where: { id: product.userId },
              select: { userName: true },
            });
            if (owner?.userName) this.cache.invalidateTag(`seller:${owner.userName.trim()}`);
          }
        }
      }
      if (model === 'User' && modelId) {
        // آواتار/گالری/گواهی کاربر — کش پروفایل عمومی فروشنده هم بشکند
        const owner = await this.prisma.user.findUnique({
          where: { id: modelId },
          select: { userName: true },
        });
        if (owner?.userName) this.cache.invalidateTag(`seller:${owner.userName.trim()}`);
      }
      this.cache.invalidateTag('products');
    } catch {
      /* غیرمسدودکننده */
    }
  }

  // ─── ادمین: عروسک‌ها و مصرف ────────────────────────────────────────────────

  /**
   * عروسک = ردیف‌هایی که موجودیت‌شان رفته (dangling) یا هرگز به مدل نچسبیدند
   * (staged گذشته از TTL). چک‌های dangling محدودند (۱۰۰۰ ردیف اخیر) تا
   * اندپوینت در مقیاس میلیونها ارزان بماند.
   */
  async listOrphans(limit = 100) {
    const cutoff = new Date(Date.now() - FILES_STAGING_TTL_DAYS * 86_400_000);

    const staged = await this.prisma.file.findMany({
      where: { relatedId: null, createdAt: { lt: cutoff } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const recent = await this.prisma.file.findMany({
      where: { relatedId: { not: null } },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });

    const dangling: typeof recent = [];
    const userIds = new Set<string>();
    const productIds = new Set<number>();
    for (const f of recent) {
      if (f.relatedModel === 'User') userIds.add(f.relatedId!);
      else if (f.relatedModel === 'Product') productIds.add(Number(f.relatedId));
    }
    const [userRows, productRows] = await Promise.all([
      userIds.size
        ? this.prisma.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true } })
        : [],
      productIds.size
        ? this.prisma.product.findMany({ where: { id: { in: [...productIds] } }, select: { id: true } })
        : [],
    ]);
    const userSet = new Set(userRows.map((r) => r.id));
    const productSet = new Set(productRows.map((r) => r.id));
    for (const f of recent) {
      const ok =
        f.relatedModel === 'User'
          ? userSet.has(f.relatedId!)
          : f.relatedModel === 'Product'
            ? productSet.has(Number(f.relatedId))
            : false;
      if (!ok) dangling.push(f);
    }

    return { staged: staged.map((r) => this.toDto(r)), dangling: dangling.map((r) => this.toDto(r)) };
  }

  /** حذف ردیف‌های عروسک (+ بایت‌ها بهترین‌حال) با id، یا همه وقتی ids نیست. */
  async deleteOrphans(ids?: string[]): Promise<{ deleted: number }> {
    const { staged, dangling } = await this.listOrphans(1000);
    const all = [...staged, ...dangling];
    const targets = ids && ids.length > 0 ? all.filter((f) => ids.includes(f.id)) : all;
    for (const f of targets) {
      if (!OID_RE.test(f.id)) continue;
      // کلیدهای ذخیره‌سازی هرگز از سرویس بیرون نمی‌روند — دوباره با id بگیر
      const row = await this.prisma.file.findUnique({
        where: { id: f.id },
        select: { storageKey: true, thumbStorageKey: true, metadata: true },
      });
      if (row) {
        try {
          if (row.storageKey) await this.driver.delete(row.storageKey);
          if (row.thumbStorageKey) await this.driver.delete(row.thumbStorageKey).catch(() => undefined);
        } catch {
          /* بهترین‌حال */
        }
        // (۲۱-۱۲) اریجینالِ بدون واترمارک هم حذف شود — فایل سرگردان نماند
        await this.deleteOriginalsOf([
          row.storageKey,
          (row.metadata as { originalKey?: string } | null)?.originalKey,
        ]);
      }
      await this.prisma.file.delete({ where: { id: f.id } }).catch(() => undefined);
    }
    return { deleted: targets.length };
  }

  /** مصرف ذخیره‌سازی هر کاربر (خواسته کاربر: «هر کاربر چقدر حجم مصرف کرده»). */
  async usage(limit = 50) {
    const grouped = await this.prisma.file.groupBy({
      by: ['ownerId'],
      _sum: { size: true },
      _count: { id: true },
      orderBy: { _sum: { size: 'desc' } },
      take: limit,
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: grouped.map((g) => g.ownerId) } },
      select: { id: true, userName: true, firstName: true, lastName: true, phone: true },
    });
    const nameOf = new Map(users.map((u) => [u.id, u]));
    return grouped.map((g) => {
      const u = nameOf.get(g.ownerId);
      return {
        ownerId: g.ownerId,
        userName: u?.userName ?? '—',
        name: `${u?.firstName ?? ''} ${u?.lastName ?? ''}`.trim() || '—',
        phone: u?.phone ?? '',
        files: g._count.id,
        bytes: g._sum.size ?? 0,
      };
    });
  }
}

/** یک پارت multipart از @fastify/multipart — فیلد یا فایل (هر ترتیبی) */
interface MultipartPart {
  type?: 'field' | 'file';
  fieldname?: string;
  value?: unknown;
  mimetype?: string;
  filename?: string;
  toBuffer: () => Promise<Buffer>;
}
