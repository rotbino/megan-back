import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LocationsModule } from '../locations/locations.module';
import { SalesPartnersController } from './sales-partners.controller';
import { SalesPartnersService } from './sales-partners.service';

/** همکار فروش (۳۱-۱۲) — نقش سوم آیمچ: صاحب شبکهٔ خریداران.
 *  AuthModule: JwtService برای گارد روش‌به‌روش؛ LocationsModule: نام شهرهای
 *  اعضای شبکه و طرف‌های پیشنهاد (هم‌قاعدهٔ catalog). */
@Module({
  imports: [AuthModule, LocationsModule],
  controllers: [SalesPartnersController],
  providers: [SalesPartnersService],
})
export class SalesPartnersModule {}
