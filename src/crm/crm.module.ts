import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin/admin-auth/admin-auth.module';
import { CrmController } from './crm.controller';
import { CrmDevSpawnController } from './dev-spawn.controller';
import { CrmService } from './crm.service';
import { CrmSupportersService } from './crm-supporters.service';
import { CrmReportsService } from './crm-reports.service';
import { CrmTaxonomyService } from './crm-taxonomy.service';

/**
 * سی‌آرام دعوت (۳۰-۱۱ طرح مالک) — بخش اول CRM ایمچ: فعال‌سازی ۵۰ هزار
 * کاربر ایمپورت‌شدهٔ باسکول توسط تیم پشتیبان.
 *
 *  · پشتیبان‌ها: مدیر دسته/زیرگروه‌های کالا و سهمیهٔ تماس برایشان تعیین می‌کند؛
 *    هر پشتیبان کد رفرال و لینک دعوت خودش را دارد (زیرمجموعه‌گیری آینده).
 *  · سرنخ‌ها: استخر با امتیاز اهمیت (تازگی آپدیت باسکول + تعداد آگهی +
 *    پرمیوم/احراز) → شروع دعوت → قیف تماس/موافقت/لینک/ورود/ایمپورت/قیمت.
 *  · کارتابل: تسک‌های موعد‌دار که تا انجام نشوند می‌مانند + سهمیهٔ ۳۰ تماس.
 *  · سینک خودکار: ورود/ایمپورت وب/ویرایش قیمت خودِ کاربر → یاداشت سیستمی
 *    + اطلاع‌رسانی پشتیبان + بالا رفتن مرحله.
 *
 * PrismaModule گلوبال است؛ گارد/راز توکن ادمین از AdminAuthModule.
 */
@Module({
  imports: [AdminAuthModule],
  controllers: [CrmController, CrmDevSpawnController],
  providers: [CrmService, CrmSupportersService, CrmReportsService, CrmTaxonomyService],
  exports: [CrmService, CrmTaxonomyService],
})
export class CrmModule {}
