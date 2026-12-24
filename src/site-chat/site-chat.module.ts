import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin/admin-auth/admin-auth.module';
import {
  AdminSiteChatController,
  SiteChatController,
  SiteChatOperatorController,
} from './site-chat.controller';
import { SiteChatService } from './site-chat.service';

/**
 * چت عمومی سایت (۲۴-۱۲ — خواستهٔ مالک):
 * «چت عمومی سایت که کاربران با مدیر سایت ارتباط بگیرند — مثل رایچت ولی
 * با چت خودمون. بعضی کاربران نقش اپراتور چت بگیرند (سعید یوسفی) و از
 * صفحهٔ جدا (imach.ir/site-chat) جواب بدهند؛ بی‌خواب به صفحه، بج منتظران
 * روی آیکون خودشان بیاید. خاموش/روشن از پنل ادمین.»
 *
 * پیام‌ها همان SupportMessage‌اند (گفتگوی کاربر ↔ پشتیبان) — ویجت عمومی
 * فقط سومین «درِ» ورود به همان گفتگوست؛ همه‌چیز یک جا می‌ماند.
 * AdminAuthModule برای گارد کنترلر ادمین (روشن/خاموش).
 */
@Module({
  imports: [AdminAuthModule],
  controllers: [SiteChatController, SiteChatOperatorController, AdminSiteChatController],
  providers: [SiteChatService],
})
export class SiteChatModule {}
