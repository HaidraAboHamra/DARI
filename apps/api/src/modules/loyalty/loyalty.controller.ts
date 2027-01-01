import { Body, Controller, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import {
  type AdminLoyaltyStats,
  type LoyaltyOverview,
  type LoyaltySettings,
  loyaltySettingsSchema,
  plusRenewSchema,
  type PlusSubscribeInput,
  plusSubscribeSchema,
  type RedeemPointsInput,
  redeemPointsSchema,
} from '@dari/contracts';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { LoyaltyService } from './loyalty.service';

@Controller({ path: 'loyalty', version: '1' })
export class LoyaltyController {
  constructor(private readonly loyalty: LoyaltyService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser): Promise<LoyaltyOverview> {
    return this.loyalty.overview(user);
  }

  /** What points and the subscription give, for whoever has not signed in yet. */
  @Public()
  @Get('terms')
  terms(): Promise<LoyaltySettings> {
    return this.loyalty.terms();
  }

  @Post('redeem')
  @HttpCode(200)
  redeem(@CurrentUser() user: AuthUser, @Body(zod(redeemPointsSchema)) body: RedeemPointsInput): Promise<LoyaltyOverview> {
    return this.loyalty.redeem(user, body);
  }

  @Post('plus')
  @HttpCode(200)
  subscribe(@CurrentUser() user: AuthUser, @Body(zod(plusSubscribeSchema)) body: PlusSubscribeInput): Promise<LoyaltyOverview> {
    return this.loyalty.subscribe(user, body);
  }

  @Patch('plus')
  renew(@CurrentUser() user: AuthUser, @Body(zod(plusRenewSchema)) body: z.infer<typeof plusRenewSchema>): Promise<LoyaltyOverview> {
    return this.loyalty.setAutoRenew(user, body.autoRenew);
  }
}

@Controller({ path: 'admin/loyalty', version: '1' })
export class AdminLoyaltyController {
  constructor(private readonly loyalty: LoyaltyService) {}

  @RequirePermission('marketing.manage')
  @Get()
  stats(): Promise<AdminLoyaltyStats> {
    return this.loyalty.stats();
  }

  @RequirePermission('marketing.manage')
  @Put('settings')
  save(@CurrentUser() user: AuthUser, @Body(zod(loyaltySettingsSchema)) body: LoyaltySettings): Promise<LoyaltySettings> {
    return this.loyalty.saveTerms(user, body);
  }
}
