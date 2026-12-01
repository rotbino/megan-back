/**
 * آپدیت قیمت‌ها + شناسایی کاربران جدید پاسکال (۲۱-۱۱) — اندپوینت‌های
 * گام‌محور و سرورلس‌پسند: هر فراخوانی فقط یک تکهٔ ۱۰۰۰تایی کار می‌کند و
 * فرانت حلقهٔ بچ‌ها را با ۵ ثانیه فاصله می‌چرخاند (خواستهٔ مالک:
 * «یک تیر برای دو نشان» — هم آپدیت قیمت، هم کاربران جدید، در یک صفحه).
 * نوسازی ۲۲-۱۱: کاربران جدید همان‌جا در جدول «در انتظار ایمپورت» ثبت
 * می‌شوند — اندپوینت pending لیست ماندگار را می‌دهد.
 */
import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ok } from '../common/api-response';
import { PriceUpdateService } from './price-update.service';
import { ExtractUserDto, FetchPhoneDto, MyIpDto, PendingListDto, SetPascalCookieDto, SetPendingPhoneDto, UpdateScanDto } from './dto';

@ApiTags('importer')
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('importer/update')
export class PriceUpdateController {
  constructor(private readonly priceUpdate: PriceUpdateService) {}

  @Post('scan')
  @ApiOperation({
    summary:
      'یک تکه از جدیدترین آگهی‌های پاسکال (بدون کوکی، sort_by=RD) — آپدیت قیمت/موجودی/حداقل‌سفارش آگهی‌های موجود + ثبت کاربران تازه‌ثبت‌نامِ غایب در جدول «در انتظار ایمپورت»؛ بین دو فراخوانی حداقل ۵ ثانیه فاصله باشد (گارد سرور هم هست)',
  })
  async scan(@Body() dto: UpdateScanDto) {
    return ok(
      await this.priceUpdate.scan(dto.adminPhone, {
        from: dto.from,
        to: dto.to,
        updatePrices: dto.updatePrices,
        recentDays: dto.recentDays,
      }),
    );
  }

  @Post('pending')
  @ApiOperation({
    summary:
      'لیست «کاربران در انتظار ایمپورت» — ماندگار در دیتابیس؛ صفحه‌بندی ۵۰تایی + فیلتر روزِ ثبت‌نام (days=0 امروز، ۱ دیروز، …؛ خالی = همه)؛ رکوردهای ایمپورت‌شدهٔ کامل خودکار حذف می‌شوند',
  })
  async pending(@Body() dto: PendingListDto) {
    return ok(
      await this.priceUpdate.pendingUsers(dto.adminPhone, {
        page: dto.page,
        pageSize: dto.pageSize,
        days: dto.days ?? null,
      }),
    );
  }

  @Post('pascal-cookie')
  @ApiOperation({
    summary:
      'ستِ کوکی پاسکال از مودال پنل — پاک‌سازی هر سبک کپی، ستِ ران‌تایم (بدون ری‌استارت)، ذخیره در .env و سنجش زندهٔ لاگین؛ پاسخ hints/loggedIn/persisted/message دارد',
  })
  async setPascalCookie(@Body() dto: SetPascalCookieDto) {
    return ok(await this.priceUpdate.setPascalCookieFromUi(dto.adminPhone, dto.cookie));
  }

  @Post('fetch-phone')
  @ApiOperation({
    summary:
      'شمارهٔ موبایل یک فروشندهٔ پاسکال — دو مکانیزم به‌ترتیب: اندپوینت قدیمی get_seller_phone_number (s_id/p_id، فقط کوکی — عین برنامهٔ قدیمی) و در شکستِ آن اندپوینت مرورگر get-user-phone-number-for-the-seller (user_id)؛ هر کوکی فقط ۳۰ شماره؛ cookie اختیاری = کوکی مشخص همین درخواست (گرفتن گروهی چندکوکیه — ۱-۱۲)؛ با bUserName شماره روی رکورد «در انتظار ایمپورت» هم ذخیره می‌شود؛ سهمیهٔ باقی‌مانده در پاسخ',
  })
  async fetchPhone(@Body() dto: FetchPhoneDto) {
    return ok(
      await this.priceUpdate.fetchPhone(dto.adminPhone, {
        sId: dto.sId,
        pId: dto.pId,
        sProfileId: dto.sProfileId,
        bUserName: dto.bUserName,
        cookie: dto.cookie,
      }),
    );
  }

  @Post('my-ip')
  @ApiOperation({
    summary:
      'آی‌پی عام خروجی بک‌اند (۱-۱۲) — همان IPای که باسکول می‌بیند؛ گرفتن گروهی چندکوکیه قبل از رفتن روی کوکی بعدی با آن می‌سنجه که IP برای هیچ کوکی دیگری استفاده نشده (باسکول با یک IP و چند کوکی همهٔ شماره‌ها را بلاک می‌کند)',
  })
  async myIp(@Body() dto: MyIpDto) {
    return ok(await this.priceUpdate.myIp(dto.adminPhone));
  }

  @Post('set-phone')
  @ApiOperation({
    summary:
      'ثبت دستی شمارهٔ موبایل روی رکورد «در انتظار ایمپورت» — وقتی گرفتن خودکار از پاسکال به هر دلیلی نشد؛ شماره اول در دیتابیس ذخیره می‌شود (بدون مصرف سهمیهٔ کوکی) و فرانت بلافاصله ایمپورت کامل را شروع می‌کند (خواستهٔ مالک ۲۴-۱۱)',
  })
  async setPhone(@Body() dto: SetPendingPhoneDto) {
    return ok(
      await this.priceUpdate.setPendingPhone(dto.adminPhone, {
        bUserName: dto.bUserName,
        phone: dto.phone,
      }),
    );
  }

  @Post('extract-user')
  @ApiOperation({
    summary:
      'پیش‌ایمپورت یک یوزرنیم پاسکال — اول چک bUserName در ایمچ (موجود = بدون تماس با پاسکال)؛ غایب = گرفتن شمارهٔ موبایل برای شروع ایمپورت کامل',
  })
  async extractUser(@Body() dto: ExtractUserDto) {
    return ok(await this.priceUpdate.extractUser(dto.adminPhone, { userName: dto.userName }));
  }
}
