import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { AtlasTransferController } from './atlas-transfer.controller';
import { AtlasTransferService } from './atlas-transfer.service';

/** انتقال اطلس → پارس‌پک — AdminAuthModule برای گارد ادمین (JwtModule + AdminJwtAuthGuard) */
@Module({
  imports: [AdminAuthModule],
  controllers: [AtlasTransferController],
  providers: [AtlasTransferService],
})
export class AtlasTransferModule {}
