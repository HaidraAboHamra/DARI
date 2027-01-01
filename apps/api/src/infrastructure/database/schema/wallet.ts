import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { CASH_IN_KINDS, TOPUP_CHANNELS, TOPUP_STATUSES, WALLET_OWNER_TYPES, WALLET_TX_KINDS } from '@dari/contracts';
import { createdAt, pk, updatedAt } from './_shared';
import { users } from './identity';

export const walletOwnerTypeEnum = pgEnum('wallet_owner_type', WALLET_OWNER_TYPES);
export const walletTxKindEnum = pgEnum('wallet_tx_kind', WALLET_TX_KINDS);
export const topupChannelEnum = pgEnum('topup_channel', TOPUP_CHANNELS);
export const topupStatusEnum = pgEnum('topup_status', TOPUP_STATUSES);
export const cashInKindEnum = pgEnum('cash_in_kind', CASH_IN_KINDS);

/** Money beyond int4 range adds up quickly in Dari's own accounts. */
const money = () => bigint({ mode: 'number' });

/**
 * One wallet per user / business, plus Dari's system accounts (`system_code`).
 * `balance` is only ever changed by WalletService.post together with an entry row.
 */
export const walletAccounts = pgTable(
  'wallet_accounts',
  {
    id: pk(),
    ownerType: walletOwnerTypeEnum().notNull(),
    ownerId: uuid(),
    systemCode: text(),
    balance: money().notNull().default(0),
    /** How far below zero the account may go (a driver's cash commissions, an agent's float). */
    creditLimit: money().notNull().default(0),
    /**
     * How far beyond the limit it already is: cash collected or a commission owed in real life is
     * always recorded, even past the limit. It shrinks by itself as the owner pays.
     */
    overdraft: money().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.ownerType, t.ownerId).where(sql`${t.ownerId} is not null`),
    uniqueIndex().on(t.systemCode).where(sql`${t.systemCode} is not null`),
    check('wallet_accounts_owner', sql`(${t.ownerType} = 'system') = (${t.systemCode} is not null) and (${t.ownerType} = 'system') = (${t.ownerId} is null)`),
    // Safety net under the service's own check: no wallet below its limit unless the ledger said so.
    check('wallet_accounts_floor', sql`${t.ownerType} = 'system' or ${t.balance} >= -(${t.creditLimit} + ${t.overdraft})`),
  ],
);

/** One money movement. `key` makes retries harmless: the same key never posts twice. */
export const walletTxs = pgTable(
  'wallet_txs',
  {
    id: pk(),
    kind: walletTxKindEnum().notNull(),
    key: text().notNull(),
    /** What it is about, e.g. `topup:<id>`, `ride:<id>`, `order:<id>`. */
    ref: text(),
    memo: text(),
    createdById: uuid().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.key), index().on(t.ref)],
);

/** The lines of a transaction; per transaction they sum to zero. */
export const walletEntries = pgTable(
  'wallet_entries',
  {
    id: pk(),
    txId: uuid()
      .notNull()
      .references(() => walletTxs.id),
    accountId: uuid()
      .notNull()
      .references(() => walletAccounts.id),
    amount: money().notNull(),
    balanceAfter: money().notNull(),
    /** Shown in the owner's history («إلى أحمد م.»). */
    memo: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.accountId, t.id), index().on(t.txId), check('wallet_entries_nonzero', sql`${t.amount} <> 0`)],
);

/** A customer's claim that they transferred money from a mobile wallet; finance checks it against the SMS. */
export const topupRequests = pgTable(
  'topup_requests',
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    channel: topupChannelEnum().notNull(),
    amount: integer().notNull(),
    reference: text().notNull(),
    status: topupStatusEnum().notNull().default('pending'),
    note: text(),
    reviewedById: uuid().references(() => users.id),
    reviewedAt: timestamp({ withTimezone: true }),
    txId: uuid().references(() => walletTxs.id),
    createdAt: createdAt(),
  },
  (t) => [
    // An operation number can be claimed once per channel.
    uniqueIndex('topup_requests_channel_reference').on(t.channel, sql`lower(${t.reference})`),
    index().on(t.status, t.id),
    index().on(t.userId, t.id),
    check('topup_requests_amount_positive', sql`${t.amount} > 0`),
  ],
);

/** Shops (agents) and drivers allowed to credit customers who pay them cash. */
export const cashInPoints = pgTable('cash_in_points', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id),
  kind: cashInKindEnum().notNull(),
  label: text().notNull(),
  active: boolean().notNull().default(true),
  createdById: uuid().references(() => users.id),
  createdAt: createdAt(),
});

/** Platform-wide settings by key (wallet channels, ride pricing, commissions…). */
export const platformSettings = pgTable('platform_settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedById: uuid().references(() => users.id),
  updatedAt: updatedAt(),
});
