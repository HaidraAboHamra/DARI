import { Inject, Injectable } from '@nestjs/common';
import {
  type AddTeamMemberInput,
  type CreateDepartmentInput,
  type CreateTaskInput,
  type ReviewTaskInput,
  type SetSharesInput,
  type TaskQuery,
  type TeamDepartment,
  type TeamMe,
  type TeamPerson,
  type TeamTask,
  type UpdateDepartmentInput,
  type UpdateTaskInput,
  type UpdateTeamMemberInput,
  monthOf,
  monthStart,
} from '@dari/contracts';
import { and, asc, desc, eq, inArray, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { ledgerEntries, teamAllocations, teamDepartments, teamMembers, teamPeriods, teamTasks, users } from '../../infrastructure/database/schema';
import { TEAM_DEMO_MEMBERS, TEAM_DEMO_RECORDER } from '../../infrastructure/database/seed/seed-team-apply';
import { AuditService } from '../platform/audit.service';
import { FinanceService } from './finance.service';
import { type TeamAccess, TeamAccessService } from './team-access';
import { assertTrustedPhone } from '../users/users.service';

const assignee = alias(users, 'assignee');
const creator = alias(users, 'creator');
const reviewer = alias(users, 'reviewer');
const usersCols = { id: users.id, name: users.name, phone: users.phone };
const assigneeCols = { id: assignee.id, name: assignee.name, phone: assignee.phone };
const creatorCols = { id: creator.id, name: creator.name, phone: creator.phone };
const reviewerCols = { id: reviewer.id, name: reviewer.name, phone: reviewer.phone };
const person = (u: { id: string | null; name: string | null; phone: string | null }): TeamPerson => ({ id: u.id!, name: u.name, phone: u.phone! });

@Injectable()
export class TeamService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: TeamAccessService,
    private readonly finance: FinanceService,
    private readonly audit: AuditService,
  ) {}

  // ── Departments & members (admin) ─────────────────────────────────────────

  async departments(): Promise<TeamDepartment[]> {
    const deps = await this.db.select().from(teamDepartments).orderBy(asc(teamDepartments.sortOrder), asc(teamDepartments.createdAt));
    const members = await this.db
      .select({ m: teamMembers, u: usersCols })
      .from(teamMembers)
      .innerJoin(users, eq(users.id, teamMembers.userId))
      .orderBy(desc(teamMembers.isHead), asc(users.name));
    return deps.map((d) => ({
      id: d.id,
      name: d.name,
      shareBps: d.shareBps,
      active: d.active,
      members: members
        .filter((r) => r.m.departmentId === d.id)
        .map((r) => ({ id: r.m.id, departmentId: d.id, user: person(r.u), isHead: r.m.isHead, active: r.m.active })),
    }));
  }

  /** Members see their colleagues (for assigning tasks); only admins see phone numbers of everyone. */
  async departmentsFor(user: AuthUser): Promise<TeamDepartment[]> {
    const a = await this.access.requireTeam(user);
    const all = await this.departments();
    if (a.isAdmin) return all;
    return all.filter((d) => d.active && a.memberOf.has(d.id)).map((d) => ({ ...d, members: d.members.filter((m) => m.active) }));
  }

  async createDepartment(admin: AuthUser, input: CreateDepartmentInput) {
    const [{ c }] = (await this.db.select({ c: sql<number>`count(*)::int` }).from(teamDepartments)) as [{ c: number }];
    const [row] = await this.db
      .insert(teamDepartments)
      .values({ name: input.name, shareBps: input.shareBps, sortOrder: c })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new ConflictError('يوجد قسم بهذا الاسم', 'DUPLICATE');
    await this.audit.record(this.db, { actorId: admin.id, action: 'team.department.create', entityType: 'team_department', entityId: row.id, changes: { ...input } });
    return { id: row.id };
  }

  async updateDepartment(admin: AuthUser, id: string, input: UpdateDepartmentInput) {
    const [row] = await this.db.update(teamDepartments).set(input).where(eq(teamDepartments.id, id)).returning({ id: teamDepartments.id });
    if (!row) throw new NotFoundError('القسم');
    await this.audit.record(this.db, { actorId: admin.id, action: 'team.department.update', entityType: 'team_department', entityId: id, changes: { ...input } });
  }

  /** All shares at once so the total is always 100 %; departments left out get 0. */
  async setShares(admin: AuthUser, input: SetSharesInput) {
    await this.db.transaction(async (tx) => {
      const ids = input.shares.map((s) => s.departmentId);
      const found = await tx.select({ id: teamDepartments.id, active: teamDepartments.active }).from(teamDepartments).where(inArray(teamDepartments.id, ids));
      if (found.length !== new Set(ids).size || found.some((d) => !d.active)) throw new ValidationError('أحد الأقسام غير موجود أو غير مفعّل');
      await tx.update(teamDepartments).set({ shareBps: 0 });
      for (const s of input.shares) await tx.update(teamDepartments).set({ shareBps: s.shareBps }).where(eq(teamDepartments.id, s.departmentId));
      await this.audit.record(tx, { actorId: admin.id, action: 'team.shares', entityType: 'team_department', entityId: ids[0]!, changes: { shares: input.shares } });
    });
  }

  /** Adds someone by phone; creates their Dari account if they never logged in. */
  async addMember(admin: AuthUser, input: AddTeamMemberInput) {
    return this.db.transaction(async (tx) => {
      const [dep] = await tx.select().from(teamDepartments).where(eq(teamDepartments.id, input.departmentId));
      if (!dep) throw new NotFoundError('القسم');
      let [user] = await tx.select().from(users).where(eq(users.phone, input.phone));
      if (!user) [user] = await tx.insert(users).values({ phone: input.phone, name: input.name ?? null }).returning();
      else if (!user.name && input.name) await tx.update(users).set({ name: input.name }).where(eq(users.id, user.id));
      await assertTrustedPhone(tx, user!.id);
      const [row] = await tx
        .insert(teamMembers)
        .values({ userId: user!.id, departmentId: dep.id, isHead: input.isHead })
        .onConflictDoUpdate({ target: [teamMembers.userId, teamMembers.departmentId], set: { active: true, isHead: input.isHead } })
        .returning({ id: teamMembers.id });
      await this.audit.record(tx, { actorId: admin.id, action: 'team.member.add', entityType: 'team_member', entityId: row!.id, changes: { departmentId: dep.id, userId: user!.id, isHead: input.isHead } });
      return { id: row!.id, userId: user!.id };
    });
  }

  async updateMember(admin: AuthUser, id: string, input: UpdateTeamMemberInput) {
    const [row] = await this.db.update(teamMembers).set(input).where(eq(teamMembers.id, id)).returning({ id: teamMembers.id });
    if (!row) throw new NotFoundError('العضو');
    await this.audit.record(this.db, { actorId: admin.id, action: 'team.member.update', entityType: 'team_member', entityId: id, changes: { ...input } });
  }

  /**
   * Removes the demo tasks, demo income/expenses and demo members (seeded on servers), keeping
   * the departments and their shares. Refused once a month holding demo rows was closed.
   */
  async clearDemo(admin: AuthUser): Promise<{ tasks: number; entries: number; members: number }> {
    return this.db.transaction(async (tx) => {
      const [recorder] = await tx.select({ id: users.id }).from(users).where(eq(users.phone, TEAM_DEMO_RECORDER.phone));
      const demoUsers = (await tx.select({ id: users.id }).from(users).where(inArray(users.phone, TEAM_DEMO_MEMBERS.map((m) => m.phone)))).map((u) => u.id);
      if (!recorder) return { tasks: 0, entries: 0, members: 0 };
      await this.access.lockForClose(tx);
      const [closedTask] = await tx
        .select({ id: teamTasks.id })
        .from(teamTasks)
        .innerJoin(teamPeriods, eq(teamPeriods.period, teamTasks.period))
        .where(or(eq(teamTasks.createdById, recorder.id), demoUsers.length ? inArray(teamTasks.assigneeId, demoUsers) : undefined))
        .limit(1);
      const [closedEntry] = await tx
        .select({ id: ledgerEntries.id })
        .from(ledgerEntries)
        .innerJoin(teamPeriods, eq(teamPeriods.period, ledgerEntries.period))
        .where(eq(ledgerEntries.recordedById, recorder.id))
        .limit(1);
      if (closedTask || closedEntry) throw new ConflictError('أُغلق شهر يحتوي بيانات تجريبية، ولا يمكن مسحها الآن', 'DEMO_IN_CLOSED_MONTH');
      const tasks = await tx
        .delete(teamTasks)
        .where(or(eq(teamTasks.createdById, recorder.id), demoUsers.length ? inArray(teamTasks.assigneeId, demoUsers) : undefined))
        .returning({ id: teamTasks.id });
      const entries = await tx.delete(ledgerEntries).where(and(eq(ledgerEntries.recordedById, recorder.id), eq(ledgerEntries.source, 'manual'))).returning({ id: ledgerEntries.id });
      const members = demoUsers.length ? await tx.delete(teamMembers).where(inArray(teamMembers.userId, demoUsers)).returning({ id: teamMembers.id }) : [];
      const result = { tasks: tasks.length, entries: entries.length, members: members.length };
      await this.audit.record(tx, { actorId: admin.id, action: 'team.demo.clear', entityType: 'user', entityId: admin.id, changes: result });
      return result;
    });
  }

  // ── Tasks ─────────────────────────────────────────────────────────────────

  private canManage(a: TeamAccess, departmentId: string) {
    return a.isAdmin || a.headOf.has(departmentId);
  }

  async tasks(user: AuthUser, q: TaskQuery): Promise<TeamTask[]> {
    const a = await this.access.requireTeam(user);
    const where: (SQL | undefined)[] = [
      q.month ? eq(teamTasks.period, monthStart(q.month)) : undefined,
      q.departmentId ? eq(teamTasks.departmentId, q.departmentId) : undefined,
      q.status ? eq(teamTasks.status, q.status) : undefined,
      q.assigneeId ? eq(teamTasks.assigneeId, q.assigneeId) : undefined,
      q.mine ? eq(teamTasks.assigneeId, user.id) : undefined,
    ];
    if (!a.isAdmin) {
      // Own tasks, plus every task of departments this person heads.
      const heads = [...a.headOf];
      where.push(heads.length ? or(eq(teamTasks.assigneeId, user.id), inArray(teamTasks.departmentId, heads)) : eq(teamTasks.assigneeId, user.id));
    }
    const rows = await this.db
      .select({ t: teamTasks, dep: teamDepartments.name, as: assigneeCols, cr: creatorCols, rv: reviewerCols, closed: teamPeriods.period })
      .from(teamTasks)
      .innerJoin(teamDepartments, eq(teamDepartments.id, teamTasks.departmentId))
      .innerJoin(assignee, eq(assignee.id, teamTasks.assigneeId))
      .innerJoin(creator, eq(creator.id, teamTasks.createdById))
      .leftJoin(reviewer, eq(reviewer.id, teamTasks.reviewedById))
      .leftJoin(teamPeriods, eq(teamPeriods.period, teamTasks.period))
      .where(and(...where))
      .orderBy(desc(teamTasks.doneOn), desc(teamTasks.id))
      .limit(500);
    return rows.map(({ t, dep, as, cr, rv, closed }) => ({
      id: t.id,
      departmentId: t.departmentId,
      departmentName: dep,
      assignee: person(as),
      title: t.title,
      details: t.details,
      points: t.points,
      status: t.status,
      month: t.period.slice(0, 7),
      doneOn: t.doneOn,
      createdBy: person(cr),
      reviewedBy: rv ? person(rv) : null,
      reviewNote: t.reviewNote,
      reviewedAt: t.reviewedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      locked: closed !== null,
    }));
  }

  private async requireMember(departmentId: string, userId: string) {
    const [m] = await this.db
      .select({ id: teamMembers.id })
      .from(teamMembers)
      .innerJoin(teamDepartments, eq(teamDepartments.id, teamMembers.departmentId))
      .where(and(eq(teamMembers.departmentId, departmentId), eq(teamMembers.userId, userId), eq(teamMembers.active, true), eq(teamDepartments.active, true)));
    if (!m) throw new ValidationError('الشخص ليس عضواً فعّالاً في هذا القسم');
  }

  private checkMonth(doneOn: string) {
    const month = monthOf(doneOn);
    if (month > this.finance.currentMonth()) throw new ValidationError('لا يمكن تسجيل مهمة بتاريخ قادم');
    return month;
  }

  /**
   * Heads and admins enter approved tasks for their department's members. Members (and a
   * head entering their own work) propose; an admin or the head approves.
   */
  async createTask(user: AuthUser, input: CreateTaskInput): Promise<{ id: string; status: string }> {
    const a = await this.access.requireTeam(user);
    const assigneeId = input.assigneeId ?? user.id;
    const manager = this.canManage(a, input.departmentId);
    if (!manager && (assigneeId !== user.id || !a.memberOf.has(input.departmentId))) throw new ForbiddenError('يمكنك تسجيل مهامك فقط في قسمك');
    await this.requireMember(input.departmentId, assigneeId);
    const month = this.checkMonth(input.doneOn);
    const approved = a.isAdmin || (manager && assigneeId !== user.id);
    return this.db.transaction(async (tx) => {
      await this.access.lockOpenMonth(tx, month);
      const [row] = await tx
        .insert(teamTasks)
        .values({
          departmentId: input.departmentId,
          assigneeId,
          title: input.title,
          details: input.details ?? null,
          points: input.points,
          doneOn: input.doneOn,
          period: monthStart(month),
          status: approved ? 'approved' : 'proposed',
          createdById: user.id,
          ...(approved && { reviewedById: user.id, reviewedAt: new Date() }),
        })
        .returning({ id: teamTasks.id, status: teamTasks.status });
      await this.audit.record(tx, { actorId: user.id, action: 'team.task.create', entityType: 'team_task', entityId: row!.id, changes: { ...input, assigneeId, status: row!.status } });
      return row!;
    });
  }

  private async loadTask(id: string) {
    const [t] = await this.db.select().from(teamTasks).where(eq(teamTasks.id, id));
    if (!t) throw new NotFoundError('المهمة');
    return t;
  }

  async updateTask(user: AuthUser, id: string, input: UpdateTaskInput) {
    const a = await this.access.requireTeam(user);
    const t = await this.loadTask(id);
    const manager = this.canManage(a, t.departmentId) && (a.isAdmin || t.assigneeId !== user.id);
    const ownProposal = t.assigneeId === user.id && t.status !== 'approved';
    if (!manager && !ownProposal) throw new ForbiddenError('لا يمكنك تعديل هذه المهمة');
    const newMonth = input.doneOn ? this.checkMonth(input.doneOn) : t.period.slice(0, 7);
    await this.db.transaction(async (tx) => {
      await this.access.lockOpenMonth(tx, t.period.slice(0, 7));
      if (newMonth !== t.period.slice(0, 7)) await this.access.lockOpenMonth(tx, newMonth);
      await tx
        .update(teamTasks)
        .set({
          ...input,
          period: monthStart(newMonth),
          // Editing a rejected proposal sends it back for review.
          ...(!manager && t.status === 'rejected' && { status: 'proposed' as const, reviewedById: null, reviewedAt: null }),
        })
        .where(eq(teamTasks.id, id));
      await this.audit.record(tx, { actorId: user.id, action: 'team.task.update', entityType: 'team_task', entityId: id, changes: { ...input } });
    });
  }

  async reviewTask(user: AuthUser, id: string, input: ReviewTaskInput) {
    const a = await this.access.requireTeam(user);
    const t = await this.loadTask(id);
    if (!this.canManage(a, t.departmentId)) throw new ForbiddenError('الاعتماد لرئيس القسم أو الإدارة');
    if (!a.isAdmin && t.assigneeId === user.id) throw new ForbiddenError('لا يمكنك اعتماد مهمتك بنفسك — تعتمدها الإدارة');
    await this.db.transaction(async (tx) => {
      await this.access.lockOpenMonth(tx, t.period.slice(0, 7));
      await tx
        .update(teamTasks)
        .set({ status: input.decision, reviewedById: user.id, reviewedAt: new Date(), reviewNote: input.note ?? null })
        .where(eq(teamTasks.id, id));
      await this.audit.record(tx, { actorId: user.id, action: `team.task.${input.decision}`, entityType: 'team_task', entityId: id, changes: { note: input.note ?? null } });
    });
  }

  async deleteTask(user: AuthUser, id: string) {
    const a = await this.access.requireTeam(user);
    const t = await this.loadTask(id);
    const manager = this.canManage(a, t.departmentId) && (a.isAdmin || t.assigneeId !== user.id);
    if (!manager && !(t.assigneeId === user.id && t.status !== 'approved')) throw new ForbiddenError('لا يمكنك حذف هذه المهمة');
    await this.db.transaction(async (tx) => {
      await this.access.lockOpenMonth(tx, t.period.slice(0, 7));
      await tx.delete(teamTasks).where(eq(teamTasks.id, id));
      await this.audit.record(tx, { actorId: user.id, action: 'team.task.delete', entityType: 'team_task', entityId: id, changes: { title: t.title, points: t.points, status: t.status } });
    });
  }

  async accessSummary(user: AuthUser) {
    const a = await this.access.of(user);
    return { isMember: a.memberOf.size > 0, isHead: a.headOf.size > 0, isAdmin: a.isAdmin };
  }

  // ── A member's own view ───────────────────────────────────────────────────

  async me(user: AuthUser): Promise<TeamMe> {
    const a = await this.access.requireTeam(user);
    const month = this.finance.currentMonth();
    const memberships = await this.db
      .select({ departmentId: teamDepartments.id, departmentName: teamDepartments.name, isHead: teamMembers.isHead, shareBps: teamDepartments.shareBps })
      .from(teamMembers)
      .innerJoin(teamDepartments, eq(teamDepartments.id, teamMembers.departmentId))
      .where(and(eq(teamMembers.userId, user.id), eq(teamMembers.active, true), eq(teamDepartments.active, true)))
      .orderBy(asc(teamDepartments.sortOrder));
    const summary = await this.finance.period(month);
    const current = memberships.map((m) => {
      const d = summary.departments.find((x) => x.departmentId === m.departmentId);
      const mine = d?.members.find((x) => x.user.id === user.id);
      return { departmentId: m.departmentId, points: mine?.points ?? 0, departmentPoints: d?.points ?? 0, expected: mine?.amount ?? 0 };
    });
    const [pending] = await this.db
      .select({ c: sql<number>`count(*)::int` })
      .from(teamTasks)
      .where(and(eq(teamTasks.assigneeId, user.id), eq(teamTasks.status, 'proposed')));
    const history = await this.db
      .select({ period: teamAllocations.period, departmentId: teamAllocations.departmentId, departmentName: teamDepartments.name, points: teamAllocations.points, amount: teamAllocations.amount })
      .from(teamAllocations)
      .innerJoin(teamDepartments, eq(teamDepartments.id, teamAllocations.departmentId))
      .where(eq(teamAllocations.userId, user.id))
      .orderBy(desc(teamAllocations.period))
      .limit(36);
    return {
      memberships,
      isAdmin: a.isAdmin,
      month,
      current,
      pendingTasks: pending?.c ?? 0,
      balance: await this.finance.balanceOf(user.id),
      history: history.map((h) => ({ month: h.period.slice(0, 7), departmentId: h.departmentId, departmentName: h.departmentName, points: h.points, amount: h.amount })),
      payouts: await this.finance.payouts(user.id),
    };
  }
}
