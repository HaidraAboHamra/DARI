import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  type AddDiningItemsInput,
  type BumpInput,
  DEFAULT_STATIONS,
  type DiningCourse,
  type DiningFloor,
  type DiningItem,
  type DiningItemStatus,
  type DiningLineInput,
  type DiningRequest,
  type DiningSettings,
  type DiningSettingsInput,
  type DiningSource,
  type DiningTab,
  type DiningTabSummary,
  DINING_ITEM_STATUSES,
  DINING_REQUEST_LABEL,
  tableTitle,
  floorTables,
  type GuestOrderInput,
  type KdsTicket,
  type OpenTabInput,
  optionErrorMessage,
  priceLine,
  type SeatingLayout,
  type SettleTabInput,
  stationFor,
  type TableMenu,
  tableState,
  tabTotal,
} from '@dari/contracts';
import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type Redis from 'ioredis';
import { v4 as uuidv4 } from 'uuid';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, ForbiddenError, NotFoundError, RateLimitedError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { businesses, businessMembers, diningItems, diningSettings, diningTableCodes, diningTabs, posSales, posShifts, products, users, venueLayouts } from '../../infrastructure/database/schema';
import { RealtimePublisher } from '../../infrastructure/realtime/realtime.module';
import { REDIS } from '../../infrastructure/redis/redis.module';
import { BUSINESS_PERMISSIONS, type BusinessPermission } from '../directory/business-permissions';
import { BusinessAccessService } from '../directory/business-access.service';
import { PlansService } from '../directory/plans.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PosService } from '../pos/pos.service';

type TabRow = typeof diningTabs.$inferSelect;
type ItemRow = typeof diningItems.$inferSelect;

/** Recently bumped dishes stay on the kitchen screen this long, so a mistaken bump can be recalled. */
const RECALL_MINUTES = 10;
/** Guest orders per table per window, against pranks with a photographed QR code. */
const GUEST_ORDERS_PER_WINDOW = 8;
const GUEST_WINDOW_SECONDS = 15 * 60;

/**
 * Dine-in (docs/RESTAURANT.md): one open check per table, dishes in courses routed to kitchen
 * stations, a live kitchen display, ordering from the table's QR code, and settlement as a POS sale
 * so the money, stock and accounting follow the same path as the counter.
 */
@Injectable()
export class DiningService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly access: BusinessAccessService,
    private readonly plans: PlansService,
    private readonly pos: PosService,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Settings and floor ──

  async settings(businessId: string, db: DbExecutor = this.db): Promise<DiningSettings> {
    const [row] = await db.select().from(diningSettings).where(eq(diningSettings.businessId, businessId));
    return row ? { layoutId: row.layoutId, stations: row.stations, routes: row.routes, qrOrdering: row.qrOrdering } : { layoutId: null, stations: [...DEFAULT_STATIONS], routes: {}, qrOrdering: true };
  }

  async saveSettings(user: AuthUser, businessId: string, input: DiningSettingsInput): Promise<DiningFloor> {
    await this.guard(user, businessId, 'dining.manage');
    if (input.layoutId) {
      const [layout] = await this.db.select({ kind: venueLayouts.kind }).from(venueLayouts).where(and(eq(venueLayouts.id, input.layoutId), eq(venueLayouts.businessId, businessId)));
      if (!layout) throw new NotFoundError('المخطط');
      if (!floorTables((await this.layoutOf(input.layoutId))!).length) throw new ValidationError('المخطط لا يحتوي على طاولات');
    }
    const values = { layoutId: input.layoutId, stations: input.stations, routes: input.routes, qrOrdering: input.qrOrdering, updatedAt: new Date() };
    await this.db.insert(diningSettings).values({ businessId, ...values }).onConflictDoUpdate({ target: diningSettings.businessId, set: values });
    await this.ping(businessId);
    return this.floor(user, businessId);
  }

  async floor(user: AuthUser, businessId: string): Promise<DiningFloor> {
    await this.guard(user, businessId, 'dining.kitchen');
    const settings = await this.settings(businessId);
    const layout = settings.layoutId ? await this.layoutOf(settings.layoutId) : null;
    const tables = layout ? floorTables(layout) : [];
    const [codes, tabs, sections] = await Promise.all([
      this.codes(businessId, tables.map((t) => t.id)),
      this.summaries(businessId, and(eq(diningTabs.businessId, businessId), eq(diningTabs.status, 'open'))),
      this.db
        .selectDistinct({ section: products.section })
        .from(products)
        .where(and(eq(products.businessId, businessId), isNull(products.deletedAt))),
    ]);
    const byTable = new Map(tabs.map((t) => [t.tableId, t]));
    return {
      settings,
      layout,
      tables: tables.map((t) => {
        const tab = byTable.get(t.id) ?? null;
        return { ...t, tab, state: tableState(tab), code: codes.get(t.id)! };
      }),
      sections: sections.map((s) => s.section).filter((s): s is string => !!s).sort((a, b) => a.localeCompare(b, 'ar')),
    };
  }

  /** Prints a new QR code for a table; the old one stops working. */
  async reissueCode(user: AuthUser, businessId: string, tableId: string): Promise<{ code: string }> {
    await this.guard(user, businessId, 'dining.manage');
    await this.tableOf(businessId, tableId);
    const code = newCode();
    await this.db
      .insert(diningTableCodes)
      .values({ code, businessId, tableId })
      .onConflictDoUpdate({ target: [diningTableCodes.businessId, diningTableCodes.tableId], set: { code, createdAt: new Date() } });
    return { code };
  }

  // ── Checks ──

  async openTab(user: AuthUser, businessId: string, input: OpenTabInput): Promise<DiningTab> {
    await this.guard(user, businessId, 'dining.serve');
    const table = await this.tableOf(businessId, input.tableId);
    const id = await this.openOrGet(businessId, table, { guests: input.guests, waiterId: user.id });
    await this.ping(businessId);
    return this.tab(user, businessId, id);
  }

  async tab(user: AuthUser, businessId: string, tabId: string): Promise<DiningTab> {
    await this.guard(user, businessId, 'dining.kitchen');
    return this.tabView(businessId, tabId);
  }

  async addItems(user: AuthUser, businessId: string, tabId: string, input: AddDiningItemsInput): Promise<DiningTab> {
    await this.guard(user, businessId, 'dining.serve');
    await this.insertItems(businessId, tabId, input.items, 'staff', user.id);
    await this.ping(businessId, tabId);
    return this.tabView(businessId, tabId);
  }

  /** Sends a held course to the kitchen (and everything held before it). */
  async fireCourse(user: AuthUser, businessId: string, tabId: string, course: DiningCourse): Promise<DiningTab> {
    await this.guard(user, businessId, 'dining.serve');
    await this.db.transaction(async (tx) => {
      const tab = await this.lockOpen(businessId, tabId, tx);
      const now = new Date();
      await tx
        .update(diningItems)
        .set({ status: 'fired', firedAt: now })
        .where(and(eq(diningItems.tabId, tab.id), eq(diningItems.status, 'held'), lte(diningItems.course, course)));
      await tx.update(diningTabs).set({ currentCourse: Math.max(tab.currentCourse, course) }).where(eq(diningTabs.id, tab.id));
    });
    await this.ping(businessId, tabId);
    return this.tabView(businessId, tabId);
  }

  /** Held dishes can be dropped by the waiter; once in the kitchen it takes a manager and a reason. */
  async voidItem(user: AuthUser, businessId: string, tabId: string, itemId: string, reason?: string): Promise<DiningTab> {
    const role = await this.guard(user, businessId, 'dining.serve');
    await this.db.transaction(async (tx) => {
      const tab = await this.lockOpen(businessId, tabId, tx);
      const [item] = await tx.select().from(diningItems).where(and(eq(diningItems.id, itemId), eq(diningItems.tabId, tab.id)));
      if (!item || item.status === 'void') throw new NotFoundError('الطبق');
      if (item.status !== 'held') {
        if (!allows(role, 'dining.manage')) throw new ForbiddenError('إلغاء طبق وصل للمطبخ يحتاج المدير');
        if (!reason) throw new ValidationError('اذكر سبب الإلغاء');
      }
      await tx.update(diningItems).set({ status: 'void', voidReason: reason ?? null }).where(eq(diningItems.id, item.id));
    });
    await this.ping(businessId, tabId);
    return this.tabView(businessId, tabId);
  }

  async serve(user: AuthUser, businessId: string, tabId: string, itemIds: string[]): Promise<DiningTab> {
    await this.guard(user, businessId, 'dining.serve');
    await this.db
      .update(diningItems)
      .set({ status: 'served', servedAt: new Date() })
      .where(and(eq(diningItems.businessId, businessId), eq(diningItems.tabId, tabId), inArray(diningItems.id, itemIds), inArray(diningItems.status, ['fired', 'ready'])));
    await this.ping(businessId, tabId);
    return this.tabView(businessId, tabId);
  }

  async move(user: AuthUser, businessId: string, tabId: string, tableId: string): Promise<DiningTab> {
    await this.guard(user, businessId, 'dining.serve');
    const table = await this.tableOf(businessId, tableId);
    try {
      const moved = await this.db
        .update(diningTabs)
        .set({ tableId: table.id, tableLabel: table.label })
        .where(and(eq(diningTabs.id, tabId), eq(diningTabs.businessId, businessId), eq(diningTabs.status, 'open')))
        .returning({ id: diningTabs.id });
      if (!moved.length) throw new NotFoundError('الحساب المفتوح');
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(`${table.label} مشغولة بحساب آخر`, 'TABLE_BUSY');
      throw err;
    }
    await this.ping(businessId, tabId);
    return this.tabView(businessId, tabId);
  }

  async clearRequest(user: AuthUser, businessId: string, tabId: string): Promise<DiningTab> {
    await this.guard(user, businessId, 'dining.serve');
    await this.db.update(diningTabs).set({ request: null, requestedAt: null }).where(and(eq(diningTabs.id, tabId), eq(diningTabs.businessId, businessId)));
    await this.ping(businessId, tabId);
    return this.tabView(businessId, tabId);
  }

  /** Closes a check without a sale: free while nothing reached the kitchen, a manager's call after. */
  async cancel(user: AuthUser, businessId: string, tabId: string): Promise<DiningTab> {
    const role = await this.guard(user, businessId, 'dining.serve');
    await this.db.transaction(async (tx) => {
      const tab = await this.lockOpen(businessId, tabId, tx);
      const items = await tx.select({ status: diningItems.status }).from(diningItems).where(eq(diningItems.tabId, tab.id));
      if (items.some((i) => i.status !== 'held' && i.status !== 'void') && !allows(role, 'dining.manage')) {
        throw new ForbiddenError('في الحساب أطباق وصلت للمطبخ؛ الإلغاء يحتاج المدير');
      }
      await tx.update(diningTabs).set({ status: 'cancelled', closedAt: new Date(), request: null }).where(eq(diningTabs.id, tab.id));
      await tx.update(diningItems).set({ status: 'void', voidReason: 'إلغاء الحساب' }).where(and(eq(diningItems.tabId, tab.id), inArray(diningItems.status, ['held', 'fired'])));
    });
    await this.ping(businessId, tabId);
    return this.tabView(businessId, tabId);
  }

  /**
   * Settles the check at the register: posts one POS sale (money, stock and journal entries the same
   * way as a counter sale) and closes the check. The sale id is reserved on the check first, so a
   * retry after a network drop finds the same sale instead of charging twice.
   */
  async settle(user: AuthUser, businessId: string, tabId: string, input: SettleTabInput): Promise<DiningTab> {
    await this.guard(user, businessId, 'dining.serve');
    const items = await this.db.select().from(diningItems).where(and(eq(diningItems.tabId, tabId), eq(diningItems.businessId, businessId)));
    const live = items.filter((i) => i.status !== 'void');
    if (!live.length) throw new ValidationError('الحساب فارغ');
    if (live.some((i) => i.status === 'held')) throw new ConflictError('في الحساب أطباق لم تُرسل للمطبخ بعد؛ أرسلها أو احذفها أولاً', 'TAB_HAS_HELD');
    const [shift] = await this.db
      .select({ id: posShifts.id })
      .from(posShifts)
      .where(and(eq(posShifts.businessId, businessId), eq(posShifts.registerId, input.registerId), eq(posShifts.status, 'open')));
    if (!shift) throw new ConflictError('لا وردية مفتوحة على هذا الكاشير. افتح وردية من تطبيق الكاشير أولاً', 'NO_OPEN_SHIFT');

    const [reserved] = await this.db
      .update(diningTabs)
      .set({ saleId: sql`coalesce(${diningTabs.saleId}, ${uuidv4()}::uuid)` })
      .where(and(eq(diningTabs.id, tabId), eq(diningTabs.businessId, businessId), eq(diningTabs.status, 'open')))
      .returning();
    if (!reserved) throw new NotFoundError('الحساب المفتوح');

    // One POS line per dish and price (options change the price of the same dish).
    const lines = new Map<string, { productId: string; qty: number; unitPrice: number; discount: number }>();
    for (const i of live) {
      const key = `${i.productId}:${i.unitPrice}`;
      const line = lines.get(key) ?? { productId: i.productId, qty: 0, unitPrice: i.unitPrice, discount: 0 };
      line.qty += i.qty;
      lines.set(key, line);
    }
    await this.pos.createSale(user, businessId, {
      id: reserved.saleId!,
      kind: 'sale',
      registerId: input.registerId,
      shiftId: shift.id,
      receiptNo: `${reserved.tableLabel}`.slice(0, 30),
      soldAt: new Date().toISOString(),
      partyId: input.partyId,
      rate: input.rate,
      lines: [...lines.values()],
      discount: input.discount,
      payments: input.payments,
      note: `حساب ${reserved.tableLabel} · ${reserved.guests} أشخاص`,
    });
    await this.db
      .update(diningTabs)
      .set({ status: 'closed', closedAt: new Date(), request: null, requestedAt: null })
      .where(and(eq(diningTabs.id, tabId), eq(diningTabs.status, 'open')));
    await this.db.update(diningItems).set({ status: 'served', servedAt: new Date() }).where(and(eq(diningItems.tabId, tabId), inArray(diningItems.status, ['fired', 'ready'])));
    await this.ping(businessId, tabId);
    return this.tabView(businessId, tabId);
  }

  // ── Kitchen display ──

  /** Fired dishes of a station grouped into tickets (one per check and send), oldest first; plus recently bumped ones for recall. */
  async kds(user: AuthUser, businessId: string, station?: string): Promise<{ active: KdsTicket[]; recent: KdsTicket[] }> {
    await this.guard(user, businessId, 'dining.kitchen');
    const since = new Date(Date.now() - RECALL_MINUTES * 60_000);
    const rows = await this.db
      .select({ item: diningItems, tableLabel: diningTabs.tableLabel, tabStatus: diningTabs.status, addedBy: users.name })
      .from(diningItems)
      .innerJoin(diningTabs, eq(diningTabs.id, diningItems.tabId))
      .leftJoin(users, eq(users.id, diningItems.addedById))
      .where(
        and(
          eq(diningItems.businessId, businessId),
          station ? eq(diningItems.station, station) : undefined,
          or(eq(diningItems.status, 'fired'), and(eq(diningItems.status, 'ready'), gte(diningItems.readyAt, since))),
        ),
      )
      .orderBy(asc(diningItems.firedAt), asc(diningItems.id));
    const group = (status: DiningItemStatus) => {
      const tickets = new Map<string, KdsTicket>();
      for (const r of rows.filter((x) => x.item.status === status)) {
        const firedAt = r.item.firedAt!.toISOString();
        const key = `${r.item.tabId}|${firedAt}`;
        const t = tickets.get(key) ?? { tabId: r.item.tabId, tableLabel: r.tableLabel, course: r.item.course as DiningCourse, firedAt, items: [] };
        t.items.push(toItem(r.item, r.addedBy));
        tickets.set(key, t);
      }
      return [...tickets.values()];
    };
    return { active: group('fired'), recent: group('ready').reverse() };
  }

  async bump(user: AuthUser, businessId: string, input: BumpInput): Promise<void> {
    await this.guard(user, businessId, 'dining.kitchen');
    const from: DiningItemStatus = input.status === 'ready' ? 'fired' : 'ready';
    const changed = await this.db
      .update(diningItems)
      .set(input.status === 'ready' ? { status: 'ready', readyAt: new Date() } : { status: 'fired', readyAt: null })
      .where(and(eq(diningItems.businessId, businessId), inArray(diningItems.id, input.itemIds), eq(diningItems.status, from)))
      .returning({ tabId: diningItems.tabId, name: diningItems.name });
    if (!changed.length) return;
    await this.ping(businessId);
    if (input.status === 'ready') await this.tellWaiters(businessId, [...new Set(changed.map((c) => c.tabId))]);
  }

  // ── The table's QR page (public) ──

  async tableMenu(code: string): Promise<TableMenu> {
    const { business, table, settings } = await this.byCode(code);
    const [open] = await this.db.select().from(diningTabs).where(and(eq(diningTabs.businessId, business.id), eq(diningTabs.tableId, table.id), eq(diningTabs.status, 'open')));
    const items = open ? await this.db.select().from(diningItems).where(and(eq(diningItems.tabId, open.id), sql`${diningItems.status} <> 'void'`)).orderBy(asc(diningItems.id)) : [];
    return {
      business: { id: business.id, name: business.name, slug: business.slug, logoUrl: business.logoUrl },
      table: { label: table.label },
      qrOrdering: settings.qrOrdering,
      ordered: items.map((i) => ({ name: i.name, qty: i.qty, status: i.status, unitPrice: i.unitPrice })),
      total: tabTotal(items),
      request: open?.request ?? null,
    };
  }

  async guestOrder(code: string, input: GuestOrderInput): Promise<TableMenu> {
    const { business, table, settings } = await this.byCode(code);
    if (!settings.qrOrdering) throw new ForbiddenError('الطلب من الطاولة غير مفعّل في هذا المطعم؛ اطلب النادل');
    const quota = `dining:guest:${business.id}:${table.id}`;
    const count = await this.redis.incr(quota);
    if (count === 1) await this.redis.expire(quota, GUEST_WINDOW_SECONDS);
    if (count > GUEST_ORDERS_PER_WINDOW) throw new RateLimitedError(Math.max(await this.redis.ttl(quota), 1));

    const tabId = await this.openOrGet(business.id, table, { guests: 1, waiterId: null });
    await this.insertItems(business.id, tabId, input.items.map((i) => ({ ...i, course: 1 as const })), 'guest', null);
    await this.ping(business.id, tabId);
    await this.notifyStaff(business.id, 'dining.serve', { type: 'dining.guest_order', title: `طلب جديد من ${tableTitle(table.label)}`, body: 'وصل الطلب للمطبخ مباشرة من QR الطاولة', data: { businessId: business.id, tabId } });
    return this.tableMenu(code);
  }

  async guestRequest(code: string, kind: DiningRequest): Promise<TableMenu> {
    const { business, table } = await this.byCode(code);
    const quota = `dining:request:${business.id}:${table.id}`;
    if ((await this.redis.set(quota, '1', 'EX', 30, 'NX')) !== 'OK') return this.tableMenu(code); // one call per 30s is enough
    const tabId = await this.openOrGet(business.id, table, { guests: 1, waiterId: null });
    await this.db.update(diningTabs).set({ request: kind, requestedAt: new Date() }).where(eq(diningTabs.id, tabId));
    await this.ping(business.id, tabId);
    await this.notifyStaff(business.id, 'dining.serve', { type: 'dining.request', title: `${tableTitle(table.label)} ${DINING_REQUEST_LABEL[kind]}`, body: 'من QR الطاولة', data: { businessId: business.id, tabId } });
    return this.tableMenu(code);
  }

  // ── Internals ──

  private async guard(user: AuthUser, businessId: string, permission: BusinessPermission) {
    const role = await this.access.require(user, businessId, permission);
    await this.plans.assertService(businessId, 'dine_in');
    return role;
  }

  private async layoutOf(layoutId: string): Promise<SeatingLayout | null> {
    const [row] = await this.db.select({ layout: venueLayouts.layout }).from(venueLayouts).where(eq(venueLayouts.id, layoutId));
    return row?.layout ?? null;
  }

  private async tableOf(businessId: string, tableId: string) {
    const settings = await this.settings(businessId);
    const layout = settings.layoutId ? await this.layoutOf(settings.layoutId) : null;
    if (!layout) throw new ConflictError('اختر مخطط صالة المطعم أولاً من إعدادات الصالة', 'NO_FLOOR');
    const table = floorTables(layout).find((t) => t.id === tableId);
    if (!table) throw new NotFoundError('الطاولة');
    return table;
  }

  /** Codes for the floor's tables, issuing any that are missing. */
  private async codes(businessId: string, tableIds: string[]): Promise<Map<string, string>> {
    if (!tableIds.length) return new Map();
    const rows = await this.db.select().from(diningTableCodes).where(and(eq(diningTableCodes.businessId, businessId), inArray(diningTableCodes.tableId, tableIds)));
    const missing = tableIds.filter((id) => !rows.some((r) => r.tableId === id));
    if (missing.length) {
      await this.db.insert(diningTableCodes).values(missing.map((tableId) => ({ code: newCode(), businessId, tableId }))).onConflictDoNothing();
      return this.codes(businessId, tableIds);
    }
    return new Map(rows.map((r) => [r.tableId, r.code]));
  }

  private async byCode(code: string) {
    const [row] = await this.db
      .select({ code: diningTableCodes, business: { id: businesses.id, name: businesses.name, slug: businesses.slug, logoUrl: businesses.logoUrl, status: businesses.status } })
      .from(diningTableCodes)
      .innerJoin(businesses, eq(businesses.id, diningTableCodes.businessId))
      .where(eq(diningTableCodes.code, code));
    if (!row || row.business.status !== 'active') throw new NotFoundError('الطاولة');
    if (!(await this.plans.services(row.business.id)).includes('dine_in')) throw new NotFoundError('الطاولة');
    const settings = await this.settings(row.business.id);
    const layout = settings.layoutId ? await this.layoutOf(settings.layoutId) : null;
    const table = layout ? floorTables(layout).find((t) => t.id === row.code.tableId) : undefined;
    if (!table) throw new NotFoundError('الطاولة');
    return { business: row.business, table, settings };
  }

  /** The open check of a table, opened now if there is none (the partial unique index settles races). */
  private async openOrGet(businessId: string, table: { id: string; label: string }, init: { guests: number; waiterId: string | null }): Promise<string> {
    await this.db
      .insert(diningTabs)
      .values({ businessId, tableId: table.id, tableLabel: table.label, guests: init.guests, waiterId: init.waiterId })
      .onConflictDoNothing();
    const [tab] = await this.db.select({ id: diningTabs.id }).from(diningTabs).where(and(eq(diningTabs.businessId, businessId), eq(diningTabs.tableId, table.id), eq(diningTabs.status, 'open')));
    return tab!.id;
  }

  private async lockOpen(businessId: string, tabId: string, tx: DbExecutor): Promise<TabRow> {
    const [tab] = await tx.select().from(diningTabs).where(and(eq(diningTabs.id, tabId), eq(diningTabs.businessId, businessId))).for('update');
    if (!tab) throw new NotFoundError('الحساب');
    if (tab.status !== 'open') throw new ConflictError('الحساب مُغلق', 'TAB_CLOSED');
    return tab;
  }

  /** Prices dishes on the server and routes each to its station; the current course goes straight to the kitchen. */
  private async insertItems(businessId: string, tabId: string, lines: DiningLineInput[], source: DiningSource, addedById: string | null): Promise<void> {
    const settings = await this.settings(businessId);
    await this.db.transaction(async (tx) => {
      const tab = await this.lockOpen(businessId, tabId, tx);
      const ids = [...new Set(lines.map((l) => l.productId))];
      const menu = await tx
        .select({ id: products.id, name: products.name, price: products.price, section: products.section, options: products.options, isAvailable: products.isAvailable })
        .from(products)
        .where(and(eq(products.businessId, businessId), inArray(products.id, ids), isNull(products.deletedAt)));
      const byId = new Map(menu.map((p) => [p.id, p]));
      const now = new Date();
      const rows = lines.map((l) => {
        const p = byId.get(l.productId);
        if (!p) throw new NotFoundError('الصنف');
        if (!p.isAvailable) throw new ConflictError(`«${p.name}» غير متوفر الآن`, 'UNAVAILABLE');
        const priced = priceLine(p.price, p.options, l.choices);
        if (!priced.ok) throw new ValidationError(`«${p.name}»: ${optionErrorMessage(priced.error)}`);
        const fire = l.course <= tab.currentCourse;
        return {
          tabId: tab.id,
          businessId,
          productId: p.id,
          name: p.name,
          unitPrice: priced.unitPrice,
          qty: l.qty,
          options: priced.options,
          note: l.note || null,
          course: l.course,
          station: stationFor(p.section, settings.routes, settings.stations),
          status: (fire ? 'fired' : 'held') as DiningItemStatus,
          firedAt: fire ? now : null,
          source,
          addedById,
        };
      });
      await tx.insert(diningItems).values(rows);
    });
  }

  private async summaries(businessId: string, where: ReturnType<typeof and>): Promise<DiningTabSummary[]> {
    const tabs = await this.db
      .select({ tab: diningTabs, waiterName: users.name })
      .from(diningTabs)
      .leftJoin(users, eq(users.id, diningTabs.waiterId))
      .where(where)
      .orderBy(asc(diningTabs.openedAt));
    if (!tabs.length) return [];
    const items = await this.db
      .select({ tabId: diningItems.tabId, status: diningItems.status, unitPrice: diningItems.unitPrice, qty: diningItems.qty })
      .from(diningItems)
      .where(and(eq(diningItems.businessId, businessId), inArray(diningItems.tabId, tabs.map((t) => t.tab.id))));
    const byTab = Map.groupBy(items, (i) => i.tabId);
    return tabs.map(({ tab, waiterName }) => toSummary(tab, waiterName, byTab.get(tab.id) ?? []));
  }

  private async tabView(businessId: string, tabId: string): Promise<DiningTab> {
    const [summary] = await this.summaries(businessId, and(eq(diningTabs.id, tabId), eq(diningTabs.businessId, businessId)));
    if (!summary) throw new NotFoundError('الحساب');
    const [tab] = await this.db.select({ closedAt: diningTabs.closedAt, saleId: diningTabs.saleId }).from(diningTabs).where(eq(diningTabs.id, tabId));
    const rows = await this.db
      .select({ item: diningItems, addedBy: users.name })
      .from(diningItems)
      .leftJoin(users, eq(users.id, diningItems.addedById))
      .where(eq(diningItems.tabId, tabId))
      .orderBy(asc(diningItems.course), asc(diningItems.id));
    const [sale] = tab!.saleId ? await this.db.select({ number: posSales.number }).from(posSales).where(eq(posSales.id, tab!.saleId)) : [];
    return {
      ...summary,
      items: rows.map((r) => toItem(r.item, r.addedBy)),
      closedAt: tab!.closedAt?.toISOString() ?? null,
      saleId: sale ? tab!.saleId : null,
      saleNumber: sale?.number ?? null,
    };
  }

  private async staff(businessId: string, permission: BusinessPermission): Promise<string[]> {
    const roles = BUSINESS_PERMISSIONS[permission] as readonly string[];
    const rows = await this.db.select({ userId: businessMembers.userId, role: businessMembers.role }).from(businessMembers).where(eq(businessMembers.businessId, businessId));
    return rows.filter((r) => roles.includes(r.role)).map((r) => r.userId);
  }

  /** Live refresh for every screen of the restaurant (floor, checks, kitchen). */
  private async ping(businessId: string, tabId?: string): Promise<void> {
    const ids = await this.staff(businessId, 'dining.kitchen');
    await this.realtime.publish(ids, { type: 'dining.changed', data: { businessId, ...(tabId && { tabId }) } }).catch(() => undefined);
  }

  private async notifyStaff(businessId: string, permission: BusinessPermission, n: { type: string; title: string; body: string; data: Record<string, unknown> }): Promise<void> {
    const ids = await this.staff(businessId, permission);
    await this.notifications.notify(ids.map((userId) => ({ userId, ...n })));
  }

  /** «طعام جاهز» to the waiter who opened each check (or every waiter for guest checks). */
  private async tellWaiters(businessId: string, tabIds: string[]): Promise<void> {
    const tabs = await this.db.select({ id: diningTabs.id, label: diningTabs.tableLabel, waiterId: diningTabs.waiterId }).from(diningTabs).where(inArray(diningTabs.id, tabIds));
    const everyone = tabs.some((t) => !t.waiterId) ? await this.staff(businessId, 'dining.serve') : [];
    await this.notifications.notify(
      tabs.flatMap((t) => (t.waiterId ? [t.waiterId] : everyone).map((userId) => ({ userId, type: 'dining.ready', title: `طعام جاهز · ${tableTitle(t.label)}`, body: 'جاهز للتقديم من المطبخ', data: { businessId, tabId: t.id } }))),
    );
  }
}

function newCode(): string {
  return randomBytes(18).toString('base64url');
}

function allows(role: string, permission: BusinessPermission): boolean {
  return role === 'admin' || (BUSINESS_PERMISSIONS[permission] as readonly string[]).includes(role);
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}

function toItem(r: ItemRow, addedBy: string | null): DiningItem {
  return {
    id: r.id,
    productId: r.productId,
    name: r.name,
    unitPrice: r.unitPrice,
    qty: r.qty,
    options: r.options,
    note: r.note,
    course: r.course as DiningCourse,
    station: r.station,
    status: r.status,
    source: r.source,
    addedBy: r.source === 'guest' ? 'الزبون (QR)' : addedBy,
    createdAt: r.createdAt.toISOString(),
    firedAt: r.firedAt?.toISOString() ?? null,
    readyAt: r.readyAt?.toISOString() ?? null,
    servedAt: r.servedAt?.toISOString() ?? null,
    voidReason: r.voidReason,
  };
}

function toSummary(tab: TabRow, waiterName: string | null, items: { status: DiningItemStatus; unitPrice: number; qty: number }[]): DiningTabSummary {
  const counts = Object.fromEntries(DINING_ITEM_STATUSES.map((s) => [s, 0])) as Record<DiningItemStatus, number>;
  for (const i of items) counts[i.status] += 1;
  return {
    id: tab.id,
    tableId: tab.tableId,
    tableLabel: tab.tableLabel,
    status: tab.status,
    guests: tab.guests,
    waiterName,
    openedAt: tab.openedAt.toISOString(),
    currentCourse: tab.currentCourse as DiningCourse,
    request: tab.request,
    requestedAt: tab.requestedAt?.toISOString() ?? null,
    total: tabTotal(items),
    counts,
  };
}
