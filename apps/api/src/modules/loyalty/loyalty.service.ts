import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type AdminLoyaltyStats,
  DEFAULT_LOYALTY_SETTINGS,
  type LoyaltyOverview,
  type LoyaltySettings,
  type PlusSubscribeInput,
  type PointKind,
  pointsFor,
  pointsValue,
  type RedeemPointsInput,
} from '@dari/contracts';
import { dayAndClock, money, number } from '@dari/contracts/i18n';
import { and, desc, eq, gt, gte, lt, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppError, ConflictError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor, type Transaction } from '../../infrastructure/database/database.module';
import { loyaltyAccounts, orders, pointEntries, walletAccounts, walletEntries, walletTxs } from '../../infrastructure/database/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../platform/settings.service';
import { LedgerService } from '../wallet/ledger.service';

export const LOYALTY_SETTINGS_KEY = 'loyalty';
const HISTORY = 30;

/**
 * Points on every completed purchase, and «داري بلس» (docs/DELIVERY.md). Wallet accounts are always
 * locked before the loyalty row, here and where an order completes, so the two never wait for each other.
 */
@Injectable()
export class LoyaltyService {
  private readonly logger = new Logger(LoyaltyService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly settings: SettingsService,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
  ) {}

  terms(): Promise<LoyaltySettings> {
    return this.settings.get(LOYALTY_SETTINGS_KEY, DEFAULT_LOYALTY_SETTINGS);
  }

  saveTerms(staff: AuthUser, value: LoyaltySettings): Promise<LoyaltySettings> {
    return this.settings.set(LOYALTY_SETTINGS_KEY, value, staff.id);
  }

  /** What a subscriber gets, or null. Whoever paid keeps it to the end, even after sales stop. */
  async plusOf(db: DbExecutor, userId: string | null): Promise<LoyaltySettings['plus'] | null> {
    if (!userId) return null;
    const [row] = await db.select({ id: loyaltyAccounts.userId }).from(loyaltyAccounts).where(and(eq(loyaltyAccounts.userId, userId), gt(loyaltyAccounts.plusUntil, sql`now()`)));
    return row ? (await this.terms()).plus : null;
  }

  /** Points for a completed purchase, once. Runs inside the transaction that completes it. */
  async earn(tx: DbExecutor, userId: string, kind: Exclude<PointKind, 'redeem'>, what: { id: string; label: string }, amount: number): Promise<void> {
    const s = await this.terms();
    if (!s.points.enabled) return;
    const points = pointsFor(amount, s, (await this.plusOf(tx, userId)) !== null);
    if (points <= 0) return;
    const [entry] = await tx.insert(pointEntries).values({ userId, points, kind, key: `${kind}:${what.id}`, memo: what.label }).onConflictDoNothing().returning({ id: pointEntries.id });
    if (!entry) return;
    await tx
      .insert(loyaltyAccounts)
      .values({ userId, points })
      .onConflictDoUpdate({ target: loyaltyAccounts.userId, set: { points: sql`${loyaltyAccounts.points} + ${points}`, updatedAt: new Date() } });
  }

  async overview(user: AuthUser): Promise<LoyaltyOverview> {
    const [settings, [account], history, { balance }] = await Promise.all([
      this.terms(),
      this.db.select().from(loyaltyAccounts).where(eq(loyaltyAccounts.userId, user.id)),
      this.db.select().from(pointEntries).where(eq(pointEntries.userId, user.id)).orderBy(desc(pointEntries.id)).limit(HISTORY),
      this.ledger.balance(this.db, { user: user.id }),
    ]);
    const live = account?.plusUntil && account.plusUntil > new Date() ? account : null;
    const [saved] = live
      ? await this.db
          .select({ total: sql<number>`coalesce(sum(${orders.deliveryCost} - ${orders.deliveryFee} - ${orders.deliveryShopShare}), 0)::float8` })
          .from(orders)
          .where(and(eq(orders.customerId, user.id), eq(orders.deliveryOffer, 'plus'), eq(orders.status, 'delivered'), gte(orders.createdAt, live.plusSince!)))
      : [];
    const points = account?.points ?? 0;
    return {
      settings,
      points,
      value: pointsValue(points, settings),
      plus: { until: live?.plusUntil?.toISOString() ?? null, autoRenew: live?.plusAutoRenew ?? false, saved: saved?.total ?? 0 },
      walletBalance: balance,
      history: history.map((e) => ({ id: e.id, kind: e.kind, points: e.points, memo: e.memo, createdAt: e.createdAt.toISOString() })),
    };
  }

  /** Changes points to wallet balance. Dari's marketing account pays. */
  async redeem(user: AuthUser, { points, key }: RedeemPointsInput): Promise<LoyaltyOverview> {
    const s = await this.terms();
    if (!s.points.enabled) throw new ConflictError('النقاط متوقفة حالياً', 'LOYALTY_OFF');
    if (points < s.points.minRedeem) throw new ConflictError(`أقل عدد للتحويل ${number(s.points.minRedeem)} نقطة`, 'MIN_POINTS');
    const amount = pointsValue(points, s);
    await this.db.transaction(async (tx) => {
      const done = await this.ledger.post(tx, {
        kind: 'adjustment',
        key: `points:${user.id}:${key}`,
        createdById: user.id,
        memo: 'تحويل نقاط داري',
        lines: [
          { account: { system: 'marketing' }, amount: -amount },
          { account: { user: user.id }, amount, memo: `تحويل ${number(points)} نقطة إلى رصيد` },
        ],
      });
      if (!done.posted) return;
      const [left] = await tx
        .update(loyaltyAccounts)
        .set({ points: sql`${loyaltyAccounts.points} - ${points}` })
        .where(and(eq(loyaltyAccounts.userId, user.id), gte(loyaltyAccounts.points, points)))
        .returning({ points: loyaltyAccounts.points });
      if (!left) throw new ConflictError('نقاطك لا تكفي', 'NOT_ENOUGH_POINTS');
      await tx.insert(pointEntries).values({ userId: user.id, points: -points, kind: 'redeem', key: `redeem:${done.txId}`, memo: money(amount) });
    });
    return this.overview(user);
  }

  // ── «داري بلس» ───────────────────────────────────────────────────────────────────────────────

  async subscribe(user: AuthUser, { key, autoRenew }: PlusSubscribeInput): Promise<LoyaltyOverview> {
    const s = await this.terms();
    if (!s.plus.enabled) throw new ConflictError('الاشتراك غير متاح حالياً', 'PLUS_OFF');
    await this.db.transaction((tx) => this.charge(tx, user.id, s.plus, `plus:${user.id}:${key}`, autoRenew));
    return this.overview(user);
  }

  async setAutoRenew(user: AuthUser, autoRenew: boolean): Promise<LoyaltyOverview> {
    await this.db.update(loyaltyAccounts).set({ plusAutoRenew: autoRenew }).where(and(eq(loyaltyAccounts.userId, user.id), gt(loyaltyAccounts.plusUntil, sql`now()`)));
    return this.overview(user);
  }

  /** Takes the price from the wallet and adds a period after what is left of the current one. */
  private async charge(tx: Transaction, userId: string, plus: LoyaltySettings['plus'], key: string, autoRenew: boolean): Promise<void> {
    try {
      const done = await this.ledger.post(tx, {
        kind: 'subscription',
        key,
        createdById: userId,
        memo: 'داري بلس',
        lines: [
          { account: { user: userId }, amount: -plus.price, memo: `اشتراك داري بلس · ${number(plus.days)} يوماً` },
          { account: { system: 'revenue' }, amount: plus.price },
        ],
      });
      if (!done.posted) return;
    } catch (e) {
      if (!(e instanceof AppError) || e.code !== 'INSUFFICIENT_BALANCE') throw e;
      const { balance } = await this.ledger.balance(tx, { user: userId });
      throw new ConflictError(`رصيد محفظتك ${money(balance)} والاشتراك ${money(plus.price)}. اشحن محفظتك أولاً.`, 'INSUFFICIENT_BALANCE');
    }
    const period = sql`make_interval(days => ${plus.days})`;
    await tx
      .insert(loyaltyAccounts)
      .values({ userId, plusSince: sql`now()`, plusUntil: sql`now() + ${period}`, plusAutoRenew: autoRenew })
      .onConflictDoUpdate({
        target: loyaltyAccounts.userId,
        set: {
          plusSince: sql`case when ${loyaltyAccounts.plusUntil} > now() then ${loyaltyAccounts.plusSince} else now() end`,
          plusUntil: sql`greatest(${loyaltyAccounts.plusUntil}, now()) + ${period}`,
          plusAutoRenew: autoRenew,
          updatedAt: new Date(),
        },
      });
  }

  /** Renews what is about to end, for whoever asked for it. The worker calls this every hour. */
  async renewDue(): Promise<void> {
    const due = await this.db
      .select({ userId: loyaltyAccounts.userId, until: loyaltyAccounts.plusUntil })
      .from(loyaltyAccounts)
      .where(and(eq(loyaltyAccounts.plusAutoRenew, true), lt(loyaltyAccounts.plusUntil, sql`now() + interval '90 minutes'`)))
      .limit(200);
    if (!due.length) return;
    const { plus } = await this.terms();
    for (const { userId, until } of due) {
      let note = { type: 'loyalty.renewed', title: 'تجدّد داري بلس', body: `سُحب ${money(plus.price)} من محفظتك. التوصيل المجاني مستمر.` };
      try {
        if (!plus.enabled) throw new ConflictError('الاشتراك غير متاح حالياً', 'PLUS_OFF');
        await this.db.transaction((tx) => this.charge(tx, userId, plus, `plus:${userId}:renew:${until!.toISOString()}`, true));
      } catch (e) {
        if (!(e instanceof AppError)) {
          this.logger.error({ err: e, userId }, 'subscription renewal failed');
          continue;
        }
        await this.db.update(loyaltyAccounts).set({ plusAutoRenew: false }).where(eq(loyaltyAccounts.userId, userId));
        note = { type: 'loyalty.ended', title: 'لم يتجدّد داري بلس', body: `${e.message} ينتهي اشتراكك ${dayAndClock(until!)}.` };
      }
      await this.notifications.notify([{ userId, ...note, data: { href: '/account/rewards' } }]);
    }
  }

  async stats(): Promise<AdminLoyaltyStats> {
    const month = sql`now() - interval '30 days'`;
    const moved = (key: string, account: 'revenue' | 'marketing') =>
      this.db
        .select({ total: sql<number>`coalesce(sum(${walletEntries.amount}), 0)::float8` })
        .from(walletEntries)
        .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
        .innerJoin(walletAccounts, eq(walletAccounts.id, walletEntries.accountId))
        .where(and(sql`${walletTxs.key} like ${`${key}:%`}`, eq(walletAccounts.systemCode, account), gte(walletTxs.createdAt, month)));
    const [[people], [deliveries], [income], [redeemed]] = await Promise.all([
      this.db
        .select({
          subscribers: sql<number>`count(*) filter (where ${loyaltyAccounts.plusUntil} > now())::int`,
          renewing: sql<number>`count(*) filter (where ${loyaltyAccounts.plusUntil} > now() and ${loyaltyAccounts.plusAutoRenew})::int`,
          pointsHeld: sql<number>`coalesce(sum(${loyaltyAccounts.points}), 0)::float8`,
        })
        .from(loyaltyAccounts),
      this.db
        .select({ n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${orders.deliveryCost} - ${orders.deliveryFee} - ${orders.deliveryShopShare}), 0)::float8` })
        .from(orders)
        .where(and(eq(orders.deliveryOffer, 'plus'), eq(orders.status, 'delivered'), gte(orders.createdAt, month))),
      moved('plus', 'revenue'),
      moved('points', 'marketing'),
    ]);
    return { ...people!, plusIncome: income!.total, plusDeliveries: deliveries!.n, plusCost: deliveries!.cost, redeemed: Math.max(0, -redeemed!.total) };
  }
}
