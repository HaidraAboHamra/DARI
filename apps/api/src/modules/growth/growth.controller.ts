import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  type AdminReferralStats,
  type BusinessWallet,
  type PromoBanner,
  type PromoBannerInput,
  promoBannerSchema,
  promoQuerySchema,
  redeemReferralSchema,
  type ReferralOverview,
  type ReferralSettings,
  referralSettingsSchema,
  type Withdrawal,
  withdrawalPaySchema,
  withdrawalRejectSchema,
  type WithdrawalRequestInput,
  withdrawalRequestSchema,
  type WithdrawalSettings,
  withdrawalSettingsSchema,
  withdrawalsQuerySchema,
} from '@dari/contracts';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { ReferralService } from '../wallet/referral.service';
import { PromosService } from './promos.service';
import { WithdrawalsService } from './withdrawals.service';

/** Earnings withdrawals, invite rewards and promo banners for everyone. */
@Controller({ version: '1' })
export class GrowthController {
  constructor(
    private readonly withdrawals: WithdrawalsService,
    private readonly referrals: ReferralService,
    private readonly promos: PromosService,
  ) {}

  @Post('wallet/withdrawals')
  withdraw(@CurrentUser() user: AuthUser, @Body(zod(withdrawalRequestSchema)) body: WithdrawalRequestInput): Promise<Withdrawal> {
    return this.withdrawals.request(user, body);
  }

  @Get('wallet/withdrawals')
  myWithdrawals(@CurrentUser() user: AuthUser): Promise<Withdrawal[]> {
    return this.withdrawals.mine(user);
  }

  @Get('businesses/:id/wallet')
  businessWallet(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<BusinessWallet> {
    return this.withdrawals.businessWallet(user, id);
  }

  @Get('referrals/me')
  referral(@CurrentUser() user: AuthUser): Promise<ReferralOverview> {
    return this.referrals.overview(user);
  }

  @Post('referrals/redeem')
  @HttpCode(200)
  redeem(@CurrentUser() user: AuthUser, @Body(zod(redeemReferralSchema)) body: z.infer<typeof redeemReferralSchema>): Promise<ReferralOverview> {
    return this.referrals.redeem(user, body.code);
  }

  @Public()
  @Get('promos')
  live(@Query(zod(promoQuerySchema)) q: z.infer<typeof promoQuerySchema>): Promise<PromoBanner[]> {
    return this.promos.live(q.placement);
  }

  @Public()
  @Post('promos/:id/click')
  @HttpCode(204)
  async click(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.promos.click(id);
  }
}

/** Staff side: paying withdrawals (finance), the referral programme and banners (marketing). */
@Controller({ path: 'admin', version: '1' })
export class AdminGrowthController {
  constructor(
    private readonly withdrawals: WithdrawalsService,
    private readonly referrals: ReferralService,
    private readonly promos: PromosService,
  ) {}

  @RequirePermission('wallet.view')
  @Get('withdrawals')
  list(@Query(zod(withdrawalsQuerySchema)) q: z.infer<typeof withdrawalsQuerySchema>): Promise<Withdrawal[]> {
    return this.withdrawals.list(q);
  }

  @RequirePermission('wallet.manage')
  @Post('withdrawals/:id/pay')
  @HttpCode(200)
  pay(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(withdrawalPaySchema)) body: z.infer<typeof withdrawalPaySchema>): Promise<Withdrawal> {
    return this.withdrawals.pay(user, id, body.reference);
  }

  @RequirePermission('wallet.manage')
  @Post('withdrawals/:id/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(withdrawalRejectSchema)) body: z.infer<typeof withdrawalRejectSchema>): Promise<Withdrawal> {
    return this.withdrawals.reject(user, id, body.reason);
  }

  @RequirePermission('wallet.view')
  @Get('withdrawals/settings')
  withdrawalSettings(): Promise<WithdrawalSettings> {
    return this.withdrawals.withdrawalSettings();
  }

  @RequirePermission('wallet.manage')
  @Put('withdrawals/settings')
  saveWithdrawalSettings(@CurrentUser() user: AuthUser, @Body(zod(withdrawalSettingsSchema)) body: WithdrawalSettings): Promise<WithdrawalSettings> {
    return this.withdrawals.saveSettings(user, body);
  }

  @RequirePermission('marketing.manage')
  @Get('referrals')
  referralStats(): Promise<AdminReferralStats> {
    return this.referrals.stats();
  }

  @RequirePermission('marketing.manage')
  @Get('referrals/settings')
  referralSettings(): Promise<ReferralSettings> {
    return this.referrals.referralSettings();
  }

  @RequirePermission('marketing.manage')
  @Put('referrals/settings')
  saveReferralSettings(@CurrentUser() user: AuthUser, @Body(zod(referralSettingsSchema)) body: ReferralSettings): Promise<ReferralSettings> {
    return this.referrals.saveSettings(user, body);
  }

  @RequirePermission('marketing.manage')
  @Get('promos')
  promoList(): Promise<PromoBanner[]> {
    return this.promos.all();
  }

  @RequirePermission('marketing.manage')
  @Post('promos')
  createPromo(@CurrentUser() user: AuthUser, @Body(zod(promoBannerSchema)) body: PromoBannerInput): Promise<PromoBanner> {
    return this.promos.create(user, body);
  }

  @RequirePermission('marketing.manage')
  @Put('promos/:id')
  updatePromo(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(promoBannerSchema)) body: PromoBannerInput): Promise<PromoBanner> {
    return this.promos.update(user, id, body);
  }

  @RequirePermission('marketing.manage')
  @Delete('promos/:id')
  @HttpCode(204)
  async removePromo(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.promos.remove(user, id);
  }
}
