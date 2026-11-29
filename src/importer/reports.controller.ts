import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ok } from '../common/api-response';
import { AdminJwtAuthGuard } from '../admin/admin-auth/admin-jwt.guard';
import { ReportsService } from './reports.service';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

class ReportsSegmentQueryDto {
  @IsString()
  segment!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(100)
  pageSize?: number = 20;
}

class GeoQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  provinceId?: number;
}

class CategoryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;
}

/**
 * داشبورد گزارش آگهی‌ها — «دیتا ایمپورت → داشبورد گزارش».
 * overview یک‌جا همهٔ آمار نمودارها را می‌دهد (کش ۲ دقیقه‌ای در سرویس)؛
 * users/ads دریل‌داون کلیک‌خورِ نمودارها هستند.
 * پشت AdminJwtAuthGuard مثل بقیهٔ ابزارهای ایمپورتر.
 */
@ApiTags('importer')
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@UseGuards(AdminJwtAuthGuard)
@Controller('importer/reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'همهٔ آمار داشبورد گزارش — KPI، سطل‌های آگهی/کاربر، وضعیت‌ها، تایم‌لاین' })
  async overview() {
    return ok(await this.reports.overview());
  }

  @Get('geo')
  @ApiOperation({ summary: 'پراکندگی جغرافیایی کاربران و آگهی‌ها — استان‌ها (بدون پارامتر) یا شهرهای یک استان (provinceId)' })
  async geo(@Query() dto: GeoQueryDto) {
    return ok(await this.reports.geo(dto.provinceId));
  }

  @Get('categories')
  @ApiOperation({ summary: 'پراکندگی آگهی/فروشنده روی گروه‌های اصلی کالا — بدون پارامتر = ریشه‌ها؛ categoryId = زیرگروه‌های همان گره' })
  async categories(@Query() dto: CategoryQueryDto) {
    return ok(await this.reports.categories(dto.categoryId));
  }

  @Get('price-updates')
  @ApiOperation({ summary: 'تعداد و درصد آگهی‌های دارای آپدیت قیمت در ۱..۱۲ ماه اخیر (پنجره‌های تجمعی)' })
  async priceUpdates() {
    return ok(await this.reports.priceUpdates());
  }

  @Get('users')
  @ApiOperation({ summary: 'دریل‌داون: کاربرانِ یک تکهٔ نمودار (بستهٔ فعال، بدون آگهی، سطل × آگهی…)' })
  async users(@Query() dto: ReportsSegmentQueryDto) {
    return ok(await this.reports.users(dto.segment, dto.page, dto.pageSize));
  }

  @Get('ads')
  @ApiOperation({ summary: 'دریل‌داون: آگهی‌های یک تکهٔ نمودار (وضعیت، بدون عکس، دستهٔ ×، کهنگی قیمت…)' })
  async ads(@Query() dto: ReportsSegmentQueryDto) {
    return ok(await this.reports.ads(dto.segment, dto.page, dto.pageSize));
  }
}

/* ليست مجاز segmentها — فقط برای مستندسازی/ولیدیشن سمت فرانت؛ سرویس خودش چک می‌کند */
export const USER_SEGMENTS = [
  'premium-active', 'package-1', 'package-2', 'package-3',
  'pascal', 'native', 'stub', 'daymat',
  'never-login', 'logged-in', 'contacted', 'came-after-contact',
  'failed', 'no-ads', 'with-ads',
  'ads-1', 'ads-2', 'ads-3-5', 'ads-6-10', 'ads-11-20', 'ads-21-50', 'ads-51-100', 'ads-100plus',
  // ۳۰-۱۱ — پراکندگی‌ها و آپدیت قیمت
  'geo-p-<provinceId>', 'geo-c-<cityId>', 'cat-user-<categoryId>',
  'price-update-1' /* ۱..۱۲ */,
] as const;

export const AD_SEGMENTS = [
  'status-pending', 'status-confirmed', 'status-rejected', 'status-deleted',
  'is-old', 'is-new', 'has-video', 'ladder', 'elevated',
  'no-photos', 'has-photos', 'edited', 'price-stale-1y',
  'owner-logged-in', 'owner-pascal', 'owner-native',
  // ۳۰-۱۱ — پراکندگی‌ها
  'cat-<id>', 'cat-tree-<id>', 'geo-p-<provinceId>', 'geo-c-<cityId>',
] as const;
