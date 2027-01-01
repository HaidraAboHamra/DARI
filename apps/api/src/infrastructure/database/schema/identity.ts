import { type Place, SIGN_IN_PROVIDERS } from '@dari/contracts';
import { boolean, index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { platformRoleEnum } from './enums';
import { cities } from './geo';

export const users = pgTable('users', {
  id: pk(),
  phone: text().notNull().unique(),
  name: text(),
  role: platformRoleEnum().notNull().default('citizen'),
  /** Permissions granted to this person on top of the role preset (see PLATFORM_PERMISSION_GROUPS). */
  permissions: text().array().notNull().default([]),
  cityId: uuid().references(() => cities.id),
  phoneVerifiedAt: timestamp({ withTimezone: true }),
  /** Set when the owner deletes the account: personal data is erased, records kept anonymously. */
  deletedAt: timestamp({ withTimezone: true }),
  /** Blocked by staff: cannot sign in until reactivated. */
  suspendedAt: timestamp({ withTimezone: true }),
  suspendReason: text(),
  lastSeenAt: timestamp({ withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * One row per signed-in device. The refresh token is rotated on every use;
 * the previous hash is kept to detect replay of a stolen token.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    refreshTokenHash: text().notNull().unique(),
    previousTokenHash: text(),
    deviceName: text(),
    ip: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    lastUsedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId), index().on(t.previousTokenHash)],
);

/** Kept apart from `users` so a profile query can never carry a hash along. */
export const userPasswords = pgTable('user_passwords', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  hash: text().notNull(),
  updatedAt: updatedAt(),
});

export const signInProviderEnum = pgEnum('sign_in_provider', SIGN_IN_PROVIDERS);

/** A Telegram or Google account that signs in as this user. */
export const userIdentities = pgTable(
  'user_identities',
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: signInProviderEnum().notNull(),
    subject: text().notNull(),
    /** What the owner recognises it by: an e-mail or a display name. */
    label: text(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.provider, t.subject), uniqueIndex().on(t.userId, t.provider)],
);

/** «البيت», «العمل»: where this person usually wants things brought. */
export const userAddresses = pgTable(
  'user_addresses',
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text().notNull(),
    place: jsonb().$type<Place>().notNull(),
    isDefault: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId)],
);

/** A single-use link into the staff area (only its hash is kept). Whoever opens it chooses their number and password. */
export const staffInvites = pgTable('staff_invites', {
  id: pk(),
  name: text().notNull(),
  role: platformRoleEnum().notNull(),
  permissions: text().array().notNull().default([]),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  /** Empty when the server's own tool made it. */
  createdById: uuid().references(() => users.id, { onDelete: 'set null' }),
  usedAt: timestamp({ withTimezone: true }),
  usedById: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});
