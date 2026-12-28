import { createGzip } from 'node:zlib';
import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Writable } from 'node:stream';

/**
 * نوشتن آرشیو tar.gz استاندارد (ustar) — بدون هیچ وابستگی خارجی.
 * برای باندل بک‌آپ افزایشی: ورودی‌ها یا بافر در حافظه‌اند (manifest/ids —
 * کوچک) یا فایل موقت روی دیسک (اسناد دلتا — می‌تواند صدمگابایت باشد)؛
 * addFile استریم می‌خواند پس حافظه ثابت می‌ماند.
 *
 * قالب tar: هدر ۵۱۲بایتی + داده + پدینگ؛ پایان = دو بلاک صفر. فشرده‌سازی
 * با gzip سطح ۶ روی همان استریم. خروجی با tar استاندارد هر سیستمی باز
 * می‌شود (GNU/bsdtar/Windows tar.exe و ابزارهای GUI).
 */

const BLOCK = 512;

export class TarGzWriter {
  private readonly gzip = createGzip({ level: 6 });
  private readonly out: Writable;
  private finished = false;

  constructor(filePath: string) {
    this.out = createWriteStream(filePath);
    this.gzip.pipe(this.out);
  }

  private write(chunk: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!chunk.length) return resolve();
      this.gzip.write(chunk, (err) => (err ? reject(err) : resolve()));
    });
  }

  /** هدر ustar — نام ≤۹۹ نویسه (ورودی‌های ما همه کوتاه‌اند: docs/<Model>.jsonl) */
  private header(name: string, size: number): Buffer {
    if (name.length > 99) throw new Error(`نام ورودی tar بلند است: ${name}`);
    if (size > 0o77777777777) throw new Error('فایل بزرگ‌تر از سقف tar است');
    const buf = Buffer.alloc(BLOCK, 0);
    const put = (off: number, str: string, len: number) => buf.write(str.slice(0, len), off, 'utf8');

    put(0, name, 100);
    put(100, '0000644', 8); // mode
    put(108, '0000000', 8); // uid
    put(116, '0000000', 8); // gid
    put(124, size.toString(8).padStart(11, '0') + '\0', 12);
    put(136, Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0', 12);
    buf.fill(' ', 148, 156); // چک‌سام موقت = فاصله
    buf[156] = 0x30; // '0' = فایل عادی
    put(257, 'ustar\0', 6);
    put(263, '00', 2);

    let sum = 0;
    for (const b of buf) sum += b;
    put(148, sum.toString(8).padStart(6, '0') + '\0 ', 8);
    return buf;
  }

  /** ورودی بافری — برای manifest و فایل‌های کوچک */
  async addBuffer(name: string, content: Buffer): Promise<void> {
    if (this.finished) throw new Error('آرشیو بسته شده است');
    await this.write(this.header(name, content.length));
    await this.write(content);
    const pad = (BLOCK - (content.length % BLOCK)) % BLOCK;
    if (pad) await this.write(Buffer.alloc(pad));
  }

  /** ورودی فایل دیسک — استریم با حافظهٔ ثابت (for-await خودش backpressure می‌گیرد) */
  async addFile(name: string, filePath: string, size?: number): Promise<void> {
    if (this.finished) throw new Error('آرشیو بسته شده است');
    const realSize = size ?? (await stat(filePath)).size;
    await this.write(this.header(name, realSize));
    const rs = createReadStream(filePath, { highWaterMark: 256 * 1024 });
    for await (const chunk of rs) {
      await new Promise<void>((resolve, reject) => {
        this.gzip.write(chunk as Buffer, (err) => (err ? reject(err) : resolve()));
      });
    }
    const pad = (BLOCK - (realSize % BLOCK)) % BLOCK;
    if (pad) {
      await new Promise<void>((resolve, reject) => {
        this.gzip.write(Buffer.alloc(pad), (err) => (err ? reject(err) : resolve()));
      });
    }
  }

  /** پایان آرشیو — دو بلاک صفر؛ pipe خودش فایل را می‌بندد، ما فقط «finish»
 *  فایل را صبر می‌کنیم (end دستیِ out رقابتِ «write after end» می‌سازد) */
  async finish(): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    const fileDone = new Promise<void>((resolve, reject) => {
      this.out.once('finish', () => resolve());
      this.out.once('error', reject);
    });
    await new Promise<void>((resolve, reject) => {
      this.gzip.end(Buffer.alloc(BLOCK * 2), (err?: Error | null) => (err ? reject(err) : resolve()));
    });
    await fileDone;
  }
}
