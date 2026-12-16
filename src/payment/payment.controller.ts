import { Body, Controller, Get, Post, Query, Redirect, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaymentService } from './payment.service';
import { CreateZibalPaymentDto, GetZibalPaymentDto } from './dto';
import { JwtAuthGuard } from '../common/guards';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/guards';
import { ok } from '../common/api-response';

@ApiTags('payment')
/** حد نرخ ریزتر از سراسری — مالی — حساس (همتراز wallet/packages) */
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('payment')
export class PaymentController {
  constructor(private readonly payment: PaymentService) {}

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('createZibalPayment')
  @ApiOperation({
    summary:
      'درخواست پرداخت آنلاین زیبال — purpose=wallet (شارژ کیف) | purpose=package (خرید بسته) → آدرس درگاه',
  })
  async createZibalPayment(@CurrentUser() user: AuthUser, @Body() dto: CreateZibalPaymentDto) {
    return ok(
      await this.payment.createZibalPayment(user, dto),
      'در حال انتقال به درگاه پرداخت…',
    );
  }

  /** GET عمومی (بدون گارد) — مرورگرِ پرداخت‌کننده به اینجا بازمی‌گردد؛
   *  وریفای سمت سرور + اعمال فوری و بعد ریدایرکت ۳۰۲ به صفحهٔ نتیجه.
   *  ⚠️ با @Redirect رسمی Nest — در آداپتور Fastify به reply.status(302).redirect(url)
   *  ترجمه می‌شود؛ (@Res + reply.redirect در Nest 12/Fastify 5 پاسخ خالی ۲۰۰ می‌دهد).
   *  هویت/مبلغ هرگز از query نمی‌آید — سند OnlinePayment + وریفای زیبال. */
  @Get('zibalCallback')
  @Redirect('', 302)
  @ApiOperation({ summary: 'بازگشت از درگاه زیبال (عمومی) — وریفای، اعمال، ریدایرکت به نتیجه' })
  async zibalCallback(@Query() query: Record<string, string>) {
    // url برگشتی مقدار پایهٔ دکوراتور را بازنویسی می‌کند (الگوی رسمی Nest)
    return { url: await this.payment.buildCallbackRedirect(query), statusCode: 302 };
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('getZibalPayment')
  @ApiOperation({ summary: 'نتیجهٔ پرداخت آنلاین خودم — صفحهٔ نتیجه (سند pending → وریفای دوباره)' })
  async getZibalPayment(@CurrentUser() user: AuthUser, @Body() dto: GetZibalPaymentDto) {
    return ok(await this.payment.getZibalPayment(user, dto.trackId));
  }
}
