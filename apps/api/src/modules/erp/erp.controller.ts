import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  type AgingRow,
  type DebtReminder,
  type BalanceSheet,
  type CreateAccountInput,
  createAccountSchema,
  type CreateJournalInput,
  createJournalSchema,
  type CreatePartyInput,
  createPartySchema,
  type CreateVoucherInput,
  createVoucherSchema,
  type ErpAccount,
  type ErpOverview,
  type ExchangeRate,
  type JournalEntry,
  type JournalQuery,
  journalQuerySchema,
  type LockPeriodInput,
  lockPeriodSchema,
  type Party,
  type PartyQuery,
  partyQuerySchema,
  type PartyStatement,
  type ProfitAndLoss,
  type ReportRange,
  reportRangeSchema,
  type SetExchangeRateInput,
  setExchangeRateSchema,
  type TrialBalanceRow,
  type UpdateAccountInput,
  updateAccountSchema,
  type UpdatePartyInput,
  updatePartySchema,
  type Voucher,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { ErpService } from './erp.service';

const voucherQuery = reportRangeSchema.extend({ partyId: z.uuid().optional() });
const agingQuery = z.object({ kind: z.enum(['customer', 'supplier']).default('customer') });

/** Merchant ERP core — `/v1/merchant/businesses/:id/erp/…` (docs/MERCHANT_ERP.md). */
@Controller({ path: 'merchant/businesses/:id/erp', version: '1' })
export class ErpController {
  constructor(private readonly erp: ErpService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ErpOverview> {
    return this.erp.overview(user, id);
  }

  // Chart of accounts
  @Get('accounts')
  accounts(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ErpAccount[]> {
    return this.erp.accounts(user, id);
  }
  @Post('accounts')
  createAccount(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(createAccountSchema)) body: CreateAccountInput): Promise<ErpAccount> {
    return this.erp.createAccount(user, id, body);
  }
  @Patch('accounts/:accountId')
  updateAccount(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Body(zod(updateAccountSchema)) body: UpdateAccountInput,
  ): Promise<ErpAccount> {
    return this.erp.updateAccount(user, id, accountId, body);
  }

  // Exchange rates
  @Get('rates')
  rates(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ExchangeRate[]> {
    return this.erp.rates(user, id);
  }
  @Post('rates')
  setRate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(setExchangeRateSchema)) body: SetExchangeRateInput): Promise<ExchangeRate> {
    return this.erp.setRate(user, id, body);
  }

  // Customers, suppliers, debts
  @Get('parties')
  parties(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(partyQuerySchema)) q: PartyQuery): Promise<Party[]> {
    return this.erp.parties(user, id, q);
  }
  @Post('parties')
  createParty(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(createPartySchema)) body: CreatePartyInput): Promise<Party> {
    return this.erp.createParty(user, id, body);
  }
  @Get('parties/:partyId')
  party(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('partyId', ParseUUIDPipe) partyId: string): Promise<Party> {
    return this.erp.party(user, id, partyId);
  }
  @Patch('parties/:partyId')
  updateParty(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('partyId', ParseUUIDPipe) partyId: string,
    @Body(zod(updatePartySchema)) body: UpdatePartyInput,
  ): Promise<Party> {
    return this.erp.updateParty(user, id, partyId, body);
  }
  @Get('parties/:partyId/statement')
  statement(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('partyId', ParseUUIDPipe) partyId: string,
    @Query(zod(reportRangeSchema)) range: ReportRange,
  ): Promise<PartyStatement> {
    return this.erp.statement(user, id, partyId, range);
  }

  // Vouchers
  @Get('vouchers')
  vouchers(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(voucherQuery)) q: z.infer<typeof voucherQuery>): Promise<Voucher[]> {
    return this.erp.vouchers(user, id, q);
  }
  @Post('vouchers')
  createVoucher(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(createVoucherSchema)) body: CreateVoucherInput): Promise<Voucher> {
    return this.erp.createVoucher(user, id, body);
  }
  @Post('vouchers/:voucherId/void')
  voidVoucher(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('voucherId', ParseUUIDPipe) voucherId: string): Promise<Voucher> {
    return this.erp.voidVoucher(user, id, voucherId);
  }

  // Journal & period lock
  @Get('journal')
  journal(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(journalQuerySchema)) q: JournalQuery) {
    return this.erp.journal(user, id, q) as Promise<{ items: JournalEntry[]; nextCursor: string | null }>;
  }
  @Post('journal')
  createJournal(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(createJournalSchema)) body: CreateJournalInput) {
    return this.erp.createJournal(user, id, body);
  }
  @Post('journal/:entryId/reverse')
  reverse(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('entryId', ParseUUIDPipe) entryId: string) {
    return this.erp.reverseEntry(user, id, entryId);
  }
  @Post('lock')
  lock(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(lockPeriodSchema)) body: LockPeriodInput) {
    return this.erp.lock(user, id, body.through);
  }

  // Reports
  @Get('reports/aging')
  aging(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(agingQuery)) q: { kind: 'customer' | 'supplier' }): Promise<AgingRow[]> {
    return this.erp.aging(user, id, q.kind);
  }

  @Post('parties/:partyId/remind')
  remind(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('partyId', ParseUUIDPipe) partyId: string): Promise<DebtReminder> {
    return this.erp.remind(user, id, partyId);
  }

  @Get('reports/trial-balance')
  trialBalance(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(reportRangeSchema)) range: ReportRange): Promise<TrialBalanceRow[]> {
    return this.erp.trialBalance(user, id, range);
  }
  @Get('reports/profit-and-loss')
  profitAndLoss(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(reportRangeSchema)) range: ReportRange): Promise<ProfitAndLoss> {
    return this.erp.profitAndLoss(user, id, range);
  }
  @Get('reports/balance-sheet')
  balanceSheet(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(reportRangeSchema)) range: ReportRange): Promise<BalanceSheet> {
    return this.erp.balanceSheet(user, id, range);
  }
}
