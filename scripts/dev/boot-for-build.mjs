#!/usr/bin/env node
/**
 * بوت لوکال برای بیلد فرانت (سندباکس) — مونگوی درون‌حافظه‌ای + dist واقعی.
 * هدف: `next build` فرانت باید SSR واقعی بگیرد (درخت دسته/استان‌ها/…)؛
 * این اسکریپت فقط در سندباکس است و هرگز روی سرور اجرا نمی‌شود.
 * مصرف: node scripts/dev/boot-for-build.mjs  (پس از npm run build)
 */
import { spawn } from 'node:child_process';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

const PORT = 4000;
const DB = 'megan_build';

console.log('▪ بوت مونگوی درون‌حافظه‌ای (تک‌گره رپلیکاست — تراکنش‌های Prisma همین را می‌خواهند)…');
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, dbName: DB } });
const uri = mongo.getUri(DB);
console.log('  مونگو:', uri);
try {
  const { writeFileSync } = await import('node:fs');
  writeFileSync('/tmp/mongo-uri.txt', uri);
} catch {
  /* اختیاری */
}

// DB خالی هم جواب‌های سالم (لیست‌های خالی) می‌دهد — برای بیلد کافی است
const child = spawn(process.execPath, ['dist/main.js'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    APP_PROFILE: 'local',
    NODE_ENV: 'production',
    PORT: String(PORT),
    HOST: '127.0.0.1',
    PARS_MONGO_URL: uri.replace(/\/[^/]*$/, '/'),
    PARS_MONGO_DB: DB,
    JWT_SECRET: 'sandbox-build-secret-0123456789abcdef',
    SWAGGER_ENABLED: 'false',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
child.stdout.on('data', (d) => process.stdout.write(`[back] ${d}`));
child.stderr.on('data', (d) => process.stderr.write(`[back!] ${d}`));
child.on('exit', (code) => console.log(`[back] exited: ${code}`));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let up = false;
for (let i = 0; i < 90; i++) {
  await wait(1000);
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/v1/health`);
    if (res.ok) {
      up = true;
      break;
    }
  } catch {
    /* هنوز بالا نیامده */
  }
}
if (!up) {
  console.error('بک‌اند لوکال بالا نیامد');
  child.kill('SIGKILL');
  await mongo.stop();
  process.exit(1);
}
console.log(`✓ بک‌اند روی :${PORT} زنده است — فرانت را build کنید (Ctrl+C برای خاموشی)`);
process.on('SIGINT', async () => {
  child.kill('SIGKILL');
  await mongo.stop();
  process.exit(0);
});
// خودکشی پس از ۳۰ دقیقه — پروسه‌های یتیم، درس قدیمی سندباکس
setTimeout(() => {
  child.kill('SIGKILL');
  void mongo.stop();
  process.exit(0);
}, 30 * 60_000).unref?.();
