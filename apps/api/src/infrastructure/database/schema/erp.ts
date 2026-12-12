import { ACCOUNT_TYPES, ERP_CURRENCIES, JOURNAL_SOURCES, PARTY_KINDS, SYSTEM_ACCOUNTS, VOUCHER_KINDS } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, index, integer, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { businesses } from './directory';
import { users } from './identity';

/**
 * Merchant ERP core (docs/MERCHANT_ERP.md). Money columns hold integers: base amounts in
 * SYP, original amounts in the currency's minor units (USD cents). bigint because a
 * year of a busy shop's sales in lira passes 2^31.
 */
export const erpCurrencyEnum = pgEnum('erp_currency', ERP_CURRENCIES);
export const accountTypeEnum = pgEnum('account_type', ACCOUNT_TYPES);
export const systemAccountEnum = pgEnum('system_account', SYSTEM_ACCOUNTS);
export const partyKindEnum = pgEnum('party_kind', PARTY_KINDS);
export const voucherKindEnum = pgEnum('voucher_kind', VOUCHER_KINDS);
export const journalSourceEnum = pgEnum('journal_source', JOURNAL_SOURCES);

const money = () => bigint({ mode: 'number' });

/** One row per business that has opened its books. Holds the entry counter and the period lock. */
export const erpSettings = pgTable('erp_settings', {
  businessId: uuid()
    .primaryKey()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  baseCurrency: erpCurrencyEnum().notNull().default('SYP'),
  nextEntryNumber: integer().notNull().default(1),
  /** Nothing may be posted on or before this date. */
  lockedThrough: date(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const erpAccounts = pgTable(
  'erp_accounts',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    code: text().notNull(),
    name: text().notNull(),
    type: accountTypeEnum().notNull(),
    systemKey: systemAccountEnum(),
    currency: erpCurrencyEnum(),
    quickExpense: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.businessId, t.code),
    uniqueIndex('erp_accounts_system_key').on(t.businessId, t.systemKey).where(sql`${t.systemKey} is not null`),
  ],
);

/** SYP per one unit of a foreign currency, set by the merchant each day. */
export const erpExchangeRates = pgTable(
  'erp_exchange_rates',
  {
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    currency: erpCurrencyEnum().notNull(),
    date: date().notNull(),
    rate: numeric({ precision: 18, scale: 4, mode: 'number' }).notNull(),
    setById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.businessId, t.currency, t.date] })],
);

/** Customers and suppliers of one business (its own address book, not Dari accounts). */
export const erpParties = pgTable(
  'erp_parties',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    kind: partyKindEnum().notNull(),
    name: text().notNull(),
    phone: text(),
    address: text(),
    /** Optional link to a Dari user (same phone), for statements in the app. */
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    creditLimit: money(),
    note: text(),
    tags: text().array().notNull().default(sql`'{}'::text[]`),
    isActive: boolean().notNull().default(true),
    /** Last debt reminder sent to this customer (one per day). */
    lastRemindedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.businessId, t.name), index().on(t.businessId, t.phone)],
);

/** Double-entry journal. Entries are never edited: a mistake is fixed by a reversal entry. */
export const erpJournalEntries = pgTable(
  'erp_journal_entries',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    date: date().notNull(),
    memo: text().notNull(),
    source: journalSourceEnum().notNull(),
    /** The document that produced it (voucher, sale, purchase…). */
    sourceId: uuid(),
    reversesId: uuid(),
    reversedById: uuid(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.businessId, t.number),
    index().on(t.businessId, t.date),
    uniqueIndex('erp_entries_one_per_source').on(t.businessId, t.source, t.sourceId).where(sql`${t.sourceId} is not null`),
  ],
);

export const erpJournalLines = pgTable(
  'erp_journal_lines',
  {
    id: pk(),
    entryId: uuid()
      .notNull()
      .references(() => erpJournalEntries.id, { onDelete: 'cascade' }),
    /** Denormalised from the entry so reports filter by business + account + date with one index. */
    businessId: uuid().notNull(),
    date: date().notNull(),
    accountId: uuid()
      .notNull()
      .references(() => erpAccounts.id),
    partyId: uuid().references(() => erpParties.id),
    debit: money().notNull().default(0),
    credit: money().notNull().default(0),
    currency: erpCurrencyEnum().notNull().default('SYP'),
    /** Original amount, minor units, always positive (the side is debit/credit). */
    amountCurrency: money().notNull(),
    rate: numeric({ precision: 18, scale: 4, mode: 'number' }).notNull().default(1),
    memo: text(),
  },
  (t) => [
    index().on(t.businessId, t.accountId, t.date),
    index().on(t.businessId, t.partyId, t.date).where(sql`${t.partyId} is not null`),
    index().on(t.entryId),
    check('erp_line_one_side', sql`${t.debit} >= 0 and ${t.credit} >= 0 and (${t.debit} = 0) <> (${t.credit} = 0)`),
  ],
);

/** Everyday money documents: receipts, payments, expenses, debts. Each posts one entry. */
export const erpVouchers = pgTable(
  'erp_vouchers',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    kind: voucherKindEnum().notNull(),
    date: date().notNull(),
    partyId: uuid().references(() => erpParties.id),
    accountId: uuid().references(() => erpAccounts.id),
    cashAccountId: uuid().references(() => erpAccounts.id),
    currency: erpCurrencyEnum().notNull(),
    amount: money().notNull(),
    rate: numeric({ precision: 18, scale: 4, mode: 'number' }).notNull(),
    baseAmount: money().notNull(),
    memo: text(),
    entryId: uuid()
      .notNull()
      .references(() => erpJournalEntries.id),
    voidedAt: timestamp({ withTimezone: true }),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.businessId, t.date), index().on(t.businessId, t.partyId)],
);
