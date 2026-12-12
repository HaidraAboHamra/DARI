import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import type { MerchantToday } from '@dari/contracts';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { TodayService } from './today.service';

/** The merchant's day at a glance — `/v1/merchant/businesses/:id/today`. */
@Controller({ path: 'merchant/businesses/:id/today', version: '1' })
export class TodayController {
  constructor(private readonly today: TodayService) {}

  @Get()
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<MerchantToday> {
    return this.today.today(user, id);
  }
}
