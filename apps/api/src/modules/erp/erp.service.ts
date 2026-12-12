import { Inject, Injectable } from '@nestjs/common';
import {
  type AgingRow,
  type BalanceSheet,
  type DebtReminder,
  debtReminderText,
  formatMoney,
  type CreateAccountInput,
  type CreateJournalInput,
  type CreatePartyInput,
  type CreateVoucherInput,
  type CurrencyAmount,
  type ErpAccount,
  type ErpCurrency,
  type ErpOverview,
  type ExchangeRate,
  isDebitNormal,
  type JournalEntry,
  type JournalQuery,
  type Party,
  type PartyQuery,
  type PartyStatement,
  type ProfitAndLoss,
  type ReportRange,
  type SetExchangeRateInput,
  toBase,
  toMinor,
  type TrialBalanceRow,
  type UpdateAccountInput,
  type UpdatePartyInput,
  type Voucher,
} from '@dari/contracts';
import { alias } from 'drizzle-orm/pg-core';
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, lt, lte, ne, or, type SQL, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import {
  erpAccounts,
  erpExchangeRates,
  erpJournalEntries,
  erpJournalLines,
  erpParties,
  erpSettings,
  erpVouchers,
  businesses,
  inventoryItems,
  products,
  users,
} from '../../infrastructure/database/schema';
import { BusinessAccessService } from '../directory/business-access.service';
import type { BusinessPermission } from '../directory/business-permissions';
import { PlansService } from '../directory/plans.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';
import { v7 as uuidv7 } from 'uuid';
import { BooksService, todayLocal } from './books.service';

type AccountRow = typeof erpAccounts.$inferSelect;
type PartyRow = typeof erpParties.$inferSelect;

const toAccount = (a: AccountRow): ErpAccount => ({
  id: a.id,
  code: a.code,
  name: a.name,
  type: a.type,
  systemKey: a.systemKey,
  currency: a.currency,
  quickExpense: a.quickExpense,
  isActive: a.isActive,
});

/** Signed amount in original currency: + when the line is a debit. */
const signedCurrency = sql<number>`sum(case when ${erpJournalLines.debit} > 0 then ${erpJournalLines.amountCurrency} else -${erpJournalLines.amountCurrency} end)`;
const net = sql<number>`coalesce(sum(${erpJournalLines.debit} - ${erpJournalLines.credit}), 0)`;

/**
 * Merchant ERP core: chart of accounts, exchange rates, customers & suppliers with their
 * debts, money vouchers, manual journal entries and the financial statements.
 * Access: business permissions (owner/manager/accountant/cashier) + the paid service.
 */
@Injectable()
export class ErpService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly books: BooksService,
    private readonly access: BusinessAccessService,
    private readonly plans: PlansService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Permission + paid service + books opened. Every public method starts here. */
  private async guard(user: AuthUser, businessId: string, permission: BusinessPermission, service: 'ledger' | 'accounting' | 'ledger_or_accounting') {
    await this.access.require(user, businessId, permission);
    if (service === 'ledger_or_accounting') {
      const active = await this.plans.services(businessId);
      if (!active.includes('ledger') && !active.includes('accounting')) await this.plans.assertService(businessId, 'ledger');
    } else {
      await this.plans.assertService(businessId, service);
    }
    await this.books.open(businessId);
  }

  // ── Overview ───────────────────────────────────────────────────────────────
  async overview(user: AuthUser, businessId: string): Promise<ErpOverview> {
    await this.guard(user, businessId, 'parties.view', 'ledger_or_accounting');
    const today = todayLocal();
    const monthStart = `${today.slice(0, 7)}-01`;
    const [settings] = await this.db.select().from(erpSettings).where(eq(erpSettings.businessId, businessId));
    const accounts = await this.db.select().from(erpAccounts).where(eq(erpAccounts.businessId, businessId));
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const totals = await this.db
      .select({ accountId: erpJournalLines.accountId, currency: erpJournalLines.currency, net, cur: signedCurrency })
      .from(erpJournalLines)
      .where(eq(erpJournalLines.businessId, businessId))
      .groupBy(erpJournalLines.accountId, erpJournalLines.currency);
    const cash = new Map<ErpCurrency, number>();
    let receivable = 0;
    let payable = 0;
    for (const t of totals) {
      const a = byId.get(t.accountId);
      if (!a) continue;
      if (a.systemKey === 'cash_syp' || a.systemKey === 'cash_usd' || a.systemKey === 'bank' || (a.type === 'asset' && a.currency)) {
        cash.set(t.currency, (cash.get(t.currency) ?? 0) + Number(t.cur));
      }
      if (a.systemKey === 'receivable') receivable += Number(t.net);
      if (a.systemKey === 'payable') payable -= Number(t.net);
    }
    const pl = await this.profitAndLossRows(businessId, monthStart, today);
    return {
      baseCurrency: settings?.baseCurrency ?? 'SYP',
      rates: await this.latestRates(businessId),
      cash: [...cash].map(([currency, amount]) => ({ currency, amount })),
      receivable,
      payable,
      monthIncome: pl.totalIncome,
      monthExpenses: pl.totalExpenses,
      lockedThrough: settings?.lockedThrough ?? null,
      topDebtors: (await this.partyRows(businessId, { withDebt: true, limit: 200 })).filter((p) => p.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 5),
    };
  }

  // ── Debt follow-up ─────────────────────────────────────────────────────────
  /**
   * Open debt by age. Payments settle the oldest charges first (FIFO), so what is left
   * is dated by the charges still unpaid — the way a shopkeeper thinks about «old debt».
   */
  async aging(user: AuthUser, businessId: string, kind: 'customer' | 'supplier' = 'customer'): Promise<AgingRow[]> {
    await this.guard(user, businessId, 'parties.view', 'ledger_or_accounting');
    const today = todayLocal();
    const lines = await this.db
      .select({ partyId: erpJournalLines.partyId, date: erpJournalLines.date, debit: erpJournalLines.debit, credit: erpJournalLines.credit })
      .from(erpJournalLines)
      .where(and(eq(erpJournalLines.businessId, businessId), isNotNull(erpJournalLines.partyId)))
      .orderBy(asc(erpJournalLines.date), asc(erpJournalLines.id));
    const parties = await this.db
      .select({ id: erpParties.id, name: erpParties.name, phone: erpParties.phone, kind: erpParties.kind })
      .from(erpParties)
      .where(and(eq(erpParties.businessId, businessId), kind === 'customer' ? ne(erpParties.kind, 'supplier') : ne(erpParties.kind, 'customer')));
    const dayMs = 86_400_000;
    const ageOf = (date: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / dayMs));
    const rows: AgingRow[] = [];
    for (const p of parties) {
      const own = lines.filter((l) => l.partyId === p.id);
      const balance = own.reduce((a, l) => a + l.debit - l.credit, 0);
      // Customers owe us (debit side); we owe suppliers (credit side).
      const sign = kind === 'customer' ? 1 : -1;
      if (balance * sign <= 0) continue;
      const charges = own.map((l) => ({ date: l.date, amount: sign * (l.debit - l.credit) })).filter((c) => c.amount > 0);
      let paid = own.map((l) => sign * (l.debit - l.credit)).filter((x) => x < 0).reduce((a, x) => a - x, 0);
      const open: { date: string; amount: number }[] = [];
      for (const c of charges) {
        const settled = Math.min(paid, c.amount);
        paid -= settled;
        if (c.amount > settled) open.push({ date: c.date, amount: c.amount - settled });
      }
      const buckets: AgingRow['buckets'] = [0, 0, 0, 0];
      for (const o of open) {
        const age = ageOf(o.date);
        buckets[age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3] += o.amount;
      }
      rows.push({ party: p, total: sign * balance, buckets, oldestDays: open.length ? ageOf(open[0]!.date) : null });
    }
    return rows.sort((a, b) => (b.oldestDays ?? 0) - (a.oldestDays ?? 0) || b.total - a.total);
  }

  /**
   * Reminds a customer of their balance: in their Dari app when their account is linked
   * (at most once a day), plus ready WhatsApp/SMS links for the merchant to send the same text.
   */
  async remind(user: AuthUser, businessId: string, partyId: string): Promise<DebtReminder> {
    await this.guard(user, businessId, 'parties.manage', 'ledger_or_accounting');
    const [party] = await this.partyRows(businessId, {}, [partyId]);
    if (!party) throw new NotFoundError('الزبون');
    if (party.balance <= 0) throw new ConflictError(`لا دين على «${party.name}»`, 'NO_DEBT');
    const [row] = await this.db.select({ userId: erpParties.userId, lastRemindedAt: erpParties.lastRemindedAt }).from(erpParties).where(eq(erpParties.id, partyId));
    const [biz] = await this.db.select({ name: businesses.name }).from(businesses).where(eq(businesses.id, businessId));
    const message = debtReminderText(party.name, biz!.name, formatMoney(party.balance, 'SYP'));

    const recent = row?.lastRemindedAt && Date.now() - row.lastRemindedAt.getTime() < 20 * 3_600_000;
    let sentInApp = false;
    let lastRemindedAt = row?.lastRemindedAt ?? null;
    if (row?.userId && !recent) {
      await this.notifications.notify([{ userId: row.userId, type: 'debt.reminder', title: `تذكير من ${biz!.name}`, body: message, data: { businessId } }]);
      sentInApp = true;
    }
    if (!recent) {
      lastRemindedAt = new Date();
      await this.db.update(erpParties).set({ lastRemindedAt }).where(eq(erpParties.id, partyId));
      await this.audit.record(this.db, { actorId: user.id, action: 'erp.party.remind', entityType: 'erp_party', entityId: partyId, businessId });
    }
    const digits = party.phone?.replace(/[^\d]/g, '') ?? null;
    return {
      sentInApp,
      message,
      phone: party.phone,
      whatsappUrl: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null,
      smsUrl: party.phone ? `sms:${party.phone}?body=${encodeURIComponent(message)}` : null,
      lastRemindedAt: lastRemindedAt?.toISOString() ?? null,
    };
  }

  // ── Chart of accounts ──────────────────────────────────────────────────────
  async accounts(user: AuthUser, businessId: string): Promise<ErpAccount[]> {
    await this.guard(user, businessId, 'parties.view', 'ledger_or_accounting');
    const rows = await this.db.select().from(erpAccounts).where(eq(erpAccounts.businessId, businessId)).orderBy(asc(erpAccounts.code));
    return rows.map(toAccount);
  }

  async createAccount(user: AuthUser, businessId: string, input: CreateAccountInput): Promise<ErpAccount> {
    await this.guard(user, businessId, 'accounting.post', 'accounting');
    if (input.currency && input.type !== 'asset') throw new ValidationError('العملة تُحدد لحسابات الصندوق والبنك فقط');
    const [row] = await this.db
      .insert(erpAccounts)
      .values({ businessId, code: input.code, name: input.name, type: input.type, currency: input.currency ?? null, quickExpense: input.type === 'expense' })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new ConflictError(`رمز الحساب ${input.code} مستخدم`, 'ACCOUNT_CODE_TAKEN');
    return toAccount(row);
  }

  async updateAccount(user: AuthUser, businessId: string, accountId: string, input: UpdateAccountInput): Promise<ErpAccount> {
    await this.guard(user, businessId, 'accounting.post', 'accounting');
    const account = await this.books.account(businessId, accountId);
    if (input.isActive === false && account.systemKey) throw new ConflictError('حساب أساسي في النظام: يمكن تغيير اسمه فقط', 'SYSTEM_ACCOUNT');
    const [row] = await this.db
      .update(erpAccounts)
      .set({ ...(input.name && { name: input.name }), ...(input.isActive !== undefined && { isActive: input.isActive }) })
      .where(eq(erpAccounts.id, accountId))
      .returning();
    return toAccount(row!);
  }

  // ── Exchange rates ─────────────────────────────────────────────────────────
  async setRate(user: AuthUser, businessId: string, input: SetExchangeRateInput): Promise<ExchangeRate> {
    await this.guard(user, businessId, 'vouchers.write', 'ledger_or_accounting');
    const date = input.date ?? todayLocal();
    await this.db
      .insert(erpExchangeRates)
      .values({ businessId, currency: input.currency, date, rate: input.rate, setById: user.id })
      .onConflictDoUpdate({ target: [erpExchangeRates.businessId, erpExchangeRates.currency, erpExchangeRates.date], set: { rate: input.rate, setById: user.id } });
    // Dollar-priced items follow today's rate (rounded up to 100 lira, as usdToSypPrice).
    if (input.currency === 'USD' && date === todayLocal()) {
      await this.db.execute(sql`
        update ${products} p set price = (ceil(i.price_usd / 100.0 * ${input.rate} / 100) * 100)::int
        from ${inventoryItems} i
        where i.product_id = p.id and i.business_id = ${businessId} and i.price_usd is not null`);
    }
    return { currency: input.currency, date, rate: input.rate };
  }

  async rates(user: AuthUser, businessId: string): Promise<ExchangeRate[]> {
    await this.guard(user, businessId, 'parties.view', 'ledger_or_accounting');
    const rows = await this.db
      .select()
      .from(erpExchangeRates)
      .where(eq(erpExchangeRates.businessId, businessId))
      .orderBy(desc(erpExchangeRates.date))
      .limit(60);
    return rows.map((r) => ({ currency: r.currency, date: r.date, rate: Number(r.rate) }));
  }

  private async latestRates(businessId: string): Promise<ExchangeRate[]> {
    const rows = await this.db
      .selectDistinctOn([erpExchangeRates.currency], { currency: erpExchangeRates.currency, date: erpExchangeRates.date, rate: erpExchangeRates.rate })
      .from(erpExchangeRates)
      .where(eq(erpExchangeRates.businessId, businessId))
      .orderBy(erpExchangeRates.currency, desc(erpExchangeRates.date));
    return rows.map((r) => ({ currency: r.currency, date: r.date, rate: Number(r.rate) }));
  }

  // ── Parties & debts ────────────────────────────────────────────────────────
  async parties(user: AuthUser, businessId: string, q: PartyQuery): Promise<Party[]> {
    await this.guard(user, businessId, 'parties.view', 'ledger_or_accounting');
    return this.partyRows(businessId, q);
  }

  private async partyRows(businessId: string, q: Partial<PartyQuery>, ids?: string[]): Promise<Party[]> {
    const where: SQL[] = [eq(erpParties.businessId, businessId)];
    if (ids) where.push(inArray(erpParties.id, ids));
    if (q.kind) where.push(or(eq(erpParties.kind, q.kind), eq(erpParties.kind, 'both'))!);
    if (q.q) where.push(or(ilike(erpParties.name, `%${q.q}%`), ilike(erpParties.phone, `%${q.q.replace(/^0/, '')}%`))!);
    const balances = this.db
      .select({
        partyId: erpJournalLines.partyId,
        balance: sql<number>`sum(${erpJournalLines.debit} - ${erpJournalLines.credit})`.as('balance'),
        last: sql<string>`max(${erpJournalLines.date})`.as('last'),
      })
      .from(erpJournalLines)
      .where(and(eq(erpJournalLines.businessId, businessId), isNotNull(erpJournalLines.partyId)))
      .groupBy(erpJournalLines.partyId)
      .as('b');
    if (q.withDebt) where.push(ne(sql`coalesce(${balances.balance}, 0)`, 0));
    const rows = await this.db
      .select({ party: erpParties, balance: balances.balance, last: balances.last })
      .from(erpParties)
      .leftJoin(balances, eq(balances.partyId, erpParties.id))
      .where(and(...where))
      .orderBy(q.withDebt ? desc(sql`abs(coalesce(${balances.balance}, 0))`) : asc(erpParties.name))
      .limit(q.limit ?? 50);
    const perCurrency = rows.length
      ? await this.db
          .select({ partyId: erpJournalLines.partyId, currency: erpJournalLines.currency, amount: signedCurrency })
          .from(erpJournalLines)
          .where(and(eq(erpJournalLines.businessId, businessId), inArray(erpJournalLines.partyId, rows.map((r) => r.party.id))))
          .groupBy(erpJournalLines.partyId, erpJournalLines.currency)
      : [];
    return rows.map((r) => this.toParty(r.party, Number(r.balance ?? 0), perCurrency.filter((c) => c.partyId === r.party.id), r.last));
  }

  private toParty(p: PartyRow, balance: number, currencies: { currency: ErpCurrency; amount: number }[], last: string | null): Party {
    return {
      id: p.id,
      kind: p.kind,
      name: p.name,
      phone: p.phone,
      address: p.address,
      creditLimit: p.creditLimit,
      note: p.note,
      tags: p.tags,
      isActive: p.isActive,
      balance,
      balances: currencies.map((c) => ({ currency: c.currency, amount: Number(c.amount) })).filter((c) => c.amount !== 0),
      lastMovementAt: last,
      lastRemindedAt: p.lastRemindedAt?.toISOString() ?? null,
    };
  }

  async party(user: AuthUser, businessId: string, partyId: string): Promise<Party> {
    await this.guard(user, businessId, 'parties.view', 'ledger_or_accounting');
    const [p] = await this.partyRows(businessId, { limit: 1 }, [partyId]);
    if (!p) throw new NotFoundError('الزبون أو المورد');
    return p;
  }

  async createParty(user: AuthUser, businessId: string, input: CreatePartyInput): Promise<Party> {
    await this.guard(user, businessId, 'parties.manage', 'ledger_or_accounting');
    const linked = input.phone ? await this.db.select({ id: users.id }).from(users).where(eq(users.phone, input.phone)).limit(1) : [];
    const [row] = await this.db
      .insert(erpParties)
      .values({ businessId, ...input, tags: input.tags ?? [], creditLimit: input.creditLimit ?? null, userId: linked[0]?.id ?? null })
      .returning();
    return this.toParty(row!, 0, [], null);
  }

  async updateParty(user: AuthUser, businessId: string, partyId: string, input: UpdatePartyInput): Promise<Party> {
    await this.guard(user, businessId, 'parties.manage', 'ledger_or_accounting');
    const [row] = await this.db
      .update(erpParties)
      .set(input)
      .where(and(eq(erpParties.businessId, businessId), eq(erpParties.id, partyId)))
      .returning({ id: erpParties.id });
    if (!row) throw new NotFoundError('الزبون أو المورد');
    return (await this.partyRows(businessId, {}, [partyId]))[0]!;
  }

  async statement(user: AuthUser, businessId: string, partyId: string, range: ReportRange): Promise<PartyStatement> {
    await this.guard(user, businessId, 'parties.view', 'ledger_or_accounting');
    const [party] = await this.partyRows(businessId, {}, [partyId]);
    if (!party) throw new NotFoundError('الزبون أو المورد');
    const base = and(eq(erpJournalLines.businessId, businessId), eq(erpJournalLines.partyId, partyId));
    const [opening] = range.from
      ? await this.db.select({ net }).from(erpJournalLines).where(and(base, lt(erpJournalLines.date, range.from)))
      : [{ net: 0 }];
    const rows = await this.db
      .select({ line: erpJournalLines, number: erpJournalEntries.number, memo: erpJournalEntries.memo, source: erpJournalEntries.source })
      .from(erpJournalLines)
      .innerJoin(erpJournalEntries, eq(erpJournalEntries.id, erpJournalLines.entryId))
      .where(and(base, range.from ? gte(erpJournalLines.date, range.from) : undefined, range.to ? lte(erpJournalLines.date, range.to) : undefined))
      .orderBy(asc(erpJournalLines.date), asc(erpJournalEntries.number));
    let balance = Number(opening?.net ?? 0);
    const lines = rows.map((r) => {
      const amount = Number(r.line.debit) - Number(r.line.credit);
      balance += amount;
      return {
        date: r.line.date,
        entryNumber: r.number,
        memo: r.line.memo ?? r.memo,
        source: r.source,
        amount,
        currency: r.line.currency,
        amountCurrency: Number(r.line.amountCurrency) * Math.sign(amount),
        balance,
      };
    });
    return { party, opening: Number(opening?.net ?? 0), lines, closing: balance };
  }

  // ── Vouchers ───────────────────────────────────────────────────────────────
  async createVoucher(user: AuthUser, businessId: string, input: CreateVoucherInput): Promise<Voucher> {
    await this.guard(user, businessId, 'vouchers.write', 'ledger_or_accounting');
    const date = input.date ?? todayLocal();
    const id = await this.db.transaction(async (tx) => {
      const rate = input.rate ?? (await this.books.rate(businessId, input.currency, date, tx));
      const amount = toMinor(input.amount, input.currency);
      const baseAmount = toBase(amount, input.currency, rate);
      if (baseAmount <= 0) throw new ValidationError('المبلغ صغير جداً');

      const party = input.partyId ? await this.partyFor(tx, businessId, input.partyId) : null;
      const partyAccount = party ? await this.books.systemAccount(businessId, party.kind === 'supplier' ? 'payable' : 'receivable', tx) : null;
      const needsCash = input.kind === 'receipt' || input.kind === 'payment' || input.kind === 'expense';
      const cash = needsCash ? await this.cashFor(tx, businessId, input.cashAccountId, input.currency) : null;
      const other = await this.otherSide(tx, businessId, input);

      const money = { currency: input.currency, amountCurrency: amount, rate };
      const d = (accountId: string, partyId?: string) => ({ accountId, partyId: partyId ?? null, debit: baseAmount, credit: 0, ...money });
      const c = (accountId: string, partyId?: string) => ({ accountId, partyId: partyId ?? null, debit: 0, credit: baseAmount, ...money });
      const lines = {
        receipt: () => [d(cash!.id), c(partyAccount!.id, party!.id)],
        payment: () => [d(partyAccount!.id, party!.id), c(cash!.id)],
        expense: () => [d(other!.id), c(cash!.id)],
        customer_charge: () => [d(partyAccount!.id, party!.id), c(other!.id)],
        supplier_charge: () => [d(other!.id), c(partyAccount!.id, party!.id)],
      }[input.kind]();

      if (input.kind === 'customer_charge' && party?.creditLimit != null) {
        const [owed] = await tx.select({ net }).from(erpJournalLines).where(and(eq(erpJournalLines.businessId, businessId), eq(erpJournalLines.partyId, party.id)));
        if (Number(owed?.net ?? 0) + baseAmount > party.creditLimit) {
          throw new ConflictError(`يتجاوز حد الدين المسموح لـ«${party.name}» (${party.creditLimit.toLocaleString('ar-SY')} ل.س)`, 'CREDIT_LIMIT');
        }
      }

      const voucherId = uuidv7();
      const label = { receipt: 'قبض من', payment: 'دفع إلى', expense: 'مصروف', customer_charge: 'دين على', supplier_charge: 'دين لـ' }[input.kind];
      const entry = await this.books.post(
        { businessId, date, memo: input.memo ?? `${label} ${party?.name ?? other?.name ?? ''}`.trim(), source: 'voucher', sourceId: voucherId, createdById: user.id, lines },
        tx,
      );
      await tx.insert(erpVouchers).values({
        id: voucherId,
        businessId,
        kind: input.kind,
        date,
        partyId: party?.id ?? null,
        accountId: other?.id ?? null,
        cashAccountId: cash?.id ?? null,
        currency: input.currency,
        amount,
        rate,
        baseAmount,
        memo: input.memo ?? null,
        entryId: entry.id,
        createdById: user.id,
      });
      return voucherId;
    });
    return (await this.voucherRows(businessId, [id]))[0]!;
  }

  private async partyFor(tx: DbExecutor, businessId: string, partyId: string): Promise<PartyRow> {
    const [p] = await tx.select().from(erpParties).where(and(eq(erpParties.businessId, businessId), eq(erpParties.id, partyId)));
    if (!p) throw new NotFoundError('الزبون أو المورد');
    return p;
  }

  private async cashFor(tx: DbExecutor, businessId: string, accountId: string | undefined, currency: ErpCurrency): Promise<AccountRow> {
    const account = accountId ? await this.books.account(businessId, accountId, tx) : await this.books.cashAccount(businessId, currency, tx);
    if (account.type !== 'asset' || !account.currency) throw new ValidationError('اختر صندوقاً أو حساباً بنكياً');
    if (account.currency !== currency) throw new ValidationError(`«${account.name}» بعملة ${account.currency} وليس ${currency}`);
    return account;
  }

  private async otherSide(tx: DbExecutor, businessId: string, input: CreateVoucherInput): Promise<AccountRow | null> {
    if (input.kind === 'receipt' || input.kind === 'payment') return null;
    if (!input.accountId) {
      if (input.kind === 'customer_charge') return this.books.systemAccount(businessId, 'sales', tx);
      if (input.kind === 'supplier_charge') return this.books.systemAccount(businessId, 'purchases', tx);
    }
    const account = await this.books.account(businessId, input.accountId!, tx);
    const allowed = { expense: ['expense'], customer_charge: ['income'], supplier_charge: ['expense', 'asset'] }[input.kind];
    if (!allowed.includes(account.type) || account.systemKey === 'receivable' || account.systemKey === 'payable') {
      throw new ValidationError(`لا يمكن استخدام «${account.name}» هنا`);
    }
    return account;
  }

  async vouchers(user: AuthUser, businessId: string, range: ReportRange & { partyId?: string }): Promise<Voucher[]> {
    await this.guard(user, businessId, 'parties.view', 'ledger_or_accounting');
    const rows = await this.db
      .select({ id: erpVouchers.id })
      .from(erpVouchers)
      .where(
        and(
          eq(erpVouchers.businessId, businessId),
          range.from ? gte(erpVouchers.date, range.from) : undefined,
          range.to ? lte(erpVouchers.date, range.to) : undefined,
          range.partyId ? eq(erpVouchers.partyId, range.partyId) : undefined,
        ),
      )
      .orderBy(desc(erpVouchers.id))
      .limit(200);
    return this.voucherRows(businessId, rows.map((r) => r.id));
  }

  private async voucherRows(businessId: string, ids: string[]): Promise<Voucher[]> {
    if (!ids.length) return [];
    const account = alias(erpAccounts, 'other_account');
    const cash = alias(erpAccounts, 'cash_account');
    const rows = await this.db
      .select({
        v: erpVouchers,
        partyName: erpParties.name,
        accountName: account.name,
        cashName: cash.name,
        entryNumber: erpJournalEntries.number,
      })
      .from(erpVouchers)
      .innerJoin(erpJournalEntries, eq(erpJournalEntries.id, erpVouchers.entryId))
      .leftJoin(erpParties, eq(erpParties.id, erpVouchers.partyId))
      .leftJoin(account, eq(account.id, erpVouchers.accountId))
      .leftJoin(cash, eq(cash.id, erpVouchers.cashAccountId))
      .where(and(eq(erpVouchers.businessId, businessId), inArray(erpVouchers.id, ids)))
      .orderBy(desc(erpVouchers.id));
    return rows.map(({ v, ...r }) => ({
      id: v.id,
      kind: v.kind,
      date: v.date,
      party: v.partyId ? { id: v.partyId, name: r.partyName ?? '' } : null,
      account: v.accountId ? { id: v.accountId, name: r.accountName ?? '' } : null,
      cashAccount: v.cashAccountId ? { id: v.cashAccountId, name: r.cashName ?? '' } : null,
      currency: v.currency,
      amount: v.amount,
      rate: Number(v.rate),
      baseAmount: v.baseAmount,
      memo: v.memo,
      entryNumber: r.entryNumber,
      voidedAt: v.voidedAt?.toISOString() ?? null,
      createdAt: v.createdAt.toISOString(),
    }));
  }

  async voidVoucher(user: AuthUser, businessId: string, voucherId: string): Promise<Voucher> {
    await this.guard(user, businessId, 'vouchers.write', 'ledger_or_accounting');
    await this.db.transaction(async (tx) => {
      const [v] = await tx
        .select()
        .from(erpVouchers)
        .where(and(eq(erpVouchers.businessId, businessId), eq(erpVouchers.id, voucherId)))
        .for('update');
      if (!v) throw new NotFoundError('السند');
      if (v.voidedAt) throw new ConflictError('السند ملغى مسبقاً', 'ALREADY_VOID');
      await this.books.reverse(businessId, v.entryId, user.id, 'إلغاء سند', tx);
      await tx.update(erpVouchers).set({ voidedAt: sql`now()` }).where(eq(erpVouchers.id, voucherId));
      await this.audit.record(tx, { actorId: user.id, action: 'erp.voucher.void', entityType: 'erp_voucher', entityId: voucherId, businessId });
    });
    return (await this.voucherRows(businessId, [voucherId]))[0]!;
  }

  // ── Journal ────────────────────────────────────────────────────────────────
  async journal(user: AuthUser, businessId: string, q: JournalQuery): Promise<{ items: JournalEntry[]; nextCursor: string | null }> {
    await this.guard(user, businessId, 'accounting.view', 'accounting');
    const where: (SQL | undefined)[] = [
      eq(erpJournalEntries.businessId, businessId),
      q.from ? gte(erpJournalEntries.date, q.from) : undefined,
      q.to ? lte(erpJournalEntries.date, q.to) : undefined,
      q.cursor ? lt(erpJournalEntries.number, Number(q.cursor)) : undefined,
      q.accountId
        ? inArray(
            erpJournalEntries.id,
            this.db.select({ id: erpJournalLines.entryId }).from(erpJournalLines).where(and(eq(erpJournalLines.businessId, businessId), eq(erpJournalLines.accountId, q.accountId))),
          )
        : undefined,
    ];
    const entries = await this.db
      .select({ e: erpJournalEntries, name: users.name, phone: users.phone })
      .from(erpJournalEntries)
      .innerJoin(users, eq(users.id, erpJournalEntries.createdById))
      .where(and(...where))
      .orderBy(desc(erpJournalEntries.number))
      .limit(q.limit + 1);
    const page = entries.slice(0, q.limit);
    const lines = page.length
      ? await this.db
          .select({ l: erpJournalLines, code: erpAccounts.code, accountName: erpAccounts.name, partyName: erpParties.name })
          .from(erpJournalLines)
          .innerJoin(erpAccounts, eq(erpAccounts.id, erpJournalLines.accountId))
          .leftJoin(erpParties, eq(erpParties.id, erpJournalLines.partyId))
          .where(inArray(erpJournalLines.entryId, page.map((p) => p.e.id)))
          .orderBy(desc(erpJournalLines.debit))
      : [];
    return {
      items: page.map(({ e, name, phone }) => ({
        id: e.id,
        number: e.number,
        date: e.date,
        memo: e.memo,
        source: e.source,
        sourceId: e.sourceId,
        reversesId: e.reversesId,
        reversedById: e.reversedById,
        createdBy: { name, phone },
        createdAt: e.createdAt.toISOString(),
        lines: lines
          .filter((l) => l.l.entryId === e.id)
          .map(({ l, code, accountName, partyName }) => ({
            id: l.id,
            account: { id: l.accountId, code, name: accountName },
            party: l.partyId ? { id: l.partyId, name: partyName ?? '' } : null,
            debit: l.debit,
            credit: l.credit,
            currency: l.currency,
            amountCurrency: l.amountCurrency,
            rate: Number(l.rate),
            memo: l.memo,
          })),
      })),
      nextCursor: entries.length > q.limit ? String(page.at(-1)!.e.number) : null,
    };
  }

  async createJournal(user: AuthUser, businessId: string, input: CreateJournalInput): Promise<{ id: string; number: number }> {
    await this.guard(user, businessId, 'accounting.post', 'accounting');
    const entry = await this.db.transaction(async (tx) => {
      const partyIds = [...new Set(input.lines.flatMap((l) => (l.partyId ? [l.partyId] : [])))];
      for (const id of partyIds) await this.partyFor(tx, businessId, id);
      const posted = await this.books.post(
        { businessId, date: input.date, memo: input.memo, source: input.opening ? 'opening' : 'manual', createdById: user.id, lines: input.lines },
        tx,
      );
      await this.audit.record(tx, { actorId: user.id, action: 'erp.journal.create', entityType: 'erp_entry', entityId: posted.id, businessId, changes: { number: posted.number } });
      return posted;
    });
    return { id: entry.id, number: entry.number };
  }

  async reverseEntry(user: AuthUser, businessId: string, entryId: string): Promise<{ id: string; number: number }> {
    await this.guard(user, businessId, 'accounting.post', 'accounting');
    const [source] = await this.db.select({ source: erpJournalEntries.source }).from(erpJournalEntries).where(and(eq(erpJournalEntries.businessId, businessId), eq(erpJournalEntries.id, entryId)));
    if (source && source.source !== 'manual' && source.source !== 'opening') {
      throw new ConflictError('هذا القيد صادر عن مستند — ألغِ المستند نفسه بدل عكس القيد', 'DOCUMENT_ENTRY');
    }
    const reversal = await this.db.transaction(async (tx) => {
      const r = await this.books.reverse(businessId, entryId, user.id, 'تصحيح', tx);
      await this.audit.record(tx, { actorId: user.id, action: 'erp.journal.reverse', entityType: 'erp_entry', entityId: entryId, businessId });
      return r;
    });
    return { id: reversal.id, number: reversal.number };
  }

  async lock(user: AuthUser, businessId: string, through: string): Promise<{ lockedThrough: string }> {
    await this.guard(user, businessId, 'accounting.close', 'accounting');
    if (through > todayLocal()) throw new ValidationError('لا يمكن إقفال تاريخ في المستقبل');
    await this.db.transaction(async (tx) => {
      const [s] = await tx.select().from(erpSettings).where(eq(erpSettings.businessId, businessId)).for('update');
      if (s?.lockedThrough && through < s.lockedThrough) throw new ConflictError(`الدفاتر مُقفلة حتى ${s.lockedThrough} — لا يُفتح إقفال سابق`, 'LOCK_BACKWARDS');
      await tx.update(erpSettings).set({ lockedThrough: through }).where(eq(erpSettings.businessId, businessId));
      await this.audit.record(tx, { actorId: user.id, action: 'erp.period.lock', entityType: 'business', entityId: businessId, businessId, changes: { through } });
    });
    return { lockedThrough: through };
  }

  // ── Reports ────────────────────────────────────────────────────────────────
  private async totalsByAccount(businessId: string, from?: string | null, to?: string | null) {
    const accounts = await this.db.select().from(erpAccounts).where(eq(erpAccounts.businessId, businessId)).orderBy(asc(erpAccounts.code));
    const sums = await this.db
      .select({
        accountId: erpJournalLines.accountId,
        debit: sql<number>`coalesce(sum(${erpJournalLines.debit}), 0)`,
        credit: sql<number>`coalesce(sum(${erpJournalLines.credit}), 0)`,
      })
      .from(erpJournalLines)
      .where(and(eq(erpJournalLines.businessId, businessId), from ? gte(erpJournalLines.date, from) : undefined, to ? lte(erpJournalLines.date, to) : undefined))
      .groupBy(erpJournalLines.accountId);
    const byId = new Map(sums.map((s) => [s.accountId, { debit: Number(s.debit), credit: Number(s.credit) }]));
    return accounts.map((a) => {
      const s = byId.get(a.id) ?? { debit: 0, credit: 0 };
      return { account: toAccount(a), debit: s.debit, credit: s.credit, balance: isDebitNormal(a.type) ? s.debit - s.credit : s.credit - s.debit };
    });
  }

  async trialBalance(user: AuthUser, businessId: string, range: ReportRange): Promise<TrialBalanceRow[]> {
    await this.guard(user, businessId, 'accounting.view', 'accounting');
    return (await this.totalsByAccount(businessId, null, range.to ?? todayLocal())).filter((r) => r.debit || r.credit);
  }

  private async profitAndLossRows(businessId: string, from: string | null, to: string): Promise<ProfitAndLoss> {
    const rows = await this.totalsByAccount(businessId, from, to);
    const income = rows.filter((r) => r.account.type === 'income' && r.balance !== 0).map((r) => ({ account: r.account, amount: r.balance }));
    const expenses = rows.filter((r) => r.account.type === 'expense' && r.balance !== 0).map((r) => ({ account: r.account, amount: r.balance }));
    const totalIncome = income.reduce((s, r) => s + r.amount, 0);
    const totalExpenses = expenses.reduce((s, r) => s + r.amount, 0);
    return { from, to, income, expenses, totalIncome, totalExpenses, net: totalIncome - totalExpenses };
  }

  async profitAndLoss(user: AuthUser, businessId: string, range: ReportRange): Promise<ProfitAndLoss> {
    await this.guard(user, businessId, 'accounting.view', 'accounting');
    const to = range.to ?? todayLocal();
    return this.profitAndLossRows(businessId, range.from ?? `${to.slice(0, 7)}-01`, to);
  }

  async balanceSheet(user: AuthUser, businessId: string, range: ReportRange): Promise<BalanceSheet> {
    await this.guard(user, businessId, 'accounting.view', 'accounting');
    const at = range.to ?? todayLocal();
    const rows = (await this.totalsByAccount(businessId, null, at)).filter((r) => r.balance !== 0);
    const pick = (type: string) => rows.filter((r) => r.account.type === type).map((r) => ({ account: r.account, amount: r.balance }));
    const sum = (xs: { amount: number }[]) => xs.reduce((s, r) => s + r.amount, 0);
    const assets = pick('asset');
    const liabilities = pick('liability');
    const equity = pick('equity');
    const currentEarnings = sum(pick('income')) - sum(pick('expense'));
    return {
      at,
      assets,
      liabilities,
      equity,
      currentEarnings,
      totalAssets: sum(assets),
      totalLiabilitiesAndEquity: sum(liabilities) + sum(equity) + currentEarnings,
    };
  }

  /** Cash in hand by currency — used by the overview and, later, POS shift close. */
  async cashByCurrency(businessId: string): Promise<CurrencyAmount[]> {
    const rows = await this.db
      .select({ currency: erpJournalLines.currency, amount: signedCurrency })
      .from(erpJournalLines)
      .innerJoin(erpAccounts, eq(erpAccounts.id, erpJournalLines.accountId))
      .where(and(eq(erpJournalLines.businessId, businessId), isNotNull(erpAccounts.currency)))
      .groupBy(erpJournalLines.currency);
    return rows.map((r) => ({ currency: r.currency, amount: Number(r.amount) }));
  }
}
