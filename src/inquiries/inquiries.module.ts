import { Module } from '@nestjs/common';
import { InquiriesController } from './inquiries.controller';
import { InquiriesService } from './inquiries.service';
import { AuthModule } from '../auth/auth.module';
import { ChatModule } from '../chat/chat.module';

/**
 * استعلام/پیش‌فاکتور کاتالوگ (۲۸-۱۲) — ChatModule برای گفتگوی مرتبط
 * (پیام‌های خودکار چرخه + ادامهٔ مذاکره در چت موجود؛ بدون پیام‌رسان موازی)؛
 * AuthModule برای JwtService گاردهای روش‌به‌روش (الگوی ChatModule).
 */
@Module({
  imports: [AuthModule, ChatModule],
  controllers: [InquiriesController],
  providers: [InquiriesService],
  exports: [InquiriesService],
})
export class InquiriesModule {}
