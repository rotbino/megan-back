import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard, type AuthUser } from '../common/guards';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AdminJwtAuthGuard } from '../admin/admin-auth/admin-jwt.guard';
import { ok } from '../common/api-response';
import { SiteChatService } from './site-chat.service';

class GuestStartDto {
  @IsString()
  @MinLength(11)
  @MaxLength(11)
  phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  text!: string;
}

class UserSendDto {
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  text!: string;
}

class MyConversationDto {
  @IsOptional()
  @IsBoolean()
  markRead?: boolean;
}

class OperatorReplyDto {
  @IsString()
  userId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  text!: string;
}

class OperatorMessagesDto {
  @IsString()
  userId!: string;
}

class AdminToggleDto {
  @IsBoolean()
  enabled!: boolean;
}

/**
 * چت عمومی سایت (۲۴-۱۲) — ویجت شناور صفحات عمومی:
 *  • وضعیت (روشن/خاموش) عمومی است — ویجت خاموشِ ادمین را مخفی می‌کند
 *  • کاربر واردشده: همان گفتگوی SupportMessage خودش
 *  • مهمان: شماره + نام + پیام اول — بدون ثبت‌نام گفتگو باز می‌شود
 */
@ApiTags('site-chat')
@Controller('site-chat')
export class SiteChatController {
  constructor(private readonly chat: SiteChatService) {}

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('status')
  @ApiOperation({ summary: 'چت عمومی روشن است؟ — ویجت مخفی/نمایش' })
  async status() {
    return ok(await this.chat.publicStatus());
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('myRole')
  @ApiOperation({ summary: 'نقش چت من — user | operator (بج/لینک کنسول در ویجت)' })
  async myRole(@CurrentUser() user: AuthUser) {
    return ok({
      isOperator: await this.chat.isOperator(user.id),
    });
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('myConversation')
  @ApiOperation({ summary: 'گفتگوی چت عمومی من — خواندن با markRead صریح' })
  async myConversation(@CurrentUser() user: AuthUser, @Body() dto: MyConversationDto) {
    return ok(await this.chat.myConversation(user.id, dto.markRead === true));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } }) // ضد اسپم
  @Post('send')
  @ApiOperation({ summary: 'ارسال پیام چت عمومی (کاربر واردشده)' })
  async send(@CurrentUser() user: AuthUser, @Body() dto: UserSendDto) {
    return ok(await this.chat.sendFromUser(user.id, dto.text));
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // مهمان محدودتر
  @Post('guestStart')
  @ApiOperation({ summary: 'مهمان: شروع گفتگو با شماره + نام + پیام اول (بدون ثبت‌نام)' })
  async guestStart(@Body() dto: GuestStartDto) {
    return ok(await this.chat.sendFromGuest(dto));
  }
}

/**
 * کنسول اپراتور چت (۲۴-۱۲) — imach.ir/site-chat:
 * کاربر عادی با role=CHAT_OPERATOR (یا ADMIN)؛ احراز همان JwtAuthGuard سایت.
 * بج منتظران برای آیکون چت اپراتور بدون باز کردن صفحه.
 */
@ApiTags('site-chat-operator')
@Controller('site-chat/operator')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class SiteChatOperatorController {
  constructor(private readonly chat: SiteChatService) {}

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('threads')
  @ApiOperation({ summary: 'لیست گفتگوها — آخرین پیام + خوانده‌نشده‌ها (اپراتور)' })
  async threads(@CurrentUser() user: AuthUser) {
    return ok(await this.chat.operatorThreads());
  }

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('messages')
  @ApiOperation({ summary: 'پیام‌های یک گفتگو — باز کردن = خواندن (اپراتور)' })
  async messages(@CurrentUser() user: AuthUser, @Body() dto: OperatorMessagesDto) {
    return ok(await this.chat.operatorMessages(user.id, dto.userId));
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('reply')
  @ApiOperation({ summary: 'پاسخ اپراتور به کاربر' })
  async reply(@CurrentUser() user: AuthUser, @Body() dto: OperatorReplyDto) {
    return ok(await this.chat.operatorReply(user.id, dto.userId, dto.text));
  }

  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @Post('badge')
  @ApiOperation({ summary: 'بج اپراتور — شمار گفتگوهای منتظر پاسخ (بج روی آیکون چت)' })
  async badge(@CurrentUser() _user: AuthUser) {
    return ok(await this.chat.operatorBadge());
  }
}

/** خاموش/روشن چت عمومی — پنل ادمین (مثلاً جمعه‌ها) */
@ApiTags('admin-site-chat')
@Controller('admin/site-chat')
@UseGuards(AdminJwtAuthGuard)
export class AdminSiteChatController {
  constructor(private readonly chat: SiteChatService) {}

  @Post('setEnabled')
  @ApiOperation({ summary: 'روشن/خاموش چت عمومی سایت' })
  async setEnabled(@Body() dto: AdminToggleDto) {
    return ok({ enabled: await this.chat.setEnabled(dto.enabled) });
  }

  @Post('status')
  @ApiOperation({ summary: 'وضعیت فعلی چت عمومی' })
  async status() {
    return ok(await this.chat.publicStatus());
  }
}
