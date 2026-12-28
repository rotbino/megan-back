import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ok } from '../common/api-response';
import { ContactsService } from './contacts.service';
import {
  AddCustomerDto,
  ContactIdDto,
  ImportContactsDto,
  ImportCustomersDto,
  SetCustomerFlagDto,
  UpdateCustomerDto,
} from './dto';
import type { AuthUser } from '../common/guards';

/** مخاطبین گوشی — «ارسال به مخاطبین» (خواسته مالک ۴-۱۱) + دفتر مشتریان (۲۸-۱۲) */
@ApiTags('contacts')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Post('import')
  @ApiOperation({ summary: 'لود یک‌بارهٔ مخاطبین گوشی (Contact Picker)' })
  async importContacts(@CurrentUser() user: AuthUser, @Body() dto: ImportContactsDto) {
    return ok(await this.contacts.importContacts(user, dto));
  }

  @Post('getMyContacts')
  @ApiOperation({ summary: 'لیست مخاطبین من + عضویت در آیمچ' })
  async getMyContacts(@CurrentUser() user: AuthUser) {
    return ok(await this.contacts.getMyContacts(user));
  }

  @Post('delete')
  @ApiOperation({ summary: 'حذف یک مخاطب از لیست من' })
  async deleteContact(@CurrentUser() user: AuthUser, @Body() dto: ContactIdDto) {
    return ok(await this.contacts.deleteContact(user, dto.id));
  }

  // ─── دفتر مشتریان (۲۸-۱۲ «کاتالوگ حرفه‌ای») ───────────────────────────

  @Post('listCustomers')
  @ApiOperation({ summary: 'دفتر مشتریان من + سوابق استعلام هر مشتری' })
  async listCustomers(@CurrentUser() user: AuthUser) {
    return ok(await this.contacts.listCustomers(user));
  }

  @Post('addCustomer')
  @ApiOperation({ summary: 'افزودن مشتری دستی — نام + شماره + یادداشت' })
  async addCustomer(@CurrentUser() user: AuthUser, @Body() dto: AddCustomerDto) {
    return ok(await this.contacts.addCustomer(user, dto));
  }

  @Post('importCustomers')
  @ApiOperation({ summary: 'افزودن مشتری از مخاطبین گوشی (Contact Picker) با نشان مشتری' })
  async importCustomers(@CurrentUser() user: AuthUser, @Body() dto: ImportCustomersDto) {
    return ok(await this.contacts.importCustomers(user, dto));
  }

  @Post('updateCustomer')
  @ApiOperation({ summary: 'ویرایش نام/یادداشت مشتری' })
  async updateCustomer(@CurrentUser() user: AuthUser, @Body() dto: UpdateCustomerDto) {
    return ok(await this.contacts.updateCustomer(user, dto.id, dto));
  }

  @Post('setCustomerFlag')
  @ApiOperation({ summary: 'برداشتن نشان مشتری از مخاطب (مخاطب حذف نمی‌شود)' })
  async setCustomerFlag(@CurrentUser() user: AuthUser, @Body() dto: SetCustomerFlagDto) {
    return ok(await this.contacts.setCustomerFlag(user, dto.id, dto.isCustomer));
  }
}
