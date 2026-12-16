import { Module } from '@nestjs/common';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { AuthModule } from '../auth/auth.module';
import { PackagesModule } from '../packages/packages.module';

/**
 * درگاه پرداخت آنلاین زیبال (۱۷-۱۲) — روش اصلی پرداخت سایت:
 * شارژ کیف پول + خرید بسته اشتراک، با اعمال «بلافاصله» پس از وریفای سمت سرور.
 * کارت‌به‌کارت (روش دوم) در ماژول‌های wallet/packages همان فیش+تأیید ادمین می‌ماند.
 * تنظیمات پویای صورتحساب از SiteSettingsModule سراسری می‌آید.
 */
@Module({
  imports: [AuthModule, PackagesModule], // گارد JWT + منطق پلن/کمپین/اعمال بسته
  controllers: [PaymentController],
  providers: [PaymentService],
  exports: [PaymentService],
})
export class PaymentModule {}
