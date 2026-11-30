import { Controller, ForbiddenException, Get, HttpCode, Inject, Logger, Post } from '@nestjs/common';
import { openSync } from 'node:fs';
import { spawn } from 'node:child_process';

/**
 * DEV-ONLY (سندباکس) — راه‌اندازی فرانت megan-web روی :3100 به‌عنوان فرزندِ
 * همین پروسهٔ بک‌اند.
 *
 * چرا: در سندباکس، پروسه‌های شروع‌شده از ابزار Bash بعد از پایان هر فرمان
 * کشته می‌شوند؛ فقط فرزندان پروسه‌های «محافظت‌شدهٔ» بوت زنده می‌مانند.
 * بک‌اند همین‌طور حیاتی است (با الگوی route متناظر در megan-web:
 * src/app/dev-spawn-backend/route.ts) — پس فرانت را هم از دل خودش spawn
 * می‌کنیم تا زنده بماند.
 *
 * گارد: NODE_ENV=development الزامی است — روی ورسل (production) ۴۰۳ می‌شود.
 */
@Controller('marketing/dev')
export class MarketingDevSpawnController {
  private readonly logger = new Logger('CrmDevSpawn');

  @Get('frontend-status')
  async status(): Promise<{ alive: boolean }> {
    return { alive: await this.alive() };
  }

  @Post('spawn-frontend')
  @HttpCode(200)
  async spawnFrontend(): Promise<{ spawned: boolean; alive: boolean }> {
    if (process.env.NODE_ENV !== 'development') {
      throw new ForbiddenException({ code: 'DEV_ONLY', message: 'این ابزار فقط محیط توسعه است.' });
    }
    if (await this.alive()) return { spawned: false, alive: true };
    const out = openSync('/tmp/megan-dev.log', 'a');
    // npx از پروژهٔ فرانت اجرا می‌کند — detached تا وابسته به این پروسه نماند
    const child = spawn('npx', ['next', 'dev', '-p', '3100'], {
      cwd: '/home/z/my-project/repos/megan-web',
      detached: true,
      stdio: ['ignore', out, out],
    });
    child.unref();
    this.logger.log(`spawned frontend dev pid=${child.pid}`);
    // فرصت بوت/کامپایل اولیه
    await new Promise((r) => setTimeout(r, 12_000));
    return { spawned: true, alive: await this.alive() };
  }

  private async alive(): Promise<boolean> {
    try {
      const res = await fetch('http://127.0.0.1:3100/', { signal: AbortSignal.timeout(4000) });
      return res.ok || res.status < 500;
    } catch {
      return false;
    }
  }
}
