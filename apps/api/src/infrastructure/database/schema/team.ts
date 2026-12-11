import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { ledgerKindEnum, ledgerSourceEnum, paymentMethodEnum, taskStatusEnum } from './enums';
import { users } from './identity';

/**
 * Team profit sharing (platform-wide). Months are stored as their first day (`date`).
 * Money is whole SYP. A month's numbers are frozen into `team_periods` + `team_allocations`
 * when it is closed; until then they are computed live.
 */
export const teamDepartments = pgTable(
  'team_departments',
  {
    id: pk(),
    name: text().notNull(),
    shareBps: integer().notNull().default(0),
    sortOrder: integer().notNull().default(0),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.name), check('team_departments_share_range', sql`${t.shareBps} between 0 and 10000`)],
);

export const teamMembers = pgTable(
  'team_members',
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    departmentId: uuid()
      .notNull()
      .references(() => teamDepartments.id),
    isHead: boolean().notNull().default(false),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.userId, t.departmentId), index().on(t.departmentId)],
);

export const teamTasks = pgTable(
  'team_tasks',
  {
    id: pk(),
    departmentId: uuid()
      .notNull()
      .references(() => teamDepartments.id),
    assigneeId: uuid()
      .notNull()
      .references(() => users.id),
    title: text().notNull(),
    details: text(),
    points: integer().notNull(),
    status: taskStatusEnum().notNull().default('proposed'),
    /** First day of the month the work counts in (derived from `doneOn`). */
    period: date().notNull(),
    doneOn: date().notNull(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    reviewedById: uuid().references(() => users.id),
    reviewNote: text(),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.period, t.departmentId, t.status),
    index().on(t.assigneeId, t.period),
    check('team_tasks_points_range', sql`${t.points} between 1 and 100`),
  ],
);

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: pk(),
    kind: ledgerKindEnum().notNull(),
    category: text().notNull(),
    amount: integer().notNull(),
    occurredOn: date().notNull(),
    period: date().notNull(),
    method: paymentMethodEnum().notNull(),
    counterparty: text(),
    note: text(),
    source: ledgerSourceEnum().notNull().default('manual'),
    /** The platform record behind an automatic entry (e.g. the plan payment). */
    sourceId: uuid(),
    recordedById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.period, t.kind), uniqueIndex().on(t.sourceId), check('ledger_entries_amount_positive', sql`${t.amount} > 0`)],
);

export interface PeriodSnapshot {
  departments: { departmentId: string; name: string; shareBps: number; share: number; carryIn: number; pool: number; points: number; allocated: number; carryOut: number }[];
  incomeByCategory: { category: string; amount: number }[];
  expensesByCategory: { category: string; amount: number }[];
}

/** A closed month. Its existence locks the month's tasks and ledger entries. */
export const teamPeriods = pgTable('team_periods', {
  period: date().primaryKey(),
  income: integer().notNull(),
  expenses: integer().notNull(),
  profit: integer().notNull(),
  lossCarryIn: integer().notNull(),
  distributable: integer().notNull(),
  lossCarryOut: integer().notNull(),
  snapshot: jsonb().$type<PeriodSnapshot>().notNull(),
  closedById: uuid()
    .notNull()
    .references(() => users.id),
  closedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const teamAllocations = pgTable(
  'team_allocations',
  {
    id: pk(),
    period: date()
      .notNull()
      .references(() => teamPeriods.period),
    departmentId: uuid()
      .notNull()
      .references(() => teamDepartments.id),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    points: integer().notNull(),
    amount: integer().notNull(),
  },
  (t) => [uniqueIndex().on(t.period, t.departmentId, t.userId), index().on(t.userId)],
);

export const teamPayouts = pgTable(
  'team_payouts',
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    amount: integer().notNull(),
    method: paymentMethodEnum().notNull(),
    paidOn: date().notNull(),
    reference: text(),
    note: text(),
    recordedById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.paidOn), check('team_payouts_amount_positive', sql`${t.amount} > 0`)],
);
