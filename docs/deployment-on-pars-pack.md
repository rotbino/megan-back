# گزارش کامل راه‌اندازی سرور پارس‌پک (Megan / iMach)

این گزارش تمام اقدامات انجام‌شده روی سرور ابری پارس‌پک را از ابتدا تا وضعیت فعلی شرح می‌دهد، همراه با مشکلات حل‌شده و مشکل باقی‌مانده.

---

## ۱. مشخصات سرور

| مورد | مقدار |
| :--- | :--- |
| ارائه‌دهنده | پارس‌پک |
| سیستم‌عامل | Ubuntu 26.04.1 LTS (GNU/Linux 7.0.0-48-generic x86_64) |
| IP عمومی | `45.159.150.182` |
| کاربر | `root` |
| دامنه (هنوز وصل نشده) | `imach.ir` (از پارس‌پک خریداری شده) |
| ابزار اتصال | PuTTY از ویندوز (با Keepalive تنظیم‌شده) |

---

## ۲. نصب پیش‌نیازها

### Node.js
- ابتدا Node.js 26 نصب شد، اما طبق README پروژه `megan-back`، Prisma با نسخه 26 سازگار نیست.
- سپس Node.js به **نسخه 22 LTS** از طریق NodeSource تغییر یافت:
  ```bash
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
  sudo apt install -y nodejs
  ```
- خروجی نهایی: `v22.23.5`

### PM2
```bash
sudo npm install -g pm2
```

### Nginx
```bash
sudo apt install -y nginx
```

### MongoDB محلی
- **نصب نشد** (طبق تصمیم مالک، فعلاً از MongoDB Atlas استفاده می‌شود).

---

## ۳. بک‌اند (NestJS) — `/var/www/megan-back`

### منبع
- ریپازیتوری: `https://github.com/rotbino/megan-back` (عمومی)
- کلون در: `/var/www/megan-back`

### فایل `.env` (در روت پروژه، در گیت track شده)
مقادیر مهم:
```env
PORT=4000
HOST=0.0.0.0
NODE_ENV=development
PRISMA_ENGINES_MIRROR=https://registry.npmmirror.com/-/binary/prisma
DATABASE_URL=mongodb://uniqu434343:MirAli%40434343%2A@megancluster-shard-00-00.jm46r.mongodb.net:27017,megancluster-shard-00-01.jm46r.mongodb.net:27017,megancluster-shard-00-02.jm46r.mongodb.net:27017/megan_online_db?ssl=true&replicaSet=atlas-10bcqm-shard-0&authSource=admin&appName=MeganCluster&connectTimeoutMS=30000&socketTimeoutMS=30000&maxPoolSize=5&minPoolSize=1
CORS_ORIGINS="http://45.159.150.182"
```
- `CORS_ORIGINS` ابتدا `"*"` بود، سپس به `"http://45.159.150.182"` تغییر یافت.
- پارامترهای `connectTimeoutMS`، `socketTimeoutMS`، `maxPoolSize`، `minPoolSize` به `DATABASE_URL` اضافه شدند تا مشکل timeout اولیه با Atlas M0 حل شود.

### نصب و بیلد
```bash
npm install
npm run db:generate   # prisma generate
# db:push اجرا نشد چون Atlas از قبل داده داشت (۵۰ هزار رکورد)
rm -rf dist && rm -f tsconfig.tsbuildinfo
npm run build
```
- **مشکل حل‌شده**: `dist/main.js` در ابتدا ساخته نمی‌شد. با پاک کردن `tsconfig.tsbuildinfo` (به خاطر `"incremental": true` در `tsconfig.json`) و بیلد مجدد، `dist/main.js` ساخته شد.

### اجرا با PM2
فایل `/var/www/megan-back/ecosystem.config.js`:
```javascript
module.exports = {
  apps: [{
    name: 'megan-back',
    script: './dist/main.js',
    instances: 1,
    exec_mode: 'fork',
    env: { NODE_ENV: 'production', HOST: '127.0.0.1' },
  }],
};
```
```bash
pm2 start ecosystem.config.js
pm2 save
pm2 startup   # سرویس systemd ساخته شد
```

### وضعیت
- بک‌اند روی `127.0.0.1:4000` گوش می‌دهد.
- اتصال به Atlas موفق: `Prisma connected + warmed in ~1150ms`
- `curl http://127.0.0.1:4000/api/v1/health` → `{"status":true,"data":{"service":"megan-back","db":"up",...}}`

### نکته مهم در `main.ts`
- `setGlobalPrefix('api/v1')` → همه مسیرهای بک‌اند با `/api/v1/` شروع می‌شوند.
- CORS با `@fastify/cors` ثبت شده:
  ```typescript
  await app.register(import('@fastify/cors'), {
    origin: env.CORS_ORIGINS === '*' ? true : env.CORS_ORIGINS.split(',').map(o => o.trim()),
    credentials: true,
  });
  ```
- Fastify با `trustProxy: true`.
- WebSocket (socket.io) روی همان پورت Fastify ثبت شده.

---

## ۴. فرانت‌اند (Next.js) — `/var/www/megan-web`

### منبع
- ریپازیتوری: `https://github.com/rotbino/megan-web` (عمومی)
- کلون در: `/var/www/megan-web`
- Next.js نسخه **16.5.1** با Turbopack

### فایل `.env` (در روت پروژه)
```env
BACKEND_URL=http://45.159.150.182
NEXT_PUBLIC_SITE_URL=http://45.159.150.182
DATABASE_URL=file:/home/z/my-project/db/custom.db
```

### تغییر در `src/lib/backend-url.ts`
```typescript
export const PRODUCTION_BACKEND_URL = 'http://45.159.150.182';
export const LOCAL_BACKEND_URL = 'http://127.0.0.1:4000';

export function isVercelProduction(): boolean {
  return Boolean(process.env.VERCEL) && process.env.NODE_ENV === 'production';
}

export function resolveBackendUrl(): string {
  const clean = (u: string) => u.replace(/\/+$/, '');
  if (isVercelProduction()) {
    return clean(process.env.VERCEL_BACKEND_URL ?? PRODUCTION_BACKEND_URL);
  }
  return clean(process.env.BACKEND_URL ?? process.env.BACKEND_ORIGIN ?? LOCAL_BACKEND_URL);
}
```

### تغییر در `next.config.ts`
- `experimental.validateRSCRequestHeaders: false` اضافه شد (برای رفع مشکل RSC با Nginx).
- `experimental.proxyClientMaxBodySize: "30mb"` از قبل وجود داشت.
- `rewrites()`: `/api/:path*` → `${BACKEND_URL}/api/v1/:path*`
- `env`: `NEXT_PUBLIC_API_URL` و `NEXT_PUBLIC_WS_URL` هر دو `BACKEND_URL`.

### نصب و بیلد
```bash
npm install
npm run build
```
- بیلد موفق بود (۹۲ صفحه استاتیک ساخته شد). هشدارهای `Failed to build ... took more than 60 seconds` موقتی بودند و Next.js با retry آن‌ها را ساخت.

### اجرا با PM2
فایل `/var/www/megan-web/ecosystem.config.js`:
```javascript
module.exports = {
  apps: [{
    name: 'megan-web',
    script: 'npm',
    args: 'start',
    instances: 1,
    exec_mode: 'fork',
    env: {
      NODE_ENV: 'production',
      BACKEND_URL: 'http://45.159.150.182',
      NEXT_PUBLIC_SITE_URL: 'http://45.159.150.182',
    },
  }],
};
```
```bash
pm2 start ecosystem.config.js
pm2 save
```

### وضعیت
- فرانت روی `127.0.0.1:3000` گوش می‌دهد.
- `curl -I http://127.0.0.1:3000` → `HTTP/1.1 200 OK` با `X-Powered-By: Next.js`

---

## ۵. پیکربندی Nginx

### فایل `/etc/nginx/sites-available/megan-app` (نسخه نهایی فعلی)
```nginx
server {
    listen 80;
    server_name 45.159.150.182;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_buffering off;
        proxy_cache off;
        proxy_cache_bypass $arg__rsc;
        proxy_set_header X-Accel-Buffering no;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/ {
        rewrite ^/api/(.*)$ /api/v1/$1 break;
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
- فایل `default` در `sites-enabled` حذف شد.
- `sites-enabled/megan-app` به `sites-available/megan-app` لینک شده.

### مشکلات حل‌شده در Nginx
1.  **404 در `/api/`**: با `rewrite ^/api/(.*)$ /api/v1/$1 break;` حل شد.
2.  **timeout در `/api/v1/health` از طریق Nginx**: علت، هدرهای `Connection: upgrade` و `Upgrade` در `location /api/` بود که Fastify را به انتظار WebSocket می‌برد. با حذف این هدرها از `location /api/` حل شد.
3.  **کش شدن پاسخ‌های RSC**: با `proxy_buffering off;`، `proxy_cache off;`، `proxy_cache_bypass $arg__rsc;` و `X-Accel-Buffering no` کاهش یافت.

### وضعیت
- `curl http://127.0.0.1/api/v1/health` از طریق Nginx → `{"status":true,...}` ✅
- `curl -X POST http://127.0.0.1/api/catalog/v2/getTree -d '{}'` → JSON دسته‌بندی‌ها ✅
- `curl -X POST http://127.0.0.1/api/products/getProductList -d '{}'` → JSON محصولات ✅

---

## ۶. وضعیت فعلی و مشکل باقی‌مانده

### کارهای موفق
- بک‌اند و فرانت هر دو با PM2 اجرا می‌شوند و بعد از ریبوت خودکار بالا می‌آیند.
- Nginx هر دو را روی پورت 80 سرو می‌کند.
- از مرورگر، **صفحه اصلی** و **دسته‌بندی‌ها** و **لیست محصولات اولیه** (newest) بارگذاری می‌شوند.
- `http://45.159.150.182/api/v1/health` از بیرون پاسخ می‌دهد.
- `http://45.159.150.182/api/products/getProductList` (POST) از مرورگر داده برمی‌گرداند.

### مشکل باقی‌مانده (اصلی)
**ناوبری سمت کلاینت (Client-side Navigation) در Next.js برای برخی صفحات کار نمی‌کند.**

- وقتی روی یک دسته‌بندی کلیک می‌شود (مثلاً `/product-list/category/food`)، درخواست RSC با `_rsc=...` فرستاده می‌شود.
- پاسخ RSC برگشتی **ناقص** است و ساختار صفحه را نمی‌سازد (نمونه پاسخ: `4:[["children",{"s":"__PAGE__"}]]` — بدون داده واقعی).
- نتیجه: صفحه دسته‌بندی خالی می‌ماند یا 404 می‌دهد.
- برخی endpointهای POST (مثل `getProductList`) کار می‌کنند، اما ناوبری صفحات کار نمی‌کند.

### تلاش‌های انجام‌شده برای رفع مشکل
1.  افزودن `validateRSCRequestHeaders: false` به `next.config.ts` (هنوز روی سرور بیلد و اعمال نشده — آخرین تغییری است که در لوکال اعمال شده و باید پوش و بیلد شود).
2.  غیرفعال کردن کش و بافر Nginx برای RSC.
3.  بررسی CORS (تنظیم `CORS_ORIGINS` روی IP سرور).

### نکات مهم برای عیب‌یابی
- Next.js نسخه **16.5.1** است. از نسخه 16.3، بررسی هش `_rsc` به طور پیش‌فرض فعال شده و با پروکسی معکوس تداخل دارد. راه‌حل رسمی، `validateRSCRequestHeaders: false` است.
- بک‌اند NestJS + Fastify است و `trustProxy: true` دارد.
- فرانت و بک هر دو روی یک IP و پورت 80 (از طریق Nginx) سرو می‌شوند.
- `BACKEND_URL` فرانت روی `http://45.159.150.182` تنظیم شده و درخواست‌های API از طریق Nginx به `/api/v1/` بک‌اند می‌روند.
- WebSocket (socket.io) هنوز در Nginx مسیر جداگانه ندارد (اگر چت تست شود، ممکن است نیاز به `location /socket.io/` باشد).

---

## ۷. دستورات مفید برای ادامه

```bash
# وضعیت سرویس‌ها
pm2 status
pm2 logs megan-back --lines 50
pm2 logs megan-web --lines 50

# تست بک‌اند مستقیم
curl http://127.0.0.1:4000/api/v1/health

# تست از طریق Nginx
curl http://127.0.0.1/api/v1/health
curl -X POST http://127.0.0.1/api/catalog/v2/getTree -H "Content-Type: application/json" -d '{}'

# تست RSC مستقیم از Next.js
curl -H "RSC: 1" http://127.0.0.1:3000/product-list/category/food

# لاگ خطای Nginx
sudo tail -n 50 /var/log/nginx/error.log

# اعمال تغییرات بعد از git pull
cd /var/www/megan-web && git pull && npm run build && pm2 restart megan-web
cd /var/www/megan-back && git pull && npm run build && pm2 restart megan-back
```

---

## ۸. خلاصه یک‌خطی برای هوش مصنوعی بعدی

> سرور Ubuntu 26.04 با IP `45.159.150.182`، بک‌اند NestJS+Fastify+Prisma روی `127.0.0.1:4000` (مسیرها با `/api/v1/`)، فرانت Next.js 16.5.1 روی `127.0.0.1:3000`، Nginx روی پورت 80 با `rewrite /api/ → /api/v1/` و غیرفعال‌سازی کش/بافر RSC. APIها از طریق Nginx و مرورگر کار می‌کنند، اما **ناوبری سمت کلاینت Next.js (RSC) برای صفحات دسته‌بندی ناقص است**. آخرین تغییر اعمال‌نشده: `experimental.validateRSCRequestHeaders: false` در `next.config.ts` که باید روی سرور بیلد و ری‌استارت شود..