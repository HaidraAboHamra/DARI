import { Inject, Injectable } from '@nestjs/common';
import {
  type AdminWalletSummary,
  type CashInInput,
  type CashInPoint,
  type CashInPointInput,
  type CreateTopupInput,
  DEFAULT_WALLET_SETTINGS,
  maskName,
  type Page,
  TOPUP_CHANNEL_LABEL,
  TOPUP_CHANNELS,
  type TopupRequest,
  type TopupStatus,
  type WalletAdjustInput,
  type WalletEntry,
  type WalletLookup,
  type WalletMoveResult,
  type WalletOverview,
  type WalletSettings,
  type WalletTransferInput,
} from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { and, desc, eq, gte, inArray, lt, sql, sum } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { decodeCursor, toPage } from '../../common/pagination/cursor';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { isUniqueViolation } from '../../infrastructure/database/pg-errors';
import { cashInPoints, topupRequests, users, walletAccounts, walletEntries, walletTxs } from '../../infrastructure/database/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';
import { SettingsService } from '../platform/settings.service';
import { LedgerService } from './ledger.service';

export const WALLET_SETTINGS_KEY = 'wallet';
const MAX_PENDING_TOPUPS = 3;

type TopupRow = typeof topupRequests.$inferSelect;
const topupDto = (r: TopupRow, user?: { id: string; name: string | null; phone: string }): TopupRequest => ({
  id: r.id,
  channel: r.channel,
  amount: r.amount,
  reference: r.reference,
  status: r.status,
  note: r.note,
  createdAt: r.createdAt.toISOString(),
  reviewedAt: r.reviewedAt?.toISOString() ?? null,
  ...(user && { user }),
});

/** Start of today in Damascus, for daily limits. */
function startOfDay(): Date {
  const local = new Date(Date.now() + 3 * 3_600_000);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - 3 * 3_600_000);
}

/**
 * Dari Pay for people (docs/SUPER_APP.md §1): balance and history, top-up by mobile-money
 * transfer (checked by finance), person-to-person transfers, and cash-in at agents and drivers.
 */
@Injectable()
export class WalletService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  walletSettings(): Promise<WalletSettings> {
    return this.settings.get(WALLET_SETTINGS_KEY, DEFAULT_WALLET_SETTINGS);
  }

  saveSettings(staff: AuthUser, value: WalletSettings): Promise<WalletSettings> {
    return this.settings.set(WALLET_SETTINGS_KEY, value, staff.id);
  }

  async overview(user: AuthUser): Promise<WalletOverview> {
    const [{ balance, creditLimit }, page, topups, settings, [point]] = await Promise.all([
      this.ledger.balance(this.db, { user: user.id }),
      this.entries(user, undefined, 20),
      this.db.select().from(topupRequests).where(eq(topupRequests.userId, user.id)).orderBy(desc(topupRequests.id)).limit(5),
      this.walletSettings(),
      this.db.select().from(cashInPoints).where(and(eq(cashInPoints.userId, user.id), eq(cashInPoints.active, true))),
    ]);
    return {
      balance,
      creditLimit,
      entries: page.items,
      topups: topups.map((t) => topupDto(t)),
      channels: TOPUP_CHANNELS.filter((c) => settings.channels[c].enabled).map((c) => ({ channel: c, account: settings.channels[c].account, holder: settings.channels[c].holder })),
      minTopup: settings.minTopup,
      maxTopup: settings.maxTopup,
      cashIn: point ? { kind: point.kind, label: point.label } : null,
    };
  }

  async entries(user: AuthUser, cursor: string | undefined, limit = 30): Promise<Page<WalletEntry>> {
    const [account] = await this.db
      .select({ id: walletAccounts.id })
      .from(walletAccounts)
      .where(and(eq(walletAccounts.ownerType, 'user'), eq(walletAccounts.ownerId, user.id)));
    if (!account) return { items: [], nextCursor: null };
    const after = decodeCursor<[string]>(cursor, 1)?.[0];
    const rows = await this.db
      .select({ e: walletEntries, kind: walletTxs.kind })
      .from(walletEntries)
      .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
      .where(and(eq(walletEntries.accountId, account.id), after ? lt(walletEntries.id, after) : undefined))
      .orderBy(desc(walletEntries.id))
      .limit(limit + 1);
    return toPage(
      rows,
      limit,
      ({ e, kind }) => ({ id: e.id, txId: e.txId, kind, amount: e.amount, balanceAfter: e.balanceAfter, memo: e.memo, createdAt: e.createdAt.toISOString() }),
      ({ e }) => [e.id],
    );
  }

  // ── Top-up by transfer ──────────────────────────────────────────────────────────────────────

  async requestTopup(user: AuthUser, input: CreateTopupInput): Promise<TopupRequest> {
    const settings = await this.walletSettings();
    if (!settings.channels[input.channel].enabled) throw new ValidationError(`الشحن عبر ${TOPUP_CHANNEL_LABEL[input.channel]} غير متاح حالياً`);
    if (input.amount < settings.minTopup || input.amount > settings.maxTopup) {
      throw new ValidationError(`المبلغ بين ${money(settings.minTopup)} و${money(settings.maxTopup)}`);
    }
    const [{ pending }] = (await this.db
      .select({ pending: sql<number>`count(*)::int` })
      .from(topupRequests)
      .where(and(eq(topupRequests.userId, user.id), eq(topupRequests.status, 'pending')))) as [{ pending: number }];
    if (pending >= MAX_PENDING_TOPUPS) throw new ConflictError('لديك طلبات شحن قيد المراجعة؛ انتظر حتى نراجعها', 'TOO_MANY_PENDING');
    try {
      const [row] = await this.db.insert(topupRequests).values({ userId: user.id, channel: input.channel, amount: input.amount, reference: input.reference }).returning();
      return topupDto(row!);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError('رقم العملية هذا مستخدم في طلب سابق', 'TOPUP_DUPLICATE');
      throw err;
    }
  }

  async topups(q: { status?: TopupStatus }): Promise<TopupRequest[]> {
    const rows = await this.db
      .select({ t: topupRequests, u: { id: users.id, name: users.name, phone: users.phone } })
      .from(topupRequests)
      .innerJoin(users, eq(users.id, topupRequests.userId))
      .where(q.status ? eq(topupRequests.status, q.status) : undefined)
      .orderBy(q.status === 'pending' ? topupRequests.id : desc(topupRequests.id))
      .limit(200);
    return rows.map(({ t, u }) => topupDto(t, u));
  }

  async approveTopup(staff: AuthUser, id: string): Promise<TopupRequest> {
    const row = await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(topupRequests).where(eq(topupRequests.id, id)).for('update');
      if (!t) throw new NotFoundError('طلب الشحن');
      if (t.status !== 'pending') throw new ConflictError('تمت مراجعة هذا الطلب سابقاً', 'ALREADY_REVIEWED');
      const posted = await this.ledger.post(tx, {
        kind: 'topup_transfer',
        key: `topup:${t.id}`,
        ref: `topup:${t.id}`,
        createdById: staff.id,
        lines: [
          { account: { system: 'cash_in' }, amount: -t.amount, memo: `${TOPUP_CHANNEL_LABEL[t.channel]} ${t.reference}` },
          { account: { user: t.userId }, amount: t.amount, memo: `شحن عبر ${TOPUP_CHANNEL_LABEL[t.channel]}` },
        ],
      });
      const [done] = await tx
        .update(topupRequests)
        .set({ status: 'approved', reviewedById: staff.id, reviewedAt: new Date(), txId: posted.txId })
        .where(eq(topupRequests.id, id))
        .returning();
      await this.audit.record(tx, { actorId: staff.id, action: 'wallet.topup.approved', entityType: 'topup', entityId: id, changes: { amount: t.amount, channel: t.channel } });
      await this.notifications.notify([{ userId: t.userId, type: 'wallet.topup', title: 'تم شحن محفظتك', body: `أُضيف ${money(t.amount)} إلى رصيدك في داري.`, data: { href: '/wallet' } }], tx);
      return done!;
    });
    return topupDto(row);
  }

  async rejectTopup(staff: AuthUser, id: string, reason: string): Promise<TopupRequest> {
    const [row] = await this.db
      .update(topupRequests)
      .set({ status: 'rejected', note: reason, reviewedById: staff.id, reviewedAt: new Date() })
      .where(and(eq(topupRequests.id, id), eq(topupRequests.status, 'pending')))
      .returning();
    if (!row) throw new ConflictError('الطلب غير موجود أو تمت مراجعته', 'ALREADY_REVIEWED');
    await this.audit.record(this.db, { actorId: staff.id, action: 'wallet.topup.rejected', entityType: 'topup', entityId: id, changes: { reason } });
    await this.notifications.notify([{ userId: row.userId, type: 'wallet.topup', title: 'لم يُقبل طلب الشحن', body: `${money(row.amount)}: ${reason}`, data: { href: '/wallet' } }]);
    return topupDto(row);
  }

  // ── Person to person, cash-in ───────────────────────────────────────────────────────────────

  private async recipient(phone: string, self: string): Promise<{ id: string; name: string | null }> {
    const [u] = await this.db.select({ id: users.id, name: users.name, deletedAt: users.deletedAt }).from(users).where(eq(users.phone, phone));
    if (!u || u.deletedAt) throw new NotFoundError('حساب بهذا الرقم');
    if (u.id === self) throw new ValidationError('لا يمكنك التحويل لنفسك');
    return u;
  }

  async lookup(user: AuthUser, phone: string): Promise<WalletLookup> {
    return { name: maskName((await this.recipient(phone, user.id)).name) };
  }

  /** Sum of today's outgoing lines of `kind` from this user's wallet. */
  private async sentToday(userId: string, kind: 'transfer' | 'cash_in'): Promise<number> {
    const [row] = await this.db
      .select({ total: sum(walletEntries.amount) })
      .from(walletEntries)
      .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
      .innerJoin(walletAccounts, eq(walletAccounts.id, walletEntries.accountId))
      .where(and(eq(walletAccounts.ownerType, 'user'), eq(walletAccounts.ownerId, userId), eq(walletTxs.kind, kind), lt(walletEntries.amount, 0), gte(walletEntries.createdAt, startOfDay())));
    return -Number(row?.total ?? 0);
  }

  async transfer(user: AuthUser, input: WalletTransferInput): Promise<WalletMoveResult> {
    const to = await this.recipient(input.phone, user.id);
    const settings = await this.walletSettings();
    if ((await this.sentToday(user.id, 'transfer')) + input.amount > settings.dailyTransferLimit) {
      throw new ConflictError(`تجاوزت حد التحويل اليومي (${money(settings.dailyTransferLimit)})`, 'DAILY_LIMIT');
    }
    const [me] = await this.db.select({ name: users.name }).from(users).where(eq(users.id, user.id));
    const posted = await this.db.transaction((tx) =>
      this.ledger.post(tx, {
        kind: 'transfer',
        key: `transfer:${user.id}:${input.key}`,
        createdById: user.id,
        lines: [
          { account: { user: user.id }, amount: -input.amount, memo: `إلى ${maskName(to.name)}${input.note ? ` · ${input.note}` : ''}` },
          { account: { user: to.id }, amount: input.amount, memo: `من ${maskName(me?.name ?? null)}${input.note ? ` · ${input.note}` : ''}` },
        ],
      }),
    );
    if (posted.posted) {
      await this.notifications.notify([{ userId: to.id, type: 'wallet.received', title: 'وصلك تحويل', body: `${money(input.amount)} من ${maskName(me?.name ?? null)}`, data: { href: '/wallet' } }]);
    }
    return { txId: posted.txId, balance: posted.balances[0]!, counterparty: maskName(to.name) };
  }

  /** An agent or driver took cash from a customer and credits their wallet from the point's own balance. */
  async cashIn(user: AuthUser, input: CashInInput): Promise<WalletMoveResult> {
    const [point] = await this.db.select().from(cashInPoints).where(eq(cashInPoints.userId, user.id));
    if (!point?.active) throw new ForbiddenError('حسابك ليس نقطة شحن معتمدة');
    const to = await this.recipient(input.phone, user.id);
    const settings = await this.walletSettings();
    if ((await this.sentToday(user.id, 'cash_in')) + input.amount > settings.dailyCashInLimit) {
      throw new ConflictError(`تجاوزت حد الشحن اليومي (${money(settings.dailyCashInLimit)})`, 'DAILY_LIMIT');
    }
    const posted = await this.db.transaction(async (tx) => {
      const r = await this.ledger.post(tx, {
        kind: 'cash_in',
        key: `cash_in:${user.id}:${input.key}`,
        createdById: user.id,
        lines: [
          { account: { user: user.id }, amount: -input.amount, memo: `شحن نقدي لـ ${maskName(to.name)}` },
          { account: { user: to.id }, amount: input.amount, memo: `شحن نقدي عند ${point.label}` },
        ],
      });
      if (r.posted) await this.audit.record(tx, { actorId: user.id, action: 'wallet.cash_in', entityType: 'user', entityId: to.id, changes: { amount: input.amount } });
      return r;
    });
    if (posted.posted) {
      await this.notifications.notify([{ userId: to.id, type: 'wallet.topup', title: 'تم شحن محفظتك', body: `${money(input.amount)} عند ${point.label}`, data: { href: '/wallet' } }]);
    }
    return { txId: posted.txId, balance: posted.balances[0]!, counterparty: maskName(to.name) };
  }

  // ── Staff ──────────────────────────────────────────────────────────────────────────────────

  private async userByPhone(phone: string): Promise<{ id: string; name: string | null; phone: string }> {
    const [u] = await this.db.select({ id: users.id, name: users.name, phone: users.phone }).from(users).where(eq(users.phone, phone));
    if (!u) throw new NotFoundError('مستخدم بهذا الرقم');
    return u;
  }

  async points(): Promise<CashInPoint[]> {
    const rows = await this.db
      .select({ p: cashInPoints, u: { name: users.name, phone: users.phone }, balance: walletAccounts.balance, creditLimit: walletAccounts.creditLimit })
      .from(cashInPoints)
      .innerJoin(users, eq(users.id, cashInPoints.userId))
      .leftJoin(walletAccounts, and(eq(walletAccounts.ownerType, 'user'), eq(walletAccounts.ownerId, cashInPoints.userId)))
      .orderBy(desc(cashInPoints.active), cashInPoints.label);
    const today = await Promise.all(rows.map((r) => this.sentToday(r.p.userId, 'cash_in')));
    return rows.map((r, i) => ({
      userId: r.p.userId,
      name: r.u.name,
      phone: r.u.phone,
      kind: r.p.kind,
      label: r.p.label,
      active: r.p.active,
      creditLimit: r.creditLimit ?? 0,
      balance: r.balance ?? 0,
      today: today[i]!,
    }));
  }

  async savePoint(staff: AuthUser, input: CashInPointInput): Promise<CashInPoint> {
    const u = await this.userByPhone(input.phone);
    await this.db.transaction(async (tx) => {
      await tx
        .insert(cashInPoints)
        .values({ userId: u.id, kind: input.kind, label: input.label, createdById: staff.id })
        .onConflictDoUpdate({ target: cashInPoints.userId, set: { kind: input.kind, label: input.label, active: true } });
      await this.ledger.setCreditLimit(tx, { user: u.id }, input.creditLimit);
      await this.audit.record(tx, { actorId: staff.id, action: 'wallet.point.saved', entityType: 'user', entityId: u.id, changes: input });
    });
    return (await this.points()).find((p) => p.userId === u.id)!;
  }

  async disablePoint(staff: AuthUser, userId: string): Promise<void> {
    await this.db.update(cashInPoints).set({ active: false }).where(eq(cashInPoints.userId, userId));
    await this.audit.record(this.db, { actorId: staff.id, action: 'wallet.point.disabled', entityType: 'user', entityId: userId });
  }

  /** Finance correction, or an agent settling cash at the office (+ credits, − debits the wallet). */
  async adjust(staff: AuthUser, input: WalletAdjustInput): Promise<WalletMoveResult> {
    const u = await this.userByPhone(input.phone);
    const posted = await this.db.transaction(async (tx) => {
      const r = await this.ledger.post(tx, {
        kind: 'adjustment',
        key: `adjust:${crypto.randomUUID()}`,
        createdById: staff.id,
        memo: input.reason,
        lines: [
          { account: { system: 'adjustments' }, amount: -input.amount },
          { account: { user: u.id }, amount: input.amount, memo: input.reason },
        ],
      });
      await this.audit.record(tx, { actorId: staff.id, action: 'wallet.adjusted', entityType: 'user', entityId: u.id, changes: { amount: input.amount, reason: input.reason } });
      return r;
    });
    return { txId: posted.txId, balance: posted.balances[1]!, counterparty: u.name ?? u.phone };
  }

  async summary(): Promise<AdminWalletSummary> {
    const totals = await this.db
      .select({ ownerType: walletAccounts.ownerType, systemCode: walletAccounts.systemCode, total: sql<string>`sum(${walletAccounts.balance})` })
      .from(walletAccounts)
      .groupBy(walletAccounts.ownerType, walletAccounts.systemCode);
    const of = (type: string, code: string | null = null) => Number(totals.find((t) => t.ownerType === type && t.systemCode === code)?.total ?? 0);
    const [pending] = await this.db
      .select({ n: sql<number>`count(*)::int`, amount: sql<string>`coalesce(sum(${topupRequests.amount}), 0)` })
      .from(topupRequests)
      .where(eq(topupRequests.status, 'pending'));
    return {
      customerBalances: of('user'),
      businessBalances: of('business'),
      cashIn: -of('system', 'cash_in'),
      revenue: of('system', 'revenue'),
      escrow: of('system', 'escrow'),
      pendingTopups: pending?.n ?? 0,
      pendingAmount: Number(pending?.amount ?? 0),
    };
  }

  /** For other modules (rides, orders): does this user hold an active cash-in point? */
  async isCashInPoint(userIds: string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const rows = await this.db.select({ id: cashInPoints.userId }).from(cashInPoints).where(and(inArray(cashInPoints.userId, userIds), eq(cashInPoints.active, true)));
    return new Set(rows.map((r) => r.id));
  }
}
