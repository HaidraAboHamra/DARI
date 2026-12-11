import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_CHART, type ErpCurrency, type JournalSource, localDate, type SystemAccount } from '@dari/contracts';
import { and, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { erpAccounts, erpExchangeRates, erpJournalEntries, erpJournalLines, erpSettings } from '../../infrastructure/database/schema';

export const ERP_TIME_ZONE = 'Asia/Damascus';
export const todayLocal = (): string => localDate(new Date(), ERP_TIME_ZONE);

export interface PostLine {
  accountId: string;
  partyId?: string | null;
  debit: number;
  credit: number;
  currency?: ErpCurrency;
  /** Original amount in minor units; defaults to the base amount (SYP). */
  amountCurrency?: number;
  rate?: number;
  memo?: string | null;
}

export interface PostEntry {
  businessId: string;
  date: string;
  memo: string;
  source: JournalSource;
  sourceId?: string | null;
  reversesId?: string | null;
  createdById: string;
  lines: PostLine[];
}

type AccountRow = typeof erpAccounts.$inferSelect;

/**
 * The books of every business: opens them on first use (settings + default Arabic chart),
 * gives exchange rates, and posts balanced, numbered, immutable journal entries. Every
 * other ERP feature (vouchers, sales, purchases, stock, POS shifts) posts through here.
 */
@Injectable()
export class BooksService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Idempotent: creates the settings row and the default chart the first time. */
  async open(businessId: string, db: DbExecutor = this.db): Promise<void> {
    const created = await db.insert(erpSettings).values({ businessId }).onConflictDoNothing().returning({ businessId: erpSettings.businessId });
    if (!created.length) return;
    await db
      .insert(erpAccounts)
      .values(
        DEFAULT_CHART.map((a) => ({
          businessId,
          code: a.code,
          name: a.name,
          type: a.type,
          systemKey: a.systemKey ?? null,
          currency: a.currency ?? null,
          quickExpense: a.quickExpense ?? false,
        })),
      )
      .onConflictDoNothing();
  }

  async systemAccount(businessId: string, key: SystemAccount, db: DbExecutor = this.db): Promise<AccountRow> {
    const [row] = await db
      .select()
      .from(erpAccounts)
      .where(and(eq(erpAccounts.businessId, businessId), eq(erpAccounts.systemKey, key)));
    if (!row) throw new NotFoundError('الحساب');
    return row;
  }

  /** The business's account, or 404 (never another business's account). */
  async account(businessId: string, accountId: string, db: DbExecutor = this.db): Promise<AccountRow> {
    const [row] = await db
      .select()
      .from(erpAccounts)
      .where(and(eq(erpAccounts.businessId, businessId), eq(erpAccounts.id, accountId)));
    if (!row) throw new NotFoundError('الحساب');
    return row;
  }

  /** The till for a currency: «الصندوق — ليرة» / «الصندوق — دولار». */
  cashAccount(businessId: string, currency: ErpCurrency, db: DbExecutor = this.db): Promise<AccountRow> {
    return this.systemAccount(businessId, currency === 'USD' ? 'cash_usd' : 'cash_syp', db);
  }

  /** SYP per unit on a date: the latest rate set on or before it. */
  async rate(businessId: string, currency: ErpCurrency, date: string, db: DbExecutor = this.db): Promise<number> {
    if (currency === 'SYP') return 1;
    const [row] = await db
      .select({ rate: erpExchangeRates.rate })
      .from(erpExchangeRates)
      .where(and(eq(erpExchangeRates.businessId, businessId), eq(erpExchangeRates.currency, currency), lte(erpExchangeRates.date, date)))
      .orderBy(desc(erpExchangeRates.date))
      .limit(1);
    if (!row) throw new ConflictError('ضع سعر صرف الدولار لهذا اليوم أولاً', 'RATE_MISSING');
    return Number(row.rate);
  }

  async post(entry: PostEntry, db: DbExecutor = this.db): Promise<typeof erpJournalEntries.$inferSelect> {
    const lines = entry.lines.filter((l) => l.debit > 0 || l.credit > 0);
    if (lines.length < 2) throw new ValidationError('القيد يحتاج سطرين على الأقل');
    for (const l of lines) {
      if (!Number.isInteger(l.debit) || !Number.isInteger(l.credit) || l.debit < 0 || l.credit < 0 || (l.debit > 0 && l.credit > 0)) {
        throw new ValidationError('سطر قيد غير صالح');
      }
    }
    const debit = lines.reduce((s, l) => s + l.debit, 0);
    const credit = lines.reduce((s, l) => s + l.credit, 0);
    if (debit !== credit) throw new ValidationError(`القيد غير متوازن: مدين ${debit} ≠ دائن ${credit}`);

    const accountIds = [...new Set(lines.map((l) => l.accountId))];
    const owned = await db
      .select({ id: erpAccounts.id, isActive: erpAccounts.isActive })
      .from(erpAccounts)
      .where(and(eq(erpAccounts.businessId, entry.businessId), inArray(erpAccounts.id, accountIds)));
    if (owned.length !== accountIds.length) throw new NotFoundError('الحساب');

    // The settings row serialises numbering and guards the period lock.
    const [settings] = await db.select().from(erpSettings).where(eq(erpSettings.businessId, entry.businessId)).for('update');
    if (!settings) throw new ConflictError('الدفاتر غير مفتوحة', 'BOOKS_CLOSED');
    if (settings.lockedThrough && entry.date <= settings.lockedThrough) {
      throw new ConflictError(`الفترة حتى ${settings.lockedThrough} مُقفلة — اختر تاريخاً بعدها`, 'PERIOD_LOCKED');
    }
    await db.update(erpSettings).set({ nextEntryNumber: sql`${erpSettings.nextEntryNumber} + 1` }).where(eq(erpSettings.businessId, entry.businessId));

    const [row] = await db
      .insert(erpJournalEntries)
      .values({
        businessId: entry.businessId,
        number: settings.nextEntryNumber,
        date: entry.date,
        memo: entry.memo,
        source: entry.source,
        sourceId: entry.sourceId ?? null,
        reversesId: entry.reversesId ?? null,
        createdById: entry.createdById,
      })
      .returning();
    await db.insert(erpJournalLines).values(
      lines.map((l) => ({
        entryId: row!.id,
        businessId: entry.businessId,
        date: entry.date,
        accountId: l.accountId,
        partyId: l.partyId ?? null,
        debit: l.debit,
        credit: l.credit,
        currency: l.currency ?? 'SYP',
        amountCurrency: l.amountCurrency ?? l.debit + l.credit,
        rate: l.rate ?? 1,
        memo: l.memo ?? null,
      })),
    );
    return row!;
  }

  /** Cancels an entry with its mirror image, dated `date` (default: today, or the original date if later). */
  async reverse(businessId: string, entryId: string, userId: string, memo: string, db: DbExecutor = this.db, date?: string) {
    const [original] = await db
      .select()
      .from(erpJournalEntries)
      .where(and(eq(erpJournalEntries.businessId, businessId), eq(erpJournalEntries.id, entryId)))
      .for('update');
    if (!original) throw new NotFoundError('القيد');
    if (original.reversedById) throw new ConflictError('هذا القيد معكوس مسبقاً', 'ALREADY_REVERSED');
    if (original.source === 'reversal') throw new ConflictError('لا يُعكس قيد عكسي — أنشئ قيداً جديداً', 'IS_REVERSAL');
    const lines = await db.select().from(erpJournalLines).where(eq(erpJournalLines.entryId, entryId));
    const today = todayLocal();
    const reversal = await this.post(
      {
        businessId,
        date: date ?? (original.date > today ? original.date : today),
        memo: `${memo} — عكس القيد رقم ${original.number}`,
        source: 'reversal',
        reversesId: original.id,
        createdById: userId,
        lines: lines.map((l) => ({
          accountId: l.accountId,
          partyId: l.partyId,
          debit: l.credit,
          credit: l.debit,
          currency: l.currency,
          amountCurrency: l.amountCurrency,
          rate: l.rate,
          memo: l.memo,
        })),
      },
      db,
    );
    await db.update(erpJournalEntries).set({ reversedById: reversal.id }).where(eq(erpJournalEntries.id, original.id));
    return reversal;
  }
}
