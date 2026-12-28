import { ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsOptional, IsString, Length, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

/** یک مخاطب گوشی — نام نمایشی + شماره (نرمال‌سازی سمت سرور) */
export class ContactInputDto {
  @ApiPropertyOptional({ description: 'نام ذخیره‌شده در گوشی' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsString()
  @Length(1, 32)
  phone!: string;
}

/** POST /contacts/import — لود یک‌بارهٔ مخاطبین گوشی در آیمچ */
export class ImportContactsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2000, { message: 'هر ارسال حداکثر ۲۰۰۰ مخاطب دارد.' })
  @ValidateNested({ each: true })
  @Type(() => ContactInputDto)
  items!: ContactInputDto[];
}

/** DELETE /contacts/:id — حذف یک مخاطب از لیست من */
export class ContactIdDto {
  @IsString()
  @Length(1, 40)
  id!: string;
}

// ─── دفتر مشتریان (۲۸-۱۲ «کاتالوگ حرفه‌ای») ─────────────────────────────

/** POST /contacts/addCustomer — افزودن مشتری دستی (نام + شماره + یادداشت) */
export class AddCustomerDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsString()
  @Length(1, 32)
  phone!: string;

  /** یادداشت فروشنده — محل تحویل، شرایط خاص و… */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/** POST /contacts/updateCustomer — ویرایش نام/یادداشت مشتری */
export class UpdateCustomerDto extends ContactIdDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/** POST /contacts/setCustomerFlag — برداشتن/گذاشتن نشان مشتری روی مخاطب */
export class SetCustomerFlagDto extends ContactIdDto {
  @IsBoolean()
  isCustomer!: boolean;
}

/** POST /contacts/importCustomers — لود مخاطبین گوشی با نشان مشتری (Picker) */
export class ImportCustomersDto extends ImportContactsDto {}
