import { money } from '@dari/contracts/i18n';
import { Inject, Injectable } from '@nestjs/common';
import {
  addMonths,
  type CreateLedgerEntryInput,
  type CreatePayoutInput,
  distributeProfit,
  type FinanceOverview,
  FULL_SHARE_BPS,
  type LedgerCategory,
  type LedgerEntry,
  type LedgerKind,
  type MemberBalance,
  monthOf,
  monthStart,
  type Payout,
  type PeriodSummary,
  type TeamPerson,
} from '@dari/contracts';
import { and, asc, desc, eq, inArray, max, min, sql, sum } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import {
  ledgerEntries,
  teamAllocations,
  teamDepartments,
  teamMembers,
  teamPayouts,
  teamPeriods,
  teamTasks,
  users,
} from '../../infrastructure/database/schema';
import { AuditService } from '../platform/audit.service';
import { TeamAccessService } from './team-access';

const recorder = alias(users, 'recorder');
const usersCols = { id: users.id, name: users.name, phone: users.phone };
const recorderCols = { id: recorder.id, name: recorder.name, phone: recorder.phone };
const person = (u: { id: string; name: string | null; phone: string }): TeamPerson => ({ id: u.id, name: u.name, phone: u.phone });
const n = (v: unknown) => Number(v ?? 0);
/** `date` columns come back as "YYYY-MM-DD"; months are "YYYY-MM". */
const toMonth = (d: string) => d.slice(0, 7);

/**
 * The team ledger: income (automatic from the platform + manual), expenses, monthly profit
 * sharing and payouts to members. Open months are previews; closing freezes them.
 */
@Injectable()
export class FinanceService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: TeamAccessService,
    private readonly audit: AuditService,
  ) {}

  currentMonth(): string {
    return monthOf(new Date());
  }

  // ── Ledger ────────────────────────────────────────────────────────────────

  async entries(month: string, kind?: LedgerKind): Promise<LedgerEntry[]> {
    const rows = await this.db
      .select({ e: ledgerEntries, by: recorderCols })
      .from(ledgerEntries)
      .innerJoin(recorder, eq(recorder.id, ledgerEntries.recordedById))
      .where(and(eq(ledgerEntries.period, monthStart(month)), kind ? eq(ledgerEntries.kind, kind) : undefined))
      .orderBy(desc(ledgerEntries.occurredOn), desc(ledgerEntries.id));
    return rows.map(({ e, by }) => ({
      id: e.id,
      kind: e.kind,
      category: e.category as LedgerCategory,
      amount: e.amount,
      occurredOn: e.occurredOn,
      method: e.method,
      counterparty: e.counterparty,
      note: e.note,
      source: e.source,
      recordedBy: person(by),
      createdAt: e.createdAt.toISOString(),
    }));
  }

  async addEntry(admin: AuthUser, input: CreateLedgerEntryInput): Promise<{ id: string }> {
    const month = monthOf(input.occurredOn);
    if (month > this.currentMonth()) throw new ValidationError('لا يمكن تسجيل حركة في شهر قادم');
    return this.db.transaction(async (tx) => {
      await this.access.lockOpenMonth(tx, month);
      const [row] = await tx
        .insert(ledgerEntries)
        .values({ ...input, counterparty: input.counterparty ?? null, note: input.note ?? null, period: monthStart(month), source: 'manual', recordedById: admin.id })
        .returning({ id: ledgerEntries.id });
      await this.audit.record(tx, { actorId: admin.id, action: `ledger.${input.kind}`, entityType: 'ledger_entry', entityId: row!.id, changes: { ...input } });
      return { id: row!.id };
    });
  }

  async deleteEntry(admin: AuthUser, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [entry] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.id, id));
      if (!entry) throw new NotFoundError('الحركة المالية');
      if (entry.source !== 'manual') throw new ConflictError('هذه الحركة سجّلتها المنصة تلقائياً ولا تُحذف من هنا', 'AUTOMATIC_ENTRY');
      await this.access.lockOpenMonth(tx, toMonth(entry.period));
      await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, id));
      await this.audit.record(tx, { actorId: admin.id, action: 'ledger.delete', entityType: 'ledger_entry', entityId: id, changes: { kind: entry.kind, amount: entry.amount, category: entry.category } });
    });
  }

  /**
   * Income the platform earned by itself (a plan payment). Called inside the payment's
   * transaction so the two never disagree. Lands in the current open month.
   */
  async recordPlatformIncome(
    tx: DbExecutor,
    input: { sourceId: string; amount: number; method: 'cash' | 'transfer' | 'mobile_wallet'; counterparty: string; note: string; recordedById: string; category?: 'subscriptions' | 'ads' },
  ) {
    if (input.amount <= 0) return;
    const occurredOn = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(new Date());
    let month = monthOf(occurredOn);
    // If an admin closed the current month early, the money counts in the next open one.
    for (;;) {
      const [closed] = await tx.select({ p: teamPeriods.period }).from(teamPeriods).where(eq(teamPeriods.period, monthStart(month)));
      if (!closed) break;
      month = addMonths(month, 1);
    }
    await tx
      .insert(ledgerEntries)
      .values({ kind: 'income', category: input.category ?? 'subscriptions', amount: input.amount, occurredOn, period: monthStart(month), method: input.method, counterparty: input.counterparty, note: input.note, source: 'subscription', sourceId: input.sourceId, recordedById: input.recordedById })
      .onConflictDoNothing();
  }

  // ── Months ────────────────────────────────────────────────────────────────

  private async lastClosed(tx: DbExecutor = this.db): Promise<typeof teamPeriods.$inferSelect | null> {
    const [row] = await tx.select().from(teamPeriods).orderBy(desc(teamPeriods.period)).limit(1);
    return row ?? null;
  }

  private async firstActivityMonth(tx: DbExecutor): Promise<string | null> {
    const [e] = await tx.select({ m: min(ledgerEntries.period) }).from(ledgerEntries);
    const [t] = await tx.select({ m: min(teamTasks.period) }).from(teamTasks);
    const months = [e?.m, t?.m].filter((m): m is string => !!m).map(toMonth);
    return months.length ? months.sort()[0]! : null;
  }

  async period(month: string, tx: DbExecutor = this.db): Promise<PeriodSummary> {
    const [closed] = await tx
      .select({ p: teamPeriods, by: usersCols })
      .from(teamPeriods)
      .innerJoin(users, eq(users.id, teamPeriods.closedById))
      .where(eq(teamPeriods.period, monthStart(month)));
    return closed ? this.closedSummary(month, closed.p, person(closed.by), tx) : this.liveSummary(month, tx);
  }

  private async payoutsIn(month: string, tx: DbExecutor): Promise<number> {
    const [row] = await tx
      .select({ total: sum(teamPayouts.amount) })
      .from(teamPayouts)
      .where(and(sql`${teamPayouts.paidOn} >= ${monthStart(month)}::date`, sql`${teamPayouts.paidOn} < ${monthStart(addMonths(month, 1))}::date`));
    return n(row?.total);
  }

  private async closedSummary(month: string, p: typeof teamPeriods.$inferSelect, closedBy: TeamPerson, tx: DbExecutor): Promise<PeriodSummary> {
    const rows = await tx
      .select({ a: teamAllocations, u: usersCols })
      .from(teamAllocations)
      .innerJoin(users, eq(users.id, teamAllocations.userId))
      .where(eq(teamAllocations.period, monthStart(month)))
      .orderBy(desc(teamAllocations.amount));
    return {
      month,
      status: 'closed',
      closable: false,
      closeBlockedReason: null,
      income: p.income,
      expenses: p.expenses,
      profit: p.profit,
      lossCarryIn: p.lossCarryIn,
      distributable: p.distributable,
      lossCarryOut: p.lossCarryOut,
      incomeByCategory: p.snapshot.incomeByCategory as PeriodSummary['incomeByCategory'],
      expensesByCategory: p.snapshot.expensesByCategory as PeriodSummary['expensesByCategory'],
      payouts: await this.payoutsIn(month, tx),
      departments: p.snapshot.departments.map((d) => ({
        ...d,
        members: rows.filter((r) => r.a.departmentId === d.departmentId).map((r) => ({ user: person(r.u), points: r.a.points, amount: r.a.amount })),
      })),
      pendingTasks: 0,
      closedAt: p.closedAt.toISOString(),
      closedBy,
    };
  }

  private async liveSummary(month: string, tx: DbExecutor): Promise<PeriodSummary> {
    const period = monthStart(month);
    const byCategory = await tx
      .select({ kind: ledgerEntries.kind, category: ledgerEntries.category, amount: sum(ledgerEntries.amount) })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.period, period))
      .groupBy(ledgerEntries.kind, ledgerEntries.category);
    const cats = (kind: LedgerKind) =>
      byCategory
        .filter((r) => r.kind === kind)
        .map((r) => ({ category: r.category as LedgerCategory, amount: n(r.amount) }))
        .sort((a, b) => b.amount - a.amount);
    const incomeByCategory = cats('income');
    const expensesByCategory = cats('expense');
    const income = incomeByCategory.reduce((a, c) => a + c.amount, 0);
    const expenses = expensesByCategory.reduce((a, c) => a + c.amount, 0);

    // Carry from the month before, when it is closed (a preview further ahead ignores open gaps).
    const [prev] = await tx.select().from(teamPeriods).where(eq(teamPeriods.period, monthStart(addMonths(month, -1))));
    const carryIn = new Map(prev?.snapshot.departments.map((d) => [d.departmentId, d.carryOut]) ?? []);

    const departments = (await tx.select().from(teamDepartments).orderBy(asc(teamDepartments.sortOrder), asc(teamDepartments.createdAt))).filter(
      (d) => d.active || (carryIn.get(d.id) ?? 0) > 0,
    );
    const points = await tx
      .select({ departmentId: teamTasks.departmentId, userId: teamTasks.assigneeId, points: sum(teamTasks.points) })
      .from(teamTasks)
      .where(and(eq(teamTasks.period, period), eq(teamTasks.status, 'approved')))
      .groupBy(teamTasks.departmentId, teamTasks.assigneeId);
    const [pending] = await tx
      .select({ c: sql<number>`count(*)::int` })
      .from(teamTasks)
      .where(and(eq(teamTasks.period, period), eq(teamTasks.status, 'proposed')));

    const result = distributeProfit({
      income,
      expenses,
      lossCarryIn: prev?.lossCarryOut ?? 0,
      departments: departments.map((d) => ({ id: d.id, shareBps: d.active ? d.shareBps : 0, carryIn: carryIn.get(d.id) ?? 0 })),
      points: points.map((p) => ({ departmentId: p.departmentId, userId: p.userId, points: n(p.points) })),
    });

    const userIds = [...new Set(result.allocations.map((a) => a.userId))];
    const people = userIds.length ? await tx.select(usersCols).from(users).where(inArray(users.id, userIds)) : [];
    const who = new Map(people.map((p) => [p.id, person(p)]));

    const blocked = await this.closeBlockedReason(month, pending?.c ?? 0, departments, tx);
    return {
      month,
      status: 'open',
      closable: blocked === null,
      closeBlockedReason: blocked,
      income,
      expenses,
      profit: result.profit,
      lossCarryIn: result.lossCarryIn,
      distributable: result.distributable,
      lossCarryOut: result.lossCarryOut,
      incomeByCategory,
      expensesByCategory,
      payouts: await this.payoutsIn(month, tx),
      departments: result.departments.map((d) => ({
        ...d,
        name: departments.find((x) => x.id === d.departmentId)!.name,
        members: result.allocations
          .filter((a) => a.departmentId === d.departmentId)
          .sort((a, b) => b.amount - a.amount)
          .map((a) => ({ user: who.get(a.userId)!, points: a.points, amount: a.amount })),
      })),
      pendingTasks: pending?.c ?? 0,
      closedAt: null,
      closedBy: null,
    };
  }

  private async closeBlockedReason(month: string, pending: number, departments: { active: boolean; shareBps: number }[], tx: DbExecutor): Promise<string | null> {
    if (month >= this.currentMonth()) return 'يُغلق الشهر بعد انتهائه';
    const last = await this.lastClosed(tx);
    if (last) {
      const next = addMonths(toMonth(last.period), 1);
      if (month !== next) return month < next ? 'هذا الشهر مُغلق' : 'أغلق الأشهر السابقة بالترتيب أولاً';
    } else {
      const first = await this.firstActivityMonth(tx);
      if (first && first < month) return 'أغلق الأشهر السابقة بالترتيب أولاً';
    }
    if (pending > 0) return `يوجد ${pending} مهام بانتظار الاعتماد — اعتمدها أو ارفضها أولاً`;
    const total = departments.filter((d) => d.active).reduce((a, d) => a + d.shareBps, 0);
    if (total !== FULL_SHARE_BPS) return 'مجموع نسب الأقسام ليس 100٪';
    return null;
  }

  /** Freezes the month: numbers, carries and each member's amount. Irreversible. */
  async close(admin: AuthUser, month: string): Promise<PeriodSummary> {
    return this.db.transaction(async (tx) => {
      await this.access.lockForClose(tx);
      const summary = await this.liveSummary(month, tx);
      if (summary.status !== 'open' || !summary.closable) throw new ConflictError(summary.closeBlockedReason ?? 'لا يمكن إغلاق هذا الشهر', 'PERIOD_NOT_CLOSABLE');
      const period = monthStart(month);
      await tx.insert(teamPeriods).values({
        period,
        income: summary.income,
        expenses: summary.expenses,
        profit: summary.profit,
        lossCarryIn: summary.lossCarryIn,
        distributable: summary.distributable,
        lossCarryOut: summary.lossCarryOut,
        snapshot: {
          departments: summary.departments.map(({ members: _m, ...d }) => d),
          incomeByCategory: summary.incomeByCategory,
          expensesByCategory: summary.expensesByCategory,
        },
        closedById: admin.id,
      });
      const allocations = summary.departments.flatMap((d) => d.members.map((m) => ({ period, departmentId: d.departmentId, userId: m.user.id, points: m.points, amount: m.amount })));
      if (allocations.length) await tx.insert(teamAllocations).values(allocations);
      await this.audit.record(tx, { actorId: admin.id, action: 'team.period.close', entityType: 'user', entityId: admin.id, changes: { month, profit: summary.profit, distributable: summary.distributable } });
      return this.period(month, tx);
    });
  }

  async overview(): Promise<FinanceOverview> {
    const [totals] = await this.db
      .select({
        income: sql<number>`coalesce(sum(${ledgerEntries.amount}) filter (where ${ledgerEntries.kind} = 'income'), 0)::bigint`,
        expenses: sql<number>`coalesce(sum(${ledgerEntries.amount}) filter (where ${ledgerEntries.kind} = 'expense'), 0)::bigint`,
      })
      .from(ledgerEntries);
    const [paid] = await this.db.select({ total: sum(teamPayouts.amount) }).from(teamPayouts);
    const [earned] = await this.db.select({ total: sum(teamAllocations.amount) }).from(teamAllocations);
    const [last] = await this.db.select({ m: max(teamPeriods.period) }).from(teamPeriods);

    const byMonth = await this.db
      .select({
        period: ledgerEntries.period,
        income: sql<number>`coalesce(sum(${ledgerEntries.amount}) filter (where ${ledgerEntries.kind} = 'income'), 0)::bigint`,
        expenses: sql<number>`coalesce(sum(${ledgerEntries.amount}) filter (where ${ledgerEntries.kind} = 'expense'), 0)::bigint`,
      })
      .from(ledgerEntries)
      .groupBy(ledgerEntries.period);
    const taskMonths = await this.db.selectDistinct({ period: teamTasks.period }).from(teamTasks);
    const closed = new Set((await this.db.select({ p: teamPeriods.period }).from(teamPeriods)).map((r) => toMonth(r.p)));
    const months = new Set([this.currentMonth(), ...byMonth.map((r) => toMonth(r.period)), ...taskMonths.map((r) => toMonth(r.period)), ...closed]);

    const totalIncome = n(totals?.income);
    const totalExpenses = n(totals?.expenses);
    const totalPayouts = n(paid?.total);
    return {
      cashOnHand: totalIncome - totalExpenses - totalPayouts,
      totalIncome,
      totalExpenses,
      totalPayouts,
      totalDue: n(earned?.total) - totalPayouts,
      lastClosedMonth: last?.m ? toMonth(last.m) : null,
      months: [...months]
        .sort()
        .reverse()
        .slice(0, 24)
        .map((m) => {
          const r = byMonth.find((x) => toMonth(x.period) === m);
          const income = n(r?.income);
          const expenses = n(r?.expenses);
          return { month: m, status: closed.has(m) ? ('closed' as const) : ('open' as const), income, expenses, profit: income - expenses };
        }),
    };
  }

  // ── Members' money ────────────────────────────────────────────────────────

  async balances(): Promise<MemberBalance[]> {
    const earned = await this.db.select({ userId: teamAllocations.userId, total: sum(teamAllocations.amount) }).from(teamAllocations).groupBy(teamAllocations.userId);
    const paid = await this.db.select({ userId: teamPayouts.userId, total: sum(teamPayouts.amount) }).from(teamPayouts).groupBy(teamPayouts.userId);
    const memberships = await this.db
      .select({ userId: teamMembers.userId, name: teamDepartments.name })
      .from(teamMembers)
      .innerJoin(teamDepartments, eq(teamDepartments.id, teamMembers.departmentId))
      .where(eq(teamMembers.active, true));
    const ids = [...new Set([...earned.map((r) => r.userId), ...paid.map((r) => r.userId), ...memberships.map((r) => r.userId)])];
    if (!ids.length) return [];
    const people = await this.db.select(usersCols).from(users).where(inArray(users.id, ids));
    return people
      .map((p) => {
        const e = n(earned.find((r) => r.userId === p.id)?.total);
        const pd = n(paid.find((r) => r.userId === p.id)?.total);
        return { user: person(p), departments: memberships.filter((m) => m.userId === p.id).map((m) => m.name), earned: e, paid: pd, due: e - pd };
      })
      .sort((a, b) => b.due - a.due || b.earned - a.earned);
  }

  async balanceOf(userId: string, tx: DbExecutor = this.db) {
    const [e] = await tx.select({ total: sum(teamAllocations.amount) }).from(teamAllocations).where(eq(teamAllocations.userId, userId));
    const [p] = await tx.select({ total: sum(teamPayouts.amount) }).from(teamPayouts).where(eq(teamPayouts.userId, userId));
    const earned = n(e?.total);
    const paid = n(p?.total);
    return { earned, paid, due: earned - paid };
  }

  async payouts(userId?: string): Promise<Payout[]> {
    const rows = await this.db
      .select({ p: teamPayouts, u: usersCols, by: recorderCols })
      .from(teamPayouts)
      .innerJoin(users, eq(users.id, teamPayouts.userId))
      .innerJoin(recorder, eq(recorder.id, teamPayouts.recordedById))
      .where(userId ? eq(teamPayouts.userId, userId) : undefined)
      .orderBy(desc(teamPayouts.paidOn), desc(teamPayouts.id))
      .limit(200);
    return rows.map(({ p, u, by }) => ({
      id: p.id,
      user: person(u),
      amount: p.amount,
      method: p.method,
      paidOn: p.paidOn,
      reference: p.reference,
      note: p.note,
      recordedBy: person(by),
      createdAt: p.createdAt.toISOString(),
    }));
  }

  /** Pays a member from what they earned in closed months; never more than is due. */
  async pay(admin: AuthUser, input: CreatePayoutInput): Promise<{ id: string; due: number }> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`team:payout:${input.userId}`}, 0))`);
      const { due } = await this.balanceOf(input.userId, tx);
      if (input.amount > due) throw new ConflictError(`المبلغ أكبر من المستحق (${money(due)})`, 'OVERPAYMENT', { due });
      const [row] = await tx
        .insert(teamPayouts)
        .values({ ...input, reference: input.reference ?? null, note: input.note ?? null, recordedById: admin.id })
        .returning({ id: teamPayouts.id });
      await this.audit.record(tx, { actorId: admin.id, action: 'team.payout', entityType: 'user', entityId: input.userId, changes: { ...input } });
      return { id: row!.id, due: due - input.amount };
    });
  }
}
