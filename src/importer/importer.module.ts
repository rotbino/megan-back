import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminAuthModule } from '../admin/admin-auth/admin-auth.module';
import { ImporterController } from './importer.controller';
import { ImporterService } from './importer.service';
import { ImportedUsersController } from './imported-users.controller';
import { ImportedUsersService } from './imported-users.service';
import { ImportedProductsController } from './imported-products.controller';
import { ImportedProductsService } from './imported-products.service';
import { PascalWatermarkService } from './pascal-wm.service';
import { PriceUpdateController } from './price-update.controller';
import { PriceUpdateService } from './price-update.service';
import { DaymatController } from './daymat.controller';
import { DaymatService } from './daymat.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/**
 * ایمپورتر پاسکال — ابزار داخلی ادمین (بازسازی ۱۳-۱۱).
 * PrismaModule گلوبال است. عکس‌ها از طریق UploadsService وارد می‌شوند تا
 * «دقیقاً همان مسیر/پردازش/واترمارک آپلود عادی کاربر» را بگیرند
 * (users/{userId}/… — خواستهٔ مالک ۱۳-۱۱)؛ درایور پاک‌سازی درون سرویس
 * از buildStorage ساخته می‌شود.
 *
 * ImportedUsersController (صفحهٔ «دیتا ایمپورت → مدیریت کاربران») و
 * ImportedProductsController («آگهی‌ها» + «تصاویر آگهی‌ها») پشت
 * AdminJwtAuthGuard هستند — AdminAuthModule راز/گارد توکن ادمین را می‌دهد.
 */
@Module({
  imports: [UploadsModule, AdminAuthModule],
  controllers: [ImporterController, ImportedUsersController, ImportedProductsController, PriceUpdateController, DaymatController, ReportsController],
  providers: [ImporterService, ImportedUsersService, ImportedProductsService, PascalWatermarkService, PriceUpdateService, DaymatService, ReportsService],
  exports: [ImporterService, ImportedUsersService, ImportedProductsService, PascalWatermarkService],
})
export class ImporterModule {}

