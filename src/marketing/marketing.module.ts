import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin/admin-auth/admin-auth.module';
import { MarketingController } from '../marketing/marketing.controller';
import { MarketingDevSpawnController } from './dev-spawn.controller';
import { MarketingService } from './marketing.service';
import { MarketingSupportersService } from './marketing-supporters.service';
import { MarketingReportsService } from './marketing-reports.service';
import { MarketingTaxonomyService } from './marketing-taxonomy.service';
import { MarketingWalletService } from './marketing-wallet.service';

/**
 * پنل بازاریابی ایمچ (۳۰-۱۱ طرح مالک): فعال‌سازی ۵۰ هزار
 * کاربر ایمپورت‌شدهٔ باسکول توسط تیم کارشناس فروش.
 *
 *  · کارشناسان فروش: مدیر دسته/زیرگروه‌های کالا و سهمیهٔ تماس برایشان تعیین می‌کند؛
 *    هر کارشناس فروش کد رفرال و لینک دعوت خودش را دارد (زیرمجموعه‌گیری آینده).
 *  · سرنخ‌ها: استخر با امتیاز اهمیت (تازگی آپدیت باسکول + تعداد آگهی +
 *    پرمیوم/احراز) → شروع دعوت → قیف تماس/موافقت/لینک/ورود/ایمپورت/قیمت.
 *  · کارتابل: تسک‌های موعد‌دار که تا انجام نشوند می‌مانند + سهمیهٔ ۳۰ تماس.
 *  · سینک خودکار: ورود/ایمپورت وب/ویرایش قیمت خودِ کاربر → یاداشت سیستمی
 *    + اطلاع‌رسانی کارشناس فروش + بالا رفتن مرحله.
 *
 * PrismaModule گلوبال است؛ گارد/راز توکن ادمین از AdminAuthModule.
 */
@Module({
  imports: [AdminAuthModule],
  controllers: [MarketingController, MarketingDevSpawnController],
  providers: [MarketingService, MarketingSupportersService, MarketingReportsService, MarketingTaxonomyService, MarketingWalletService],
  exports: [MarketingService, MarketingTaxonomyService],
})
export class MarketingModule {}
