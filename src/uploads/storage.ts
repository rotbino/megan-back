/**
 * ─── درایورهای ذخیره‌سازی ─────────────────────────────────────────────────────
 * یک اینترفیس کوچک، سه پیاده‌سازی (پورت از imach-back):
 *
 *   • ArvanStorage — object storage سازگار S3 (آروان). اشیا public-read با
 *     هدر کش immutable نوشته می‌شوند تا کلاینت بایت‌ها را مستقیم از CDN بگیرد —
 *     API هرگز بدنه فایل را پروکسی نمی‌کند (سرعت).
 *   • LocalStorage — دیسک ساده زیر UPLOAD_PATH با @fastify/static.
 *     «بعدا با کمترین هزینه قابل سوییچ باشه» یعنی یک env، نه بازنویسی.
 *   • MirroredStorage — آروان + کپی همزمان روی دیسک با همان کلید
 *     (خواستهٔ مالک ۱۳-۱۱: بک‌آپ/بانک کاری لوکال فولدر uploads).
 *
 * سطح درایور عمداً حداقلی است (put/delete) تا افزودن S3/MinIO/B2 بعدا یک فایل
 * باشد. جدول File مقدار storageKey را نگه می‌دارد تا تعویض پروایدر هیچ ردیفی
 * را سرگردان نکند — کلیدهای پروایدر قبلی همچنان حذف می‌شوند.
 */

import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { mkdir, writeFile, unlink, readdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { env, storage } from '../common/config/env';

export interface StorageDriver {
  /**
   * ذخیره بایت‌ها؛ URL عمومی مستقیم را برمی‌گرداند.
   * cacheControl اختیاری — پیش‌فرض «immutable یک‌ساله» است چون کلیدها یکتا و
   * تغییرناپذیرند. تعویض تصویر هم از ۱۷-۱۱ کلید تازهٔ نسخه‌دار می‌سازد، پس
   * دیگر هیچ مسیری بایت‌های تازه روی کلید قدیمی نمی‌نویسد.
   *
   * mirrorBody اختیاری (خواستهٔ مالک ۱۴-۱۱): بایت‌های «معادل بدون واترمارک»
   * برای آینهٔ لوکال — درایور آینه‌دار، ابر را با body و دیسک را با
   * mirrorBody می‌نویسد تا نسخهٔ لوکال «سورس تمیز» بماند؛ درایورهای بدون
   * آینه آن را نادیده می‌گیرند (ابر همان body را می‌گیرد).
   */
  put(key: string, body: Buffer, contentType: string, cacheControl?: string, mirrorBody?: Buffer): Promise<string>;
  /** حذف بهترین‌حال — خطای ذخیره‌سازی هرگز جریان اصلی را نمی‌شکند. */
  delete(key: string): Promise<void>;
  /** اگر URL مال همین درایور باشد کلید ذخیره‌سازی‌اش را بده — برای پاک‌سازی
   *  ردیف‌های قدیمی که storageKey ندارند (ایمپورت‌های پیشینی). */
  urlToKey(url: string): string | null;
  /** حذف همهٔ اشیا زیر یک پیشوند (پوشهٔ قدیمی buskool/ و…) — تعداد حذف‌شده‌ها. */
  deletePrefix(prefix: string): Promise<number>;
}

// ─── Arvan (سازگار S3) ───────────────────────────────────────────────────────

class ArvanStorage implements StorageDriver {
  private readonly client: S3Client;
  private readonly bucket: string;
  /** پایه URLهای عمومی — باکت داخل هاست است. */
  private readonly publicBase: string;

  constructor() {
    const { ARVAN_ENDPOINT, ARVAN_REGION, ARVAN_ACCESS_KEY, ARVAN_SECRET_KEY, ARVAN_BUCKET_NAME } = storage;
    if (!ARVAN_ENDPOINT || !ARVAN_ACCESS_KEY || !ARVAN_SECRET_KEY || !ARVAN_BUCKET_NAME) {
      throw new Error('STORAGE_DRIVER=arvan اما متغیرهای ARVAN_* تنظیم نشده‌اند');
    }

    // ARVAN_ENDPOINT ممکن است virtual-hosted باشد (باکت در هاست، مثل
    // https://<bucket>.s3.<region>.arvanstorage.ir) یا endpoint ساده. SDK با
    // forcePathStyle همیشه باکت را به‌عنوان سگمنت مسیر اضافه می‌کند، پس endpoint
    // API نباید باکت داشته باشد — اما URL عمومی هر شکلی را که اکانت استفاده
    // می‌کند نگه می‌دارد.
    const url = new URL(ARVAN_ENDPOINT);
    const bucketHosted = url.hostname.startsWith(`${ARVAN_BUCKET_NAME}.`);
    const apiHost = bucketHosted ? url.hostname.slice(ARVAN_BUCKET_NAME.length + 1) : url.hostname;
    this.bucket = ARVAN_BUCKET_NAME;
    this.publicBase = bucketHosted
      ? `${url.protocol}//${url.hostname}`.replace(/\/$/, '')
      : `${url.protocol}//${url.hostname}/${ARVAN_BUCKET_NAME}`.replace(/\/+$/, '');

    this.client = new S3Client({
      endpoint: `${url.protocol}//${apiHost}`,
      region: ARVAN_REGION || 'us-east-1',
      credentials: { accessKeyId: ARVAN_ACCESS_KEY, secretAccessKey: ARVAN_SECRET_KEY },
      forcePathStyle: true,
      // ── سخت‌گیری شبکه (درس تست ۲۸-۱۰-۲۰۲۶): ──
      // مسیر اینترنت به آروان (یا هر S3 دیگری) می‌تواند بی‌سروصدا هنگ کند
      // (اتصال TCP برقرار می‌شود اما پاسک پاسخ نمی‌دهد). بدون timeout، آپلود
      // دقیقه‌ها معلق می‌ماند و کلاینت/proxy خطای ۵۰۰ می‌گیرد در حالی که سرور
      // دیرتر موفق می‌شود → ردیف‌های تکراری و تجربه خراب.
      // با timeout کوتاه + retry خودکار SDK، اتصال معلق سریع قطع و تلاش مجدد
      // روی اتصال تازه انجام می‌شود (رفع ریشه‌ای هنگ آپلود).
      requestHandler: {
        requestTimeout: 20_000, // هر تلاش PUT/DELETE حداکثر ۲۰ ثانیه
        connectionTimeout: 8_000, // برقراری اتصال حداکثر ۸ ثانیه
        // آپلودها body کامل دارند → محدودیت هم‌زمانی پیش‌فرض کافی است
      },
      // ۴ تلاش (۱ + ۳ retry با backoff نمایی SDK) — پایداری در شبکه لرزان
      maxAttempts: 4,
    });
  }

  async put(key: string, body: Buffer, contentType: string, cacheControl?: string): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ACL: 'public-read',
        // کلیدها یکتا و تغییرناپذیرند — immutable یک‌ساله؛ تعویض تصویر هم
        // از ۱۷-۱۱ کلید تازهٔ نسخه‌دار می‌سازد، نه بازنویسی همین کلید را
        CacheControl: cacheControl ?? 'public, max-age=31536000, immutable',
      }),
    );
    return `${this.publicBase}/${key}`;
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  urlToKey(url: string): string | null {
    const base = `${this.publicBase}/`;
    return url.startsWith(base) ? url.slice(base.length) : null;
  }

  async deletePrefix(prefix: string): Promise<number> {
    let deleted = 0;
    let token: string | undefined;
    do {
      const listed = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      const objects = (listed.Contents ?? [])
        .map((o) => ({ Key: o.Key }))
        .filter((o): o is { Key: string } => typeof o.Key === 'string');
      if (objects.length > 0) {
        // حذف دسته‌ای — تا ۱۰۰۰ آبجکت در هر فراخوانی (سقف S3)
        await this.client.send(
          new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: objects } }),
        );
        deleted += objects.length;
      }
      token = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (token);
    return deleted;
  }
}

// ─── دیسک local ──────────────────────────────────────────────────────────────

class LocalStorage implements StorageDriver {
  private readonly root: string;
  private readonly base: string;

  constructor() {
    // resolve از ریشهٔ ریپو (src/uploads → دو بالا)، نه cwd پروسه — روی
    // سرور pm2 از dist اجرا می‌شود و بدون این فایل‌ها وسط dist می‌نشینند
    // و با هر build پاک می‌شوند (خواستهٔ مالک ۲۰-۱۲: «به هیچ عنوان نه dist»).
    this.root = resolve(__dirname, '..', '..', storage.UPLOAD_PATH);
    // در dev مبدا API کافی است؛ پشت پروکسی PUBLIC_BASE_URL را تنظیم کنید.
    this.base = `${(storage.PUBLIC_BASE_URL || `http://localhost:${env.PORT}`).replace(/\/$/, '')}/uploads`;
  }

  private path(key: string): string {
    // کلیدها را خودمان می‌سازیم (ورودی کاربر نیست) — باز هم traversal را رد کن
    if (key.includes('..')) throw new Error('invalid storage key');
    return join(this.root, key);
  }

  async put(key: string, body: Buffer, _contentType: string): Promise<string> {
    const file = this.path(key);
    // dirname آگاه از سکو (سکو=OS) است. محاسبهٔ دستی قبلی «تا آخرین /» روی
    // ویندوز که جداکنندهٔ مسیر \ است lastIndexOf('/') = ‎-۱ می‌داد و
    // slice(0, -1) یعنی «کل مسیر منهای یک کاراکتر آخر» → برای هر فایل یک
    // پوشهٔ خالی هم‌نامِ فایلِ منهای حرف آخر (X.jpg → پوشهٔ X.jp) ساخته می‌شد.
    // (باگ دیده‌شده روی ماشین مالک؛ پاک‌سازی: mirror-cleanup-empty-dirs.mjs)
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
    return `${this.base}/${key}`;
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.path(key));
    } catch {
      /* قبلاً رفته — مشکلی نیست */
    }
  }

  urlToKey(url: string): string | null {
    const base = `${this.base}/`;
    return url.startsWith(base) ? url.slice(base.length) : null;
  }

  async deletePrefix(prefix: string): Promise<number> {
    const dir = this.path(prefix.replace(/\/+$/, ''));
    let removed = 0;
    const walk = async (d: string): Promise<void> => {
      for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
        if (e.isDirectory()) await walk(join(d, e.name));
        else removed++;
      }
    };
    await walk(dir);
    await rm(dir, { recursive: true, force: true });
    return removed;
  }
}

// ─── آینهٔ لوکال درایور ابری (خواستهٔ مالک ۱۳-۱۱) ─────────────────────────────
// «موقع ایمپورت غیر از اینکه تصاویر بصورت آنلاین در ابرآروان ذخیره میشه، در
// محل ذخیرهٔ کد بک‌اند هم ذخیره بشه در فولدر آپلودز، دقیقاً همون مسیر و همون
// اسم.» این پوشش دقیقاً همین کار را می‌کند: درایور اصلی (آروان) مرجع URL و
// منبع حقیقت است؛ همان بایت‌ها با همان کلید (مسیر/نام فایل) روی دیسک زیر
// UPLOAD_PATH هم می‌نشینند. چون از buildStorage می‌گذرد، «همهٔ» نوشتن‌ها را
// می‌گیرد: آپلود عادی کاربر، ingestExternal ایمپورتر (گالری + آواتار)،
// تعویض درجای تصاویر آگهی‌ها، پیوست چت/پشتیبانی و … — نه فقط ایمپورت.
//
// سیاست خطا: آینه بهترین‌حال است — خطای دیسک هرگز عملیات اصلی را نمی‌شکند
// (آپلود موفق می‌ماند، فقط هشدار لاگ می‌شود)؛ حذف/پاک‌سازی هر دو طرف را
// «بی‌صدا» بهترین‌حال انجام می‌دهد تا نسخهٔ مرده روی دیسک نماند.
//
// سیاست واترمارک (خواستهٔ مالک ۱۴-۱۱): تصاویر آگهی روی ابر واترمارک‌دار و
// روی دیسک بدون واترمارک نوشته می‌شوند — سرویس هر دو نسخه را می‌سازد و
// نسخهٔ تمیز را به‌عنوان mirrorBody به put می‌دهد؛ دیسک «سورس تمیز» مالک
// است تا اگر روزی واترمارک عوض شد، عکس اصلی موجود و نسخهٔ ابری از نو
// ساخته شدنی باشد. فایل‌های بدون واترمارک (آواتار/مدارک/چت/…) همچنان
// یک‌نسخه‌ای‌اند و mirrorBody برایشان ارسال نمی‌شود.

class MirroredStorage implements StorageDriver {
  constructor(
    private readonly primary: StorageDriver,
    private readonly mirror: LocalStorage,
  ) {}

  async put(key: string, body: Buffer, contentType: string, cacheControl?: string, mirrorBody?: Buffer): Promise<string> {
    // اول ابر — URL مرجع همین است؛ اگر ابر شکست خورد کل عملیات شکست خورده
    const url = await this.primary.put(key, body, contentType, cacheControl);
    // بعد دیسک — بهترین‌حال؛ مالک باید از هشدار باخبر شود ولی آپلود سالم بماند.
    // mirrorBody = نسخهٔ معادل بدون واترمارک (سیاست ۱۴-۱۱) — دیسک سورس تمیز است.
    try {
      await this.mirror.put(key, mirrorBody ?? body, contentType);
    } catch (err) {
      console.warn(`[storage] آینهٔ لوکال نتوانست بنویسد «${key}»: ${(err as Error).message}`);
    }
    return url;
  }

  async delete(key: string): Promise<void> {
    await this.primary.delete(key);
    await this.mirror.delete(key).catch(() => undefined);
  }

  urlToKey(url: string): string | null {
    // URLهای ثبت‌شده در DB همیشه مال درایور اصلی‌اند؛ آینه فقط خوانده می‌شود
    return this.primary.urlToKey(url) ?? this.mirror.urlToKey(url);
  }

  async deletePrefix(prefix: string): Promise<number> {
    const deleted = await this.primary.deletePrefix(prefix);
    await this.mirror.deletePrefix(prefix).catch(() => 0);
    return deleted;
  }
}

// ─── دوگانه: دیسک پارس‌پک + آروان (خواستهٔ مالک ۳۰-۱۲) ────────────────────────
// «پارس‌پک فقط بک‌آپ نیست — با سوییچ IMAGE_SOURCE ممکن است روزی کامل به آن
// برگردیم. پس هر تصویر تازه (آواتار ثبت‌نام، گالری آگهی، تعویض تصویر، پیوست
// چت/پشتیبانی، ایمپورت) باید همان لحظه در هر دو باشد. اصل کار آروان است: تا
// PUT آروان موفق نشود آپلود تمام نمی‌شود (سقف ۲۰ث + ۴ تلاش SDK) و به محض
// موفقیت، ثبت آگهی ادامه می‌یابد؛ کپی دیسک پارس‌پک در همان لحظه «موازی»
// نوشته می‌شود — چند میلی‌ثانیه است، چیزی به زمان پاسخ اضافه نمی‌کند و در
// عوض تضمین می‌کند تصویر بلافاصله در هر دو مود نمایش (arvan|local) سالم
// دیده شود. خطای دیسک هرگز آپلودِ سالم ابری را نمی‌شکند — هشدار سنگین
// داده می‌شود تا دستِ ادمین برسد.»
//
// URL ذخیره‌شده «نسبی» است (/uploads/<key>) — همان قرارداد مهاجرت ۲۹-۱۲؛
// سوییچر نمایش فرانت (IMAGE_SOURCE=arvan|local در src/lib/image-host.ts)
// از این پس روی ردیف‌های تازه هم کار می‌کند. حذف/پاک‌سازی هر دو طرف را
// می‌گیرد؛ urlToKey هر سه شکل (نسبی، مطلقِ دیسک، مطلقِ آروان) را می‌فهمد
// تا پاک‌سازی ردیف‌های قدیمیِ بی-storageKey هم درست بماند.

class DualStorage implements StorageDriver {
  constructor(
    private readonly disk: LocalStorage,
    private readonly cloud: ArvanStorage,
  ) {}

  async put(key: string, body: Buffer, contentType: string, cacheControl?: string, mirrorBody?: Buffer): Promise<string> {
    // دیسک پارس‌پک — موازی شروع می‌شود؛ mirrorBody (نسخهٔ بدون واترمارک،
    // سیاست ۱۴-۱۱) اگر باشد همان روی دیسک می‌نشیند؛ خطا فقط هشدار است.
    const diskPut = this.disk.put(key, mirrorBody ?? body, contentType).catch((err: Error) => {
      console.error(`[storage] ⚠ کپی پارس‌پک «${key}» نتوانست روی دیسک بنشیند: ${err.message}`);
      return null as string | null;
    });
    // آروان — اصلِ کار؛ شکستش یعنی کل آپلود شکست (کاربر دوباره تلاش می‌کند)
    await this.cloud.put(key, body, contentType, cacheControl);
    // چند میلی‌ثانیه — تا اینجا معمولاً تمام شده؛ فقط برای اطمینان صبر می‌کنیم
    await diskPut;
    return `/uploads/${key}`;
  }

  async delete(key: string): Promise<void> {
    // «حذف بهترین‌حال» — هر دو طرف، بدون شکستن جریان اصلی
    await this.cloud.delete(key).catch(() => undefined);
    await this.disk.delete(key).catch(() => undefined);
  }

  urlToKey(url: string): string | null {
    if (url.startsWith('/uploads/')) return url.slice('/uploads/'.length);
    return this.disk.urlToKey(url) ?? this.cloud.urlToKey(url);
  }

  async deletePrefix(prefix: string): Promise<number> {
    const cloud = await this.cloud.deletePrefix(prefix).catch(() => 0);
    const disk = await this.disk.deletePrefix(prefix).catch(() => 0);
    return Math.max(cloud, disk);
  }
}

/** کلیدهای آروان کامل‌اند؟ — درست است دوگانه فعال شود، غلط است تک‌نسخه بماند. */
function arvanConfigured(): boolean {
  return !!(
    storage.ARVAN_ENDPOINT &&
    storage.ARVAN_ACCESS_KEY &&
    storage.ARVAN_SECRET_KEY &&
    storage.ARVAN_BUCKET_NAME
  );
}

/** در بوت ساخته می‌شود؛ STORAGE_DRIVER=arvan بدون credentials فوری می‌شکند. */
export function buildStorage(): StorageDriver {
  if (storage.DRIVER === 'local') {
    const disk = new LocalStorage();
    // (۳۰-۱۲) ذخیرهٔ دوگانهٔ دیسک+آروان روی درایور local — پیش‌فرض روشن؛
    // کلیدهای ناقص فقط هشدار می‌دهند و آپلود تک‌نسخهٔ دیسکی ادامه می‌یابد.
    if (storage.DUAL_ARVAN) {
      if (arvanConfigured()) {
        console.log('[storage] درایور دوگانه فعال: هر آپلود هم‌زمان روی دیسک پارس‌پک و باکت آروان می‌نشیند (URL نسبی /uploads).');
        return new DualStorage(disk, new ArvanStorage());
      }
      console.warn('[storage] ⚠ STORAGE_DUAL_ARVAN روشن است ولی ARVAN_* ناقص است — آپلودها فقط روی دیسک می‌نشینند (فقط-پارس‌پک؛ نسخهٔ آروان مفقود!).');
    }
    return disk;
  }
  const arvan = new ArvanStorage();
  // آینهٔ لوکال (پیش‌فرض روشن) — بایت‌ها هم روی آروان هم زیر UPLOAD_PATH
  return storage.MIRROR_LOCAL ? new MirroredStorage(arvan, new LocalStorage()) : arvan;
}

/** ریشهٔ uploads — resolve از دایرکتوری «این فایلِ کامپایل‌شده»، نه cwd پروسه.
 *  عمق فایل‌های کامپایل‌شده فرق دارد (dist/main.js یک پوشه، dist/uploads دو،
 *  dist/admin/atlas-transfer سه)؛ فقط این تابع تک‌معنا ریشه را می‌دهد تا سرو
 *  (fastify-static در main.ts)، آپلود (LocalStorage) و انتقال اطلس همیشه
 *  از یک پوشه ببینند — رفع عدم‌تطابق c4c7151 که سرو را به /var/www/uploads
 *  می‌فرستاد ولی فایل‌ها در /var/www/megan-back/uploads می‌نشستند. */
export function uploadsRoot(): string {
  const p = process.env.UPLOAD_PATH || './uploads';
  // مطلق → همان؛ نسبی → نسبت به ریشهٔ ریپو (src/uploads → دو بالا)
  return resolve(__dirname, '..', '..', p);
}
