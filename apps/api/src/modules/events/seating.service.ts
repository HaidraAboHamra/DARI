import { Inject, Injectable } from '@nestjs/common';
import {
  type AssignSeatsInput,
  type EventSeating,
  type EventSeatingAdmin,
  type LayoutFromTemplateInput,
  LAYOUT_TEMPLATE_LABEL,
  layoutSeats,
  type MerchantService,
  type SaveVenueLayoutInput,
  type SeatHolder,
  seatGroup,
  seatLabels,
  type SetEventSeatingInput,
  TEMPLATE_KIND,
  templateLayout,
  type VenueLayout,
} from '@dari/contracts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { cityEvents, eventSeats, tickets, users, venueLayouts } from '../../infrastructure/database/schema';
import { BusinessAccessService } from '../directory/business-access.service';
import { PlansService } from '../directory/plans.service';
import { AuditService } from '../platform/audit.service';
import { EventsService } from './events.service';

type LayoutRow = typeof venueLayouts.$inferSelect;
type EventRow = typeof cityEvents.$inferSelect;

/** Venue plans: the business' library of drawings, and the seats of each event drawn on one. */
@Injectable()
export class SeatingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: BusinessAccessService,
    private readonly plans: PlansService,
    private readonly audit: AuditService,
    private readonly events: EventsService,
  ) {}

  // ── Library ──────────────────────────────────────────────────────────────

  async layouts(user: AuthUser, businessId: string): Promise<VenueLayout[]> {
    await this.access.require(user, businessId, 'events.manage');
    const rows = await this.db.select().from(venueLayouts).where(eq(venueLayouts.businessId, businessId)).orderBy(asc(venueLayouts.name));
    return rows.map(toLayout);
  }

  async layout(user: AuthUser, businessId: string, layoutId: string): Promise<VenueLayout> {
    await this.access.require(user, businessId, 'events.manage');
    return toLayout(await this.row(businessId, layoutId));
  }

  async create(user: AuthUser, businessId: string, input: SaveVenueLayoutInput): Promise<VenueLayout> {
    await this.guardLibrary(user, businessId);
    const [row] = await this.db.insert(venueLayouts).values({ businessId, name: input.name, kind: input.kind, layout: input.layout }).returning();
    return toLayout(row!);
  }

  async fromTemplate(user: AuthUser, businessId: string, input: LayoutFromTemplateInput): Promise<VenueLayout> {
    return this.create(user, businessId, {
      name: input.name ?? LAYOUT_TEMPLATE_LABEL[input.template].split(':')[0]!,
      kind: TEMPLATE_KIND[input.template],
      layout: templateLayout(input.template),
    });
  }

  async update(user: AuthUser, businessId: string, layoutId: string, input: SaveVenueLayoutInput): Promise<VenueLayout> {
    await this.guardLibrary(user, businessId);
    await this.row(businessId, layoutId);
    const [row] = await this.db
      .update(venueLayouts)
      .set({ name: input.name, kind: input.kind, layout: input.layout, updatedAt: new Date() })
      .where(and(eq(venueLayouts.id, layoutId), eq(venueLayouts.businessId, businessId)))
      .returning();
    return toLayout(row!);
  }

  async remove(user: AuthUser, businessId: string, layoutId: string): Promise<void> {
    await this.access.require(user, businessId, 'events.manage');
    await this.row(businessId, layoutId);
    await this.db.delete(venueLayouts).where(and(eq(venueLayouts.id, layoutId), eq(venueLayouts.businessId, businessId)));
  }

  // ── An event on a plan ───────────────────────────────────────────────────

  /**
   * Puts a frozen copy of a library plan on the event (or takes it off). The new plan must still
   * contain every seat already sold or assigned, and capacity becomes the number of seats.
   */
  async setEventSeating(user: AuthUser, eventId: string, input: SetEventSeatingInput): Promise<EventSeatingAdmin> {
    await this.events.assertOrganizer(user, eventId);
    await this.db.transaction(async (tx) => {
      const [event] = await tx.select().from(cityEvents).where(eq(cityEvents.id, eventId)).for('update');
      if (!event) throw new NotFoundError('الفعالية');
      const taken = await tx.select({ key: eventSeats.seatKey }).from(eventSeats).where(eq(eventSeats.eventId, eventId));
      if (input.layoutId === null) {
        if (taken.length) throw new ConflictError('لا يمكن إزالة المخطط وفيه مقاعد محجوزة أو مخصصة', 'LAYOUT_IN_USE', { seats: taken.length });
        await tx.update(cityEvents).set({ layout: null, layoutKind: null, seatSelection: false }).where(eq(cityEvents.id, eventId));
        return;
      }
      if (!event.businessId) throw new ValidationError('المخطط متاح للفعاليات التابعة لنشاط تجاري');
      const services = await this.plans.services(event.businessId, tx);
      if (input.seatSelection && !services.includes('seating')) await this.plans.assertService(event.businessId, 'seating', tx);
      if (!services.includes('seating') && !services.includes('guest_seating')) await this.plans.assertService(event.businessId, 'seating', tx);
      const source = await this.row(event.businessId, input.layoutId, tx);
      const keys = new Set(layoutSeats(source.layout).map((s) => s.key));
      if (!keys.size) throw new ValidationError('المخطط لا يحتوي مقاعد');
      const missing = taken.filter((t) => !keys.has(t.key));
      if (missing.length) {
        throw new ConflictError('المخطط الجديد لا يحتوي مقاعد محجوزة مسبقاً', 'LAYOUT_IN_USE', { seats: missing.map((m) => m.key) });
      }
      // Tickets bought before the plan (free seating) still hold places.
      const [free] = await tx.select({ n: sql<number>`coalesce(sum(${tickets.quantity}), 0)::int` }).from(tickets).where(and(eq(tickets.eventId, eventId), sql`${tickets.status} <> 'cancelled'`, sql`cardinality(${tickets.seats}) = 0`));
      if (keys.size < event.seatsTaken) throw new ConflictError(`المخطط فيه ${keys.size} مقعد فقط وقد بيع ${event.seatsTaken}`, 'LAYOUT_TOO_SMALL');
      if (Number(free?.n ?? 0) > 0 && input.seatSelection) {
        throw new ConflictError('بيعت تذاكر دون اختيار مقاعد؛ وزّع أصحابها على المخطط أولاً أو اترك اختيار المقعد مغلقاً', 'LAYOUT_IN_USE');
      }
      await tx
        .update(cityEvents)
        .set({ layout: source.layout, layoutKind: source.kind, seatSelection: input.seatSelection, capacity: keys.size })
        .where(eq(cityEvents.id, eventId));
      await this.audit.record(tx, { actorId: user.id, action: 'event.seating', entityType: 'event', entityId: eventId, businessId: event.businessId, changes: { layoutId: input.layoutId, seatSelection: input.seatSelection } });
    });
    return this.eventSeatingAdmin(user, eventId);
  }

  /** The public picture: the plan and which seats are gone. Names never leave the organizer. */
  async eventSeating(eventId: string): Promise<EventSeating> {
    const event = await this.withPlan(eventId);
    const taken = await this.db.select({ key: eventSeats.seatKey, state: eventSeats.state }).from(eventSeats).where(eq(eventSeats.eventId, eventId));
    return { eventId, kind: event.layoutKind ?? 'hall', layout: event.layout!, seatSelection: event.seatSelection, basePrice: event.price, taken };
  }

  async eventSeatingAdmin(user: AuthUser, eventId: string): Promise<EventSeatingAdmin> {
    await this.events.assertOrganizer(user, eventId);
    const event = await this.withPlan(eventId);
    const rows = await this.db
      .select({ seat: eventSeats, code: tickets.code, ticketStatus: tickets.status, holder: users.name, holderPhone: users.phone })
      .from(eventSeats)
      .leftJoin(tickets, eq(tickets.id, eventSeats.ticketId))
      .leftJoin(users, eq(users.id, tickets.userId))
      .where(eq(eventSeats.eventId, eventId));
    const labels = seatLabels(event.layout!, event.layoutKind ?? 'hall');
    const holders: SeatHolder[] = rows.map((r) => ({
      key: r.seat.seatKey,
      state: r.seat.state,
      label: labels.get(r.seat.seatKey) ?? r.seat.seatKey,
      guestName: r.seat.guestName ?? r.holder ?? null,
      guestPhone: r.seat.guestPhone ?? r.holderPhone ?? null,
      note: r.seat.note,
      ticketCode: r.code,
      checkedIn: r.ticketStatus === 'checked_in',
    }));
    const count = (s: SeatHolder['state']) => holders.filter((h) => h.state === s).length;
    const services = event.businessId ? await this.plans.services(event.businessId) : [];
    return {
      eventId,
      kind: event.layoutKind ?? 'hall',
      layout: event.layout!,
      seatSelection: event.seatSelection,
      basePrice: event.price,
      holders,
      canSell: services.includes('seating'),
      canAssignGuests: services.includes('guest_seating'),
      totals: { seats: labels.size, sold: count('sold'), assigned: count('assigned'), blocked: count('blocked'), free: labels.size - holders.length },
    };
  }

  /**
   * The organizer's hand on seats: put a named guest on them, block them from sale, or free them.
   * Sold seats belong to a ticket and only change when that ticket is cancelled.
   */
  async assign(user: AuthUser, eventId: string, input: AssignSeatsInput): Promise<EventSeatingAdmin> {
    await this.events.assertOrganizer(user, eventId);
    await this.db.transaction(async (tx) => {
      const [event] = await tx.select().from(cityEvents).where(eq(cityEvents.id, eventId)).for('update');
      if (!event?.layout) throw new NotFoundError('مخطط الفعالية');
      if (input.action === 'assign' && event.businessId) await this.plans.assertService(event.businessId, 'guest_seating', tx);
      const valid = new Set(layoutSeats(event.layout).map((s) => s.key));
      const keys = [...new Set(input.seats.flatMap((k) => (input.action === 'free' ? [k] : seatGroup(event.layout!, k))))];
      const unknown = keys.filter((k) => !valid.has(k));
      if (unknown.length) throw new ValidationError(`مقاعد غير موجودة: ${unknown.join('، ')}`);
      const existing = await tx.select().from(eventSeats).where(and(eq(eventSeats.eventId, eventId), inArray(eventSeats.seatKey, keys)));
      const sold = existing.filter((s) => s.state === 'sold');
      if (sold.length) throw new ConflictError('بعض المقاعد مباعة بتذكرة؛ ألغِ التذكرة أولاً', 'SEAT_TAKEN', { seats: sold.map((s) => s.seatKey) });

      let delta: number;
      if (input.action === 'free') {
        const gone = await tx.delete(eventSeats).where(and(eq(eventSeats.eventId, eventId), inArray(eventSeats.seatKey, keys))).returning({ key: eventSeats.seatKey });
        delta = -gone.length;
      } else {
        const state = input.action === 'assign' ? ('assigned' as const) : ('blocked' as const);
        const values = keys.map((seatKey) => ({
          eventId,
          seatKey,
          state,
          guestName: input.action === 'assign' ? input.guestName! : null,
          guestPhone: input.action === 'assign' ? (input.guestPhone ?? null) : null,
          note: input.note ?? null,
          updatedById: user.id,
        }));
        await tx
          .insert(eventSeats)
          .values(values)
          .onConflictDoUpdate({
            target: [eventSeats.eventId, eventSeats.seatKey],
            set: { state, guestName: sql`excluded.guest_name`, guestPhone: sql`excluded.guest_phone`, note: sql`excluded.note`, updatedById: user.id, updatedAt: new Date() },
          });
        delta = keys.length - existing.length;
      }
      await tx.update(cityEvents).set({ seatsTaken: sql`greatest(${cityEvents.seatsTaken} + ${delta}, 0)` }).where(eq(cityEvents.id, eventId));
    });
    return this.eventSeatingAdmin(user, eventId);
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** Drawing plans needs one of the two venue services; Dari can switch either on or off. */
  private async guardLibrary(user: AuthUser, businessId: string): Promise<void> {
    await this.access.require(user, businessId, 'events.manage');
    const services = await this.plans.services(businessId);
    // Event plans and restaurant floors share one library.
    const needed: MerchantService[] = ['seating', 'guest_seating', 'dine_in'];
    if (!needed.some((s) => services.includes(s))) await this.plans.assertService(businessId, 'seating');
  }

  private async row(businessId: string, layoutId: string, db: DbExecutor = this.db): Promise<LayoutRow> {
    const [row] = await db.select().from(venueLayouts).where(and(eq(venueLayouts.id, layoutId), eq(venueLayouts.businessId, businessId)));
    if (!row) throw new NotFoundError('المخطط');
    return row;
  }

  private async withPlan(eventId: string): Promise<EventRow> {
    const [event] = await this.db.select().from(cityEvents).where(eq(cityEvents.id, eventId));
    if (!event?.layout) throw new NotFoundError('مخطط الفعالية');
    return event;
  }
}

function toLayout(r: LayoutRow): VenueLayout {
  return { id: r.id, businessId: r.businessId, name: r.name, kind: r.kind, layout: r.layout, seats: layoutSeats(r.layout).length, updatedAt: r.updatedAt.toISOString() };
}
