import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { WebImportService } from './web-import.service';
import { AuthModule } from '../auth/auth.module';
import { CategoriesModule } from '../categories/categories.module';
import { LocationsModule } from '../locations/locations.module';
import { UploadsModule } from '../uploads/uploads.module';
import { CallsModule } from '../calls/calls.module';
import { PresenceModule } from '../presence/presence.module';

/** ماژول محصولات — آگهی‌های عمده‌فروشی عین پاسکال (R4) */
@Module({
  imports: [AuthModule, CategoriesModule, LocationsModule, UploadsModule, CallsModule, PresenceModule],
  controllers: [ProductsController],
  providers: [ProductsService, WebImportService],
  // WebImportService هم export شد (دور ۶): TasksService وضعیت ایمپورتِ کاربر
  // (واجد شرایط / هنوز ایمپورت نزده) برای تسک «ایمپورت یک‌دقیقه‌ای» می‌خواند.
  exports: [ProductsService, WebImportService],
})
export class ProductsModule {}
