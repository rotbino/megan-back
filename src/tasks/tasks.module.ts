import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProductsModule } from '../products/products.module';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

/** تسک‌های کاربر — «کارهای مهم من» (زنگولهٔ اعلان فرانت، خواستهٔ مالک ۱۱-۱۱ دور ۴) */
@Module({
  // AuthModule: JwtModule/JwtService را export می‌کند — JwtAuthGuard به آن
  // برای امضای توکن نیاز دارد (الگوی همهٔ ماژول‌های گارددار).
  // ProductsModule (دور ۶): WebImportService — وضعیت ایمپورت از وب برای
  // تسک «محصولات خود را در یک دقیقه ایمپورت کنید» (خواستهٔ مالک).
  imports: [AuthModule, ProductsModule],
  controllers: [TasksController],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}
