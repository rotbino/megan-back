import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from '@fastify/helmet';
import fastifyMultipart from '@fastify/multipart';
import fastifyCompress from '@fastify/compress';
import fastifyStatic from '@fastify/static';
import fastifyIO from 'fastify-socket.io';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { AppModule } from './app.module';
import { ChatModule } from './chat/chat.module';
import { ChatService } from './chat/chat.service';
import { PresenceModule } from './presence/presence.module';
import { PresenceService } from './presence/presence.service';
import { env, isProd, isLocalProfile, profile, storage } from './common/config/env';
import { uploadsRoot } from './uploads/storage';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { setIo, onUserDepart } from './chat/io-holder';
import { CategoriesModule } from './categories/categories.module';
import { CategoriesService } from './categories/categories.service';
import { ActiveUsersService } from './common/active-users/active-users.module';

const API_PREFIX = 'api/v1';

/** شناسه درخواست — از پروکسی یا تولیدشده؛ همه لاگ‌های همان درخواست را به هم می‌دوزد */
function genReqId(req: import('fastify').FastifyRequest): string {
  const incoming = req.headers['x-request-id'];
  return (typeof incoming === 'string' && incoming.slice(0, 64)) || `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

async function bootstrap(): Promise<void> {
  const adapter = new FastifyAdapter({
    trustProxy: true, // پشت reverse proxy — برای rate limit بر پایه IP واقعی
    // آپلود multipart به فضای بیشتری از MAX_FILE_SIZE نیاز دارد: مدارک احراز
    // هویت تا ۴ فایل در «یک» درخواست می‌روند (کارت ملی روی/پشت + سلفی + جواز
    // کسب اختیاری) — رفع ریشهٔ گزارش مالک ۱۰-۱۱ (MULTIPART_TRUNCATED):
    // چک content-length فستیفای بی‌اعتنا به content-type است و بدنهٔ بزرگ‌تر
    // از سقف، قبل از رسیدن به پارسِ multipart با 413 رد می‌شد.
    bodyLimit: Math.max(1024 * 1024, storage.MAX_FILE_SIZE * 4 + 2 * 1024 * 1024),
    // لاگ ساختاریافته pino — JSON در پروداکشن (قابل جمع‌آوری با Loki/ELK)،
    // در توسعه فقط هشدارها تا کنسول شلوغ نشود
    logger: {
      level: isProd ? 'info' : 'warn',
      genReqId,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
        ],
        censor: '[REDACTED]',
      },
    },
  });

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    // لاگ‌های Nest از طریق فیلتر/سکوت — لاگ HTTP ساختاریافته را pino فستیفای می‌دهد
    logger: isProd ? false : ['error', 'warn', 'log'],
  });

  // ── امنیت و پلتفرم ──────────────────────────────────────────────────────────
  // CORP = cross-origin: عکس‌های عمومی (آروان) از دامنه‌ی دیگری سرو می‌شوند؛
  // same-origin پیش‌فرضِ helmet آن‌ها را در مرورگر بلاک می‌کند (عکس «شکسته» دیده می‌شد)
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
  await app.register(fastifyMultipart, {
    // files:4 برای مدارک احراز هویت — روی کارت + پشت کارت + سلفی + جواز کسب
    // اختیاری، همه در یک درخواست (رفع باگ ۱۰-۱۱: با files:2 پارت سوم به بعد
    // باعث خطای پارس و پیام «آپلود ناقص» می‌شد)؛ سرویس‌های تک‌فایلی پارت
    // اضافه را خودشان می‌بلعند (readMultipart با لیست سفید فیلدها)
    limits: { fileSize: storage.MAX_FILE_SIZE, files: 4, fields: 20 },
  });
  await app.register(fastifyCompress);

  // ── آپلود باندل بک‌آپ (۲۹-۱۲): بدنهٔ خام application/gzip استریم می‌شود ────
  // پارسر content-type مخصوص — بدون این، سقف سراسری ~۲۲MB باندل‌های بزرگ را
  // 413 می‌کرد و multipart (سقف ۵MB فایل) هم جوابگو نبود. استریم همان payload
  // فستیفای است (بدون بافرینگ)؛ کنترلر restore/uploadBundle آن را با pipeline
  // روی دیسک می‌ریزد — حافظهٔ ثابت برای باندل‌های چندصد مگابایتی.
  // نکتهٔ fastify v5: bodyLimit گزینهٔ پارسرِ سفارشی فقط «بالا می‌برد» و چیزی
  // را بلاک نمی‌کند ⇒ سقف را خودمان اعمال می‌کنیم: چک content-length + شمارندهٔ
  // بایت روی استریم (بدنهٔ chunked) — با 413 (Payload Too Large).
  {
    const fastifyRaw = app.getHttpAdapter().getInstance();
    const BUNDLE_BODY_LIMIT = Math.max(
      1024 * 1024,
      Number(process.env.IMCH_BUNDLE_MAX_BYTES) || 2 * 1024 * 1024 * 1024,
    );
    const tooLarge = () => {
      const err = new Error(
        `حجم باندل بیش از سقف مجاز است (${Math.round(BUNDLE_BODY_LIMIT / 1024 / 1024)}MB — IMCH_BUNDLE_MAX_BYTES).`,
      );
      (err as { statusCode?: number }).statusCode = 413;
      return err;
    };
    const bundleParser = async (
      req: import('fastify').FastifyRequest,
      payload: import('node:http').IncomingMessage,
    ): Promise<unknown> => {
      const declared = Number(req.headers['content-length'] ?? 0);
      if (declared && declared > BUNDLE_BODY_LIMIT) throw tooLarge();
      let seen = 0;
      payload.on('data', (chunk: Buffer) => {
        seen += chunk.length;
        if (seen > BUNDLE_BODY_LIMIT) payload.destroy(tooLarge());
      });
      return payload; // استریم خام به‌عنوان body — کنترلر با pipeline روی دیسک می‌ریزد
    };
    for (const ct of ['application/gzip', 'application/x-gzip', 'application/x-tar+gzip', 'application/octet-stream']) {
      fastifyRaw.addContentTypeParser(ct, { bodyLimit: BUNDLE_BODY_LIMIT }, bundleParser);
    }
  }

  // ── چت لحظه‌ای (B8): socket.io روی همان پورت Fastify ───────────────────
  // احراز هویت handshake با توکن JWT (query: token — سوکت‌ها هدر سفارشی
  // راحت نمی‌فرستند)؛ کاربر به اتاق شخصی‌اش user:{id} می‌پیوندد.
  await app.register(fastifyIO, {
    cors: {
      origin: env.CORS_ORIGINS === '*' ? true : env.CORS_ORIGINS.split(',').map((o) => o.trim()),
      credentials: true,
    },
  });

  // درایور local فایل‌ها را مستقیم سرو می‌کند (درایور arvan بی‌اعتناست)
  if (storage.DRIVER === 'local') {
    // ریشهٔ uploads اگر نباشد ساخته می‌شود — ثبت fastifyStatic و آپلود اول
    // هر دو بدون دایرکتوری از قبل موجود کار می‌کنند (پروفایل local آفلاین).
    // resolve از ریشهٔ ریپو (نه cwd پروسه): روی سرور pm2 از dist اجرا می‌شود
    // و بدون این، فایل‌ها وسط dist می‌نشینند و با هر build پاک می‌شوند.
    // uploadsRoot() (در uploads/storage.ts) از عمق فایل خودش resolve می‌کند
    // تا سرو و نوشتنِ انتقال اطلس همیشه از یک ریشهٔ واحد ببینند.
    const uploadRoot = uploadsRoot();
    await mkdir(uploadRoot, { recursive: true });
    await app.register(fastifyStatic, {
      root: uploadRoot,
      prefix: '/uploads/',
    });
  }

  await app.register(import('@fastify/cors'), {
    origin: env.CORS_ORIGINS === '*' ? true : env.CORS_ORIGINS.split(',').map((o) => o.trim()),
    credentials: true,
  });

  // ── اعتبارسنجی و شکل خطا ────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // ورودی ناشناس حذف می‌شود
      transform: true, // تبدیل @Type() برای کوئری‌های عددی
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();

  // ── مستندات Swagger (در پروداکشن خاموش) ────────────────────────────────────
  if (env.SWAGGER_ENABLED) {
    const config = new DocumentBuilder()
      .setTitle('Megan API — آیمچ')
      .setDescription('مارکت‌پلیس B2B عمده‌فروشی آیمچ — NestJS + Fastify + Prisma + MongoDB')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  }

  await app.listen({ port: env.PORT, host: env.HOST });

  // ── گرم‌کردن کش‌های پرترافیک (رفع کندی ۱۷-۱۱) ──────────────────────────────
  // درخت دسته‌ها (خواندن سرد روی Atlas ~۰.۹ ثانیه ≈ ۷ بچ getMore) و فهرست
  // کاربران غیرفعال — بعد از listen و در پس‌زمینه، تا اولین کاربر هیچ‌وقت
  // هزینهٔ سرد نپردازد. خطا بی‌صدا بلعیده می‌شود (بوت نباید بشکند).
  void (async () => {
    try {
      const t0 = Date.now();
      const categories = app.select(CategoriesModule).get(CategoriesService, { strict: false });
      const activeUsers = app.get(ActiveUsersService, { strict: false });
      await Promise.all([categories.getAllCategories(), activeUsers.inactiveUserIds()]);
      console.log(`warm cache (tree + inactive users) in ${Date.now() - t0}ms`);
    } catch {
      /* دیتابیس موقتاً پایین — درخواست اول خودش دوباره می‌سازد */
    }
  })();

  // اتصال io به نگهدارنده + منطق handshake — بعد از listen (سرور آماده است)
  // (fastify-socket.io نمونه io را روی instance تزئین می‌کند — typing ندارد)
  const fastify = app.getHttpAdapter().getInstance() as
    import('fastify').FastifyInstance & { io?: import('socket.io').Server };
  if (fastify?.io) {
    setIo(fastify.io);
    const chat = app.select(ChatModule).get(ChatService, { strict: false });
    const presence = app.select(PresenceModule).get(PresenceService, { strict: false });
    const io = fastify.io;

    // خروج فوری (لاگ‌اوت/غیرفعال‌سازی) → حضور همان لحظه آفلاین — بدون DI
    onUserDepart((uid) => presence?.markDeparted(uid));

    // شمارنده اتصال per-user — چند تب = چند اتصال؛ آفلاین فقط وقتی همه بروند
    const wsConns = new Map<string, number>();

    io.on('connection', async (socket) => {
      const token =
        (socket.handshake.auth?.token as string | undefined) ??
        (socket.handshake.query?.token as string | undefined) ??
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7)
          : undefined);
      const userId = token ? await chat.verifySocketToken(token) : null;
      if (!userId) {
        socket.disconnect(true);
        return;
      }
      socket.data.userId = userId;
      await socket.join(`user:${userId}`);
      // حضور: اتصال WS خودش یک نبض است (خروج قبلی را هم پاک می‌کند)
      presence?.touch(userId);
      wsConns.set(userId, (wsConns.get(userId) ?? 0) + 1);
      socket.on('disconnect', () => {
        const remaining = (wsConns.get(userId) ?? 1) - 1;
        if (remaining <= 0) {
          // آخرین سوکت رفت — صفحه بسته/رفرش شده یا شبکه قطع: خروج فوری.
          // (رفرش: صفحه جدید چند ثانیه بعد دوباره touch می‌کند — برمی‌گردد)
          wsConns.delete(userId);
          presence?.markDeparted(userId);
        } else {
          wsConns.set(userId, remaining); // تب دیگری هنوز باز است
        }
      });
    });
  }

  if (!isProd)
    console.log(
      `🚀 Megan API (Prisma + Fastify) → http://${env.HOST}:${env.PORT} | Swagger: /docs | پروفایل: ${profile}` +
        (isLocalProfile
          ? ` (DB: مونگوی لوکال | فایل‌ها: ${storage.UPLOAD_PATH} روی دیسک)`
          : ` (DB: پارس‌پک | فایل‌ها: ${
              storage.DRIVER === 'local'
                ? storage.DUAL_ARVAN
                  ? 'دیسک پارس‌پک + آروان (دوگانه)'
                  : 'دیسک لوکال'
                : 'آروان'
            })`),
    );
}

void bootstrap().catch((err) => {
  console.error('Fatal bootstrap error:', err);
  process.exit(1);
});
