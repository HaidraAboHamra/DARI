import { Inject, Injectable } from '@nestjs/common';
import {
  defaultSupportPriority,
  isStaff,
  type Page,
  SUPPORT_OPEN_STATUSES,
  SUPPORT_SLA_HOURS,
  type SupportCreateInput,
  type SupportMessage,
  type SupportQuery,
  type SupportReplyInput,
  type SupportSummary,
  type SupportTicket,
  type SupportTicketRow,
  type SupportUpdateInput,
} from '@dari/contracts';
import { and, asc, desc, eq, ilike, inArray, isNull, lt, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/auth/auth-user';
import { holdsPermission } from '../../common/auth/staff-holding';
import { NotFoundError, ValidationError } from '../../common/errors/app-error';
import { decodeCursor, toPage } from '../../common/pagination/cursor';
import { DB, DB_READ, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { orders, rides, supportMessages, supportTickets, users } from '../../infrastructure/database/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';

type TicketRowDb = typeof supportTickets.$inferSelect;
const hours = (h: number) => new Date(Date.now() + h * 3_600_000);

/** The help desk: people open tickets, staff answer them against an SLA clock. */
@Injectable()
export class SupportService {
  constructor(
    @Inject(DB_READ) private readonly read: Database,
    @Inject(DB) private readonly db: Database,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private select(db: Database = this.read) {
    const opener = alias(users, 'opener');
    const agent = alias(users, 'agent');
    const query = db
      .select({ t: supportTickets, openerName: opener.name, openerPhone: opener.phone, agentName: agent.name, orderNumber: orders.number })
      .from(supportTickets)
      .innerJoin(opener, eq(opener.id, supportTickets.openedById))
      .leftJoin(agent, eq(agent.id, supportTickets.assigneeId))
      .leftJoin(orders, eq(orders.id, supportTickets.orderId));
    return { query, opener };
  }

  private row(r: { t: TicketRowDb; openerName: string | null; openerPhone: string; agentName: string | null; orderNumber: string | null }): SupportTicketRow {
    const t = r.t;
    return {
      id: t.id,
      number: t.number,
      category: t.category,
      priority: t.priority,
      status: t.status,
      subject: t.subject,
      openedBy: { id: t.openedById, name: r.openerName, phone: r.openerPhone },
      assignee: t.assigneeId ? { id: t.assigneeId, name: r.agentName } : null,
      order: t.orderId && r.orderNumber ? { id: t.orderId, number: r.orderNumber } : null,
      rideId: t.rideId,
      dueAt: t.dueAt.toISOString(),
      overdue: SUPPORT_OPEN_STATUSES.includes(t.status) && t.dueAt < new Date(),
      firstResponseAt: t.firstResponseAt?.toISOString() ?? null,
      resolvedAt: t.resolvedAt?.toISOString() ?? null,
      lastMessageAt: t.lastMessageAt.toISOString(),
      createdAt: t.createdAt.toISOString(),
    };
  }

  // ── the person asking for help ────────────────────────────────────────────

  async open(user: AuthUser, input: SupportCreateInput): Promise<SupportTicket> {
    if (input.orderId) {
      const [o] = await this.read.select({ customerId: orders.customerId }).from(orders).where(eq(orders.id, input.orderId));
      if (!o || o.customerId !== user.id) throw new ValidationError('الطلب غير موجود في طلباتك');
    }
    if (input.rideId) {
      const [r] = await this.read.select({ riderId: rides.riderId, driverId: rides.driverId }).from(rides).where(eq(rides.id, input.rideId));
      if (!r || (r.riderId !== user.id && r.driverId !== user.id)) throw new ValidationError('المشوار غير موجود في مشاويرك');
    }
    const priority = defaultSupportPriority(input.category);
    const id = await this.db.transaction(async (tx) => {
      const [t] = await tx
        .insert(supportTickets)
        .values({
          category: input.category,
          priority,
          subject: input.subject,
          openedById: user.id,
          orderId: input.orderId ?? null,
          rideId: input.rideId ?? null,
          dueAt: hours(SUPPORT_SLA_HOURS[priority]),
        })
        .returning({ id: supportTickets.id, number: supportTickets.number });
      await tx.insert(supportMessages).values({ ticketId: t!.id, authorId: user.id, body: input.body });
      if (priority === 'urgent') await this.alertAgents(tx, t!.id, `تذكرة عاجلة #${t!.number}: ${input.subject}`);
      return t!.id;
    });
    return this.ticket(id, false);
  }

  async mine(user: AuthUser): Promise<SupportTicketRow[]> {
    return (await this.list({ status: 'all', limit: 50 }, user.id)).items;
  }

  async getMine(user: AuthUser, id: string): Promise<SupportTicket> {
    const t = await this.ticket(id, false);
    if (t.openedBy.id !== user.id) throw new NotFoundError('التذكرة');
    return t;
  }

  async replyMine(user: AuthUser, id: string, body: string): Promise<SupportTicket> {
    await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(supportTickets).where(eq(supportTickets.id, id)).for('update');
      if (!t || t.openedById !== user.id) throw new NotFoundError('التذكرة');
      await tx.insert(supportMessages).values({ ticketId: id, authorId: user.id, body });
      // A reply reopens a waiting, resolved or closed ticket and restarts the clock.
      const reopen = t.status !== 'open';
      await tx
        .update(supportTickets)
        .set({ lastMessageAt: new Date(), ...(reopen && { status: 'open', resolvedAt: null, dueAt: hours(SUPPORT_SLA_HOURS[t.priority]) }) })
        .where(eq(supportTickets.id, id));
      if (t.assigneeId) {
        await this.notifications.notify([{ userId: t.assigneeId, type: 'support.reply', title: `رد جديد على التذكرة #${t.number}`, body: body.slice(0, 120), data: { ticketId: id } }], tx);
      }
    });
    return this.ticket(id, false);
  }

  // ── staff ─────────────────────────────────────────────────────────────────

  async list(q: SupportQuery, openedById?: string, me?: string): Promise<Page<SupportTicketRow>> {
    const { query, opener } = this.select();
    const where: SQL[] = [];
    if (openedById) where.push(eq(supportTickets.openedById, openedById));
    if (q.status === 'active') where.push(inArray(supportTickets.status, [...SUPPORT_OPEN_STATUSES]));
    else if (q.status !== 'all') where.push(eq(supportTickets.status, q.status));
    if (q.priority) where.push(eq(supportTickets.priority, q.priority));
    if (q.category) where.push(eq(supportTickets.category, q.category));
    if (q.assignee === 'none') where.push(isNull(supportTickets.assigneeId));
    if (q.assignee === 'me' && me) where.push(eq(supportTickets.assigneeId, me));
    if (q.overdue) where.push(inArray(supportTickets.status, [...SUPPORT_OPEN_STATUSES]), lt(supportTickets.dueAt, sql`now()`));
    if (q.q) {
      const term = q.q.replace(/[%_#]/g, '');
      const parts = [ilike(supportTickets.subject, `%${term}%`), ilike(opener.name, `%${term}%`)];
      if (/^\d+$/.test(term)) parts.push(eq(supportTickets.number, Number(term)), ilike(opener.phone, `%${term}%`));
      where.push(or(...parts)!);
    }
    const after = decodeCursor<[string]>(q.cursor, 1);
    if (after) where.push(lt(supportTickets.id, after[0]));
    const rows = await query
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(supportTickets.id))
      .limit(q.limit + 1);
    return toPage(rows, q.limit, (r) => this.row(r), (r) => [r.t.id]);
  }

  async ticket(id: string, withInternal: boolean): Promise<SupportTicket> {
    const { query } = this.select();
    const [r] = await query.where(eq(supportTickets.id, id)).limit(1);
    if (!r) throw new NotFoundError('التذكرة');
    const author = alias(users, 'author');
    const msgs = await this.read
      .select({ m: supportMessages, name: author.name })
      .from(supportMessages)
      .innerJoin(author, eq(author.id, supportMessages.authorId))
      .where(and(eq(supportMessages.ticketId, id), withInternal ? undefined : eq(supportMessages.internal, false)))
      .orderBy(asc(supportMessages.id));
    const messages: SupportMessage[] = msgs.map(({ m, name }) => ({
      id: m.id,
      body: m.body,
      internal: m.internal,
      // The customer sees "فريق داري", never the agent's name.
      author: { name: m.fromStaff && !withInternal ? 'فريق داري' : name, staff: m.fromStaff },
      createdAt: m.createdAt.toISOString(),
    }));
    return { ...this.row(r), messages };
  }

  async reply(staff: AuthUser, id: string, input: SupportReplyInput): Promise<SupportTicket> {
    await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(supportTickets).where(eq(supportTickets.id, id)).for('update');
      if (!t) throw new NotFoundError('التذكرة');
      await tx.insert(supportMessages).values({ ticketId: id, authorId: staff.id, body: input.body, internal: input.internal, fromStaff: true });
      if (!input.internal) {
        await tx
          .update(supportTickets)
          .set({
            lastMessageAt: new Date(),
            firstResponseAt: t.firstResponseAt ?? new Date(),
            assigneeId: t.assigneeId ?? staff.id,
            status: t.status === 'open' ? 'waiting' : t.status,
          })
          .where(eq(supportTickets.id, id));
        await this.notifications.notify([{ userId: t.openedById, type: 'support.reply', title: `رد فريق داري على تذكرتك #${t.number}`, body: input.body.slice(0, 140), data: { ticketId: id } }], tx);
      }
    });
    return this.ticket(id, true);
  }

  async update(staff: AuthUser, id: string, input: SupportUpdateInput): Promise<SupportTicket> {
    await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(supportTickets).where(eq(supportTickets.id, id)).for('update');
      if (!t) throw new NotFoundError('التذكرة');
      if (input.assigneeId) {
        const [agent] = await tx.select().from(users).where(eq(users.id, input.assigneeId));
        if (!agent || !isStaff(agent)) throw new ValidationError('يمكن إسناد التذكرة لموظف فقط');
      }
      const patch: Partial<TicketRowDb> = {};
      if (input.status && input.status !== t.status) {
        patch.status = input.status;
        if (input.status === 'resolved' || input.status === 'closed') patch.resolvedAt = t.resolvedAt ?? new Date();
        else patch.resolvedAt = null;
      }
      if (input.priority && input.priority !== t.priority) {
        patch.priority = input.priority;
        patch.dueAt = new Date(t.createdAt.getTime() + SUPPORT_SLA_HOURS[input.priority] * 3_600_000);
      }
      if (input.assigneeId !== undefined) patch.assigneeId = input.assigneeId;
      if (!Object.keys(patch).length) return;
      await tx.update(supportTickets).set(patch).where(eq(supportTickets.id, id));
      await this.audit.record(tx, { actorId: staff.id, action: 'support.updated', entityType: 'support_ticket', entityId: id, changes: { ...input } });
      if (patch.status === 'resolved') {
        await this.notifications.notify([{ userId: t.openedById, type: 'support.resolved', title: `حُلّت تذكرتك #${t.number}`, body: 'إن بقيت المشكلة ردّ على التذكرة وسنعيد فتحها', data: { ticketId: id } }], tx);
      }
      if (input.assigneeId && input.assigneeId !== staff.id) {
        await this.notifications.notify([{ userId: input.assigneeId, type: 'support.assigned', title: `أُسندت إليك التذكرة #${t.number}`, body: t.subject, data: { ticketId: id } }], tx);
      }
    });
    return this.ticket(id, true);
  }

  async summary(staff: AuthUser): Promise<SupportSummary> {
    const open = inArray(supportTickets.status, [...SUPPORT_OPEN_STATUSES]);
    const [[s], agents] = await Promise.all([
      this.read
        .select({
          open: sql<number>`count(*) filter (where ${open})::int`,
          overdue: sql<number>`count(*) filter (where ${open} and ${supportTickets.dueAt} < now())::int`,
          unassigned: sql<number>`count(*) filter (where ${open} and ${supportTickets.assigneeId} is null)::int`,
          mine: sql<number>`count(*) filter (where ${open} and ${supportTickets.assigneeId} = ${staff.id})::int`,
          resolved7d: sql<number>`count(*) filter (where ${supportTickets.resolvedAt} > now() - interval '7 days')::int`,
          avgHours: sql<string | null>`avg(extract(epoch from ${supportTickets.resolvedAt} - ${supportTickets.createdAt}) / 3600) filter (where ${supportTickets.resolvedAt} > now() - interval '30 days')`,
        })
        .from(supportTickets),
      this.read.select({ id: users.id, name: users.name }).from(users).where(holdsPermission('support.manage')).orderBy(asc(users.name)).limit(100),
    ]);
    return {
      open: s!.open,
      overdue: s!.overdue,
      unassigned: s!.unassigned,
      mine: s!.mine,
      resolved7d: s!.resolved7d,
      avgResolutionHours: s!.avgHours == null ? null : Math.round(Number(s!.avgHours) * 10) / 10,
      agents,
    };
  }

  private async alertAgents(tx: DbExecutor, ticketId: string, title: string): Promise<void> {
    const agents = await tx.select({ id: users.id }).from(users).where(holdsPermission('support.manage')).limit(50);
    await this.notifications.notify(
      agents.map((a) => ({ userId: a.id, type: 'support.urgent', title, body: 'افتح مركز الدعم', data: { ticketId } })),
      tx,
    );
  }
}

