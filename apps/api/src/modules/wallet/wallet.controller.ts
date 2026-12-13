import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  type AdminWalletSummary,
  type CashInInput,
  type CommissionSettings,
  commissionSettingsSchema,
  cashInSchema,
  type CashInPoint,
  type CashInPointInput,
  cashInPointSchema,
  type CreateTopupInput,
  createTopupSchema,
  type CursorQuery,
  cursorQuerySchema,
  type Page,
  type RejectTopupInput,
  rejectTopupSchema,
  type TopupRequest,
  topupQuerySchema,
  type WalletAdjustInput,
  walletAdjustSchema,
  type WalletEntry,
  type WalletLookup,
  walletLookupSchema,
  type WalletMoveResult,
  type WalletOverview,
  type WalletSettings,
  walletSettingsSchema,
  type WalletTransferInput,
  walletTransferSchema,
} from '@dari/contracts';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { OrderMoneyService } from './order-money.service';
import { WalletService } from './wallet.service';

/** «محفظتي»: every signed-in user has one. */
@Controller({ path: 'wallet', version: '1' })
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser): Promise<WalletOverview> {
    return this.wallet.overview(user);
  }

  @Get('entries')
  entries(@CurrentUser() user: AuthUser, @Query(zod(cursorQuerySchema)) q: CursorQuery): Promise<Page<WalletEntry>> {
    return this.wallet.entries(user, q.cursor, q.limit);
  }

  @Post('topups')
  topup(@CurrentUser() user: AuthUser, @Body(zod(createTopupSchema)) body: CreateTopupInput): Promise<TopupRequest> {
    return this.wallet.requestTopup(user, body);
  }

  @Get('lookup')
  lookup(@CurrentUser() user: AuthUser, @Query(zod(walletLookupSchema)) q: z.infer<typeof walletLookupSchema>): Promise<WalletLookup> {
    return this.wallet.lookup(user, q.phone);
  }

  @Post('transfer')
  @HttpCode(200)
  transfer(@CurrentUser() user: AuthUser, @Body(zod(walletTransferSchema)) body: WalletTransferInput): Promise<WalletMoveResult> {
    return this.wallet.transfer(user, body);
  }

  @Post('cash-in')
  @HttpCode(200)
  cashIn(@CurrentUser() user: AuthUser, @Body(zod(cashInSchema)) body: CashInInput): Promise<WalletMoveResult> {
    return this.wallet.cashIn(user, body);
  }
}

/** Finance: top-up queue, cash-in points, corrections, channel settings. */
@Controller({ path: 'admin/wallet', version: '1' })
export class AdminWalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly orderMoney: OrderMoneyService,
  ) {}

  @RequirePermission('wallet.view')
  @Get('summary')
  summary(): Promise<AdminWalletSummary> {
    return this.wallet.summary();
  }

  @RequirePermission('wallet.view')
  @Get('topups')
  topups(@Query(zod(topupQuerySchema)) q: z.infer<typeof topupQuerySchema>): Promise<TopupRequest[]> {
    return this.wallet.topups(q);
  }

  @RequirePermission('wallet.manage')
  @Post('topups/:topupId/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthUser, @Param('topupId', ParseUUIDPipe) id: string): Promise<TopupRequest> {
    return this.wallet.approveTopup(user, id);
  }

  @RequirePermission('wallet.manage')
  @Post('topups/:topupId/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: AuthUser, @Param('topupId', ParseUUIDPipe) id: string, @Body(zod(rejectTopupSchema)) body: RejectTopupInput): Promise<TopupRequest> {
    return this.wallet.rejectTopup(user, id, body.reason);
  }

  @RequirePermission('wallet.view')
  @Get('points')
  points(): Promise<CashInPoint[]> {
    return this.wallet.points();
  }

  @RequirePermission('wallet.manage')
  @Post('points')
  savePoint(@CurrentUser() user: AuthUser, @Body(zod(cashInPointSchema)) body: CashInPointInput): Promise<CashInPoint> {
    return this.wallet.savePoint(user, body);
  }

  @RequirePermission('wallet.manage')
  @Delete('points/:userId')
  @HttpCode(204)
  disablePoint(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string): Promise<void> {
    return this.wallet.disablePoint(user, userId);
  }

  @RequirePermission('wallet.manage')
  @Post('adjust')
  @HttpCode(200)
  adjust(@CurrentUser() user: AuthUser, @Body(zod(walletAdjustSchema)) body: WalletAdjustInput): Promise<WalletMoveResult> {
    return this.wallet.adjust(user, body);
  }

  @RequirePermission('wallet.view')
  @Get('settings')
  settings(): Promise<WalletSettings> {
    return this.wallet.walletSettings();
  }

  @RequirePermission('wallet.manage')
  @Put('settings')
  saveSettings(@CurrentUser() user: AuthUser, @Body(zod(walletSettingsSchema)) body: WalletSettings): Promise<WalletSettings> {
    return this.wallet.saveSettings(user, body);
  }

  @RequirePermission('wallet.view')
  @Get('commissions')
  commissions(): Promise<CommissionSettings> {
    return this.orderMoney.commissionSettings();
  }

  @RequirePermission('wallet.manage')
  @Put('commissions')
  saveCommissions(@CurrentUser() user: AuthUser, @Body(zod(commissionSettingsSchema)) body: CommissionSettings): Promise<CommissionSettings> {
    return this.orderMoney.saveCommissionSettings(user, body);
  }
}
