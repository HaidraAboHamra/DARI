import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { POINT_KINDS, PROMO_PLACEMENTS, PROMO_TONES, WITHDRAWAL_CHANNELS, WITHDRAWAL_STATUSES } from '@dari/contracts';
import { createdAt, pk, updatedAt } from './_shared';
import { businesses } from './directory';
import { cities } from './geo';
import { users } from './identity';
import { walletOwnerTypeEnum, walletTxs } from './wallet';

export const withdrawalChannelEnum = pgEnum('withdrawal_channel', WITHDRAWAL_CHANNELS);
export const withdrawalStatusEnum = pgEnum('withdrawal_status', WITHDRAWAL_STATUSES);
export const promoPlacementEnum = pgEnum('promo_placement', PROMO_PLACEMENTS);
export const promoToneEnum = pgEnum('promo_tone', PROMO_TONES);
export const pointKindEnum = pgEnum('point_kind', POINT_KINDS);

/**
 * A driver's or merchant's request to take earnings out of Dari. The amount is held in escrow
 * as soon as it is requested, then paid out (or returned) by finance.
 */
export const withdrawals = pgTable(
  'withdrawals',
  {
    id: pk(),
    ownerType: walletOwnerTypeEnum().notNull(),
    ownerId: uuid().notNull(),
    requestedById: uuid()
      .notNull()
      .references(() => users.id),
    amount: integer().notNull(),
    channel: withdrawalChannelEnum().notNull(),
    account: text().notNull().default(''),
    status: withdrawalStatusEnum().notNull().default('pending'),
    note: text(),
    /** The mobile-money operation number finance sent the money with. */
    reference: text(),
    reviewedById: uuid().references(() => users.id),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.status, t.id), index().on(t.ownerType, t.ownerId, t.id), check('withdrawals_amount_positive', sql`${t.amount} > 0`)],
);

/** Each user's personal invite code, created on first use. */
export const referralCodes = pgTable('referral_codes', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  code: text().notNull().unique(),
  createdAt: createdAt(),
});

/** Who invited whom. Rewards are paid once, when the invitee completes a first order or ride. */
export const referrals = pgTable(
  'referrals',
  {
    inviteeId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    inviterId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    code: text().notNull(),
    rewardedAt: timestamp({ withTimezone: true }),
    txId: uuid().references(() => walletTxs.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.inviterId)],
);

/** A customer's points and «داري بلس». */
export const loyaltyAccounts = pgTable(
  'loyalty_accounts',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    points: integer().notNull().default(0),
    /** Subscribed from, and until. */
    plusSince: timestamp({ withTimezone: true }),
    plusUntil: timestamp({ withTimezone: true }),
    plusAutoRenew: boolean().notNull().default(false),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.plusUntil), check('loyalty_points_not_negative', sql`${t.points} >= 0`)],
);

export const pointEntries = pgTable(
  'point_entries',
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** + earned, − changed to balance. */
    points: integer().notNull(),
    kind: pointKindEnum().notNull(),
    /** What it is for: one purchase earns once. */
    key: text().notNull().unique(),
    memo: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.id.desc())],
);

/** In-app promo banners (paid ads for merchants, or Dari's own campaigns). */
export const promoBanners = pgTable(
  'promo_banners',
  {
    id: pk(),
    cityId: uuid().references(() => cities.id),
    placement: promoPlacementEnum().notNull(),
    title: text().notNull(),
    subtitle: text(),
    imageUrl: text(),
    href: text(),
    tone: promoToneEnum().notNull().default('navy'),
    businessId: uuid().references(() => businesses.id, { onDelete: 'set null' }),
    startsAt: timestamp({ withTimezone: true }),
    endsAt: timestamp({ withTimezone: true }),
    active: boolean().notNull().default(true),
    sort: integer().notNull().default(0),
    impressions: integer().notNull().default(0),
    clicks: integer().notNull().default(0),
    createdById: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.placement, t.active, t.sort)],
);

