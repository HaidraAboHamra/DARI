import { Inject, Injectable } from '@nestjs/common';
import {
  type BusinessWallet,
  DEFAULT_WITHDRAWAL_SETTINGS,
  type Withdrawal,
  WITHDRAWAL_CHANNEL_LABEL,
  type WithdrawalRequestInput,
  type WithdrawalSettings,
  type WithdrawalStatus,
} from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { businesses, users, walletAccounts, walletEntries, walletTxs, withdrawals } from '../../infrastructure/database/schema';
import { BusinessAccessService } from '../directory/business-access.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';
import { SettingsService } from '../platform/settings.service';
import { type AccountRef, LedgerService } from '../wallet/ledger.service';

export const WITHDRAWAL_SETTINGS_KEY = 'withdrawals';
type Row = typeof withdrawals.$inferSelect;

/**
 * Earnings out of Dari (phase 5): a driver or merchant asks to withdraw, the amount moves to escrow
 * at once (it cannot be spent twice), and finance pays it to their mobile wallet or at the office.
 * Rejecting returns it. Only positive balance can be withdrawn, never a credit limit.
 */
@Injectable()
export class WithdrawalsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly settings: SettingsService,
    private readonly access: BusinessAccessService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  withdrawalSettings(): Promise<WithdrawalSettings> {
    return this.settings.get(WITHDRAWAL_SETTINGS_KEY, DEFAULT_WITHDRAWAL_SETTINGS);
  }

  saveSettings(staff: AuthUser, value: WithdrawalSettings): Promise<WithdrawalSettings> {
    return this.settings.set(WITHDRAWAL_SETTINGS_KEY, value, staff.id);
  }

  private refOf(r: Pick<Row, 'ownerType' | 'ownerId'>): AccountRef {
    return r.ownerType === 'business' ? { business: r.ownerId } : { user: r.ownerId };
  }

  async request(user: AuthUser, input: WithdrawalRequestInput): Promise<Withdrawal> {
    if (input.businessId) await this.access.require(user, input.businessId, 'billing.manage');
    const owner = input.businessId ? { ownerType: 'business' as const, ownerId: input.businessId } : { ownerType: 'user' as const, ownerId: user.id };
    const s = await this.withdrawalSettings();
    if (input.amount < s.minAmount) throw new ValidationError(`أقل مبلغ للسحب ${money(s.minAmount)}`);
    const account = input.channel === 'office_cash' ? '' : input.account.replace(/\s+/g, '');
    if (input.channel !== 'office_cash' && account.length < 6) throw new ValidationError(`اكتب رقم حساب ${WITHDRAWAL_CHANNEL_LABEL[input.channel]}`);

    const row = await this.db.transaction(async (tx) => {
      const [{ pending }] = (await tx
        .select({ pending: sql<number>`count(*)::int` })
        .from(withdrawals)
        .where(and(eq(withdrawals.ownerType, owner.ownerType), eq(withdrawals.ownerId, owner.ownerId), eq(withdrawals.status, 'pending')))) as [{ pending: number }];
      if (pending >= s.maxPending) throw new ConflictError('لديك طلبات سحب قيد التحويل؛ انتظر حتى تُنجز', 'TOO_MANY_PENDING');
      const { balance } = await this.ledger.balance(tx, this.refOf(owner));
      if (balance < input.amount) throw new ConflictError(`رصيدك القابل للسحب ${money(Math.max(0, balance))}`, 'INSUFFICIENT_BALANCE');
      const [w] = await tx.insert(withdrawals).values({ ...owner, requestedById: user.id, amount: input.amount, channel: input.channel, account }).returning();
      await this.ledger.post(tx, {
        kind: 'payout',
        key: `withdraw:${w!.id}:hold`,
        ref: `withdraw:${w!.id}`,
        createdById: user.id,
        lines: [
          { account: this.refOf(owner), amount: -input.amount, memo: `طلب سحب إلى ${WITHDRAWAL_CHANNEL_LABEL[input.channel]}` },
          { account: { system: 'escrow' }, amount: input.amount },
        ],
      });
      return w!;
    });
    return (await this.dtos([row]))[0]!;
  }

  async mine(user: AuthUser, businessId?: string): Promise<Withdrawal[]> {
    if (businessId) await this.access.require(user, businessId, 'billing.view');
    const rows = await this.db
      .select()
      .from(withdrawals)
      .where(businessId ? and(eq(withdrawals.ownerType, 'business'), eq(withdrawals.ownerId, businessId)) : and(eq(withdrawals.ownerType, 'user'), eq(withdrawals.ownerId, user.id)))
      .orderBy(desc(withdrawals.id))
      .limit(20);
    return this.dtos(rows);
  }

  async list(q: { status?: WithdrawalStatus }): Promise<Withdrawal[]> {
    const rows = await this.db
      .select()
      .from(withdrawals)
      .where(q.status ? eq(withdrawals.status, q.status) : undefined)
      .orderBy(q.status === 'pending' ? withdrawals.id : desc(withdrawals.id))
      .limit(200);
    return this.dtos(rows);
  }

  async pay(staff: AuthUser, id: string, reference?: string): Promise<Withdrawal> {
    const row = await this.db.transaction(async (tx) => {
      const [w] = await tx.select().from(withdrawals).where(eq(withdrawals.id, id)).for('update');
      if (!w) throw new NotFoundError('طلب السحب');
      if (w.status !== 'pending') throw new ConflictError('تمت معالجة هذا الطلب سابقاً', 'ALREADY_REVIEWED');
      // The money leaves Dari: escrow back to the outside world (the mirror of a top-up).
      await this.ledger.post(tx, {
        kind: 'payout',
        key: `withdraw:${id}:paid`,
        ref: `withdraw:${id}`,
        createdById: staff.id,
        memo: `${WITHDRAWAL_CHANNEL_LABEL[w.channel]} ${reference ?? ''}`.trim(),
        lines: [
          { account: { system: 'escrow' }, amount: -w.amount },
          { account: { system: 'cash_in' }, amount: w.amount },
        ],
      });
      const [done] = await tx
        .update(withdrawals)
        .set({ status: 'paid', reference: reference ?? null, reviewedById: staff.id, reviewedAt: new Date() })
        .where(eq(withdrawals.id, id))
        .returning();
      await this.audit.record(tx, { actorId: staff.id, action: 'wallet.withdrawal.paid', entityType: 'withdrawal', entityId: id, changes: { amount: w.amount, channel: w.channel, reference } });
      await this.notifications.notify(
        [{ userId: w.requestedById, type: 'wallet.withdrawal', title: 'تم تحويل أرباحك', body: `حوّلنا ${money(w.amount)} عبر ${WITHDRAWAL_CHANNEL_LABEL[w.channel]}.`, data: { href: '/wallet' } }],
        tx,
      );
      return done!;
    });
    return (await this.dtos([row]))[0]!;
  }

  async reject(staff: AuthUser, id: string, reason: string): Promise<Withdrawal> {
    const row = await this.db.transaction(async (tx) => {
      const [w] = await tx.select().from(withdrawals).where(eq(withdrawals.id, id)).for('update');
      if (!w) throw new NotFoundError('طلب السحب');
      if (w.status !== 'pending') throw new ConflictError('تمت معالجة هذا الطلب سابقاً', 'ALREADY_REVIEWED');
      await this.ledger.post(tx, {
        kind: 'payout',
        key: `withdraw:${id}:returned`,
        ref: `withdraw:${id}`,
        createdById: staff.id,
        lines: [
          { account: { system: 'escrow' }, amount: -w.amount },
          { account: this.refOf(w), amount: w.amount, memo: 'إرجاع طلب سحب' },
        ],
      });
      const [done] = await tx.update(withdrawals).set({ status: 'rejected', note: reason, reviewedById: staff.id, reviewedAt: new Date() }).where(eq(withdrawals.id, id)).returning();
      await this.audit.record(tx, { actorId: staff.id, action: 'wallet.withdrawal.rejected', entityType: 'withdrawal', entityId: id, changes: { reason } });
      await this.notifications.notify([{ userId: w.requestedById, type: 'wallet.withdrawal', title: 'لم يُنفّذ طلب السحب', body: `${money(w.amount)} عادت لرصيدك: ${reason}`, data: { href: '/wallet' } }], tx);
      return done!;
    });
    return (await this.dtos([row]))[0]!;
  }

  /** A merchant's Dari wallet: earnings from wallet orders, commission owed on cash orders, withdrawals. */
  async businessWallet(user: AuthUser, businessId: string): Promise<BusinessWallet> {
    await this.access.require(user, businessId, 'billing.view');
    const { balance, creditLimit } = await this.ledger.balance(this.db, { business: businessId });
    const [account] = await this.db
      .select({ id: walletAccounts.id })
      .from(walletAccounts)
      .where(and(eq(walletAccounts.ownerType, 'business'), eq(walletAccounts.ownerId, businessId)));
    const entries = account
      ? await this.db
          .select({ e: walletEntries, kind: walletTxs.kind })
          .from(walletEntries)
          .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
          .where(eq(walletEntries.accountId, account.id))
          .orderBy(desc(walletEntries.id))
          .limit(30)
      : [];
    const [commission] = account
      ? await this.db
          .select({ total: sql<number>`coalesce(-sum(${walletEntries.amount}), 0)::bigint` })
          .from(walletEntries)
          .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
          .where(and(eq(walletEntries.accountId, account.id), eq(walletTxs.kind, 'commission'), gte(walletEntries.createdAt, new Date(Date.now() - 30 * 86_400_000))))
      : [];
    return {
      balance,
      creditLimit,
      commission30d: Number(commission?.total ?? 0),
      entries: entries.map(({ e, kind }) => ({ id: e.id, kind, amount: e.amount, balanceAfter: e.balanceAfter, memo: e.memo, createdAt: e.createdAt.toISOString() })),
      withdrawals: await this.mine(user, businessId),
    };
  }

  private async dtos(rows: Row[]): Promise<Withdrawal[]> {
    if (!rows.length) return [];
    const people = await this.db.select({ id: users.id, name: users.name, phone: users.phone }).from(users).where(sql`${users.id} in ${[...new Set(rows.map((r) => r.requestedById))]}`);
    const bizIds = [...new Set(rows.filter((r) => r.ownerType === 'business').map((r) => r.ownerId))];
    const biz = bizIds.length ? await this.db.select({ id: businesses.id, name: businesses.name }).from(businesses).where(sql`${businesses.id} in ${bizIds}`) : [];
    const person = new Map(people.map((p) => [p.id, p]));
    const bizName = new Map(biz.map((b) => [b.id, b.name]));
    return rows.map((r) => {
      const by = person.get(r.requestedById) ?? { id: r.requestedById, name: null, phone: '' };
      return {
        id: r.id,
        owner: { type: r.ownerType === 'business' ? 'business' : 'user', id: r.ownerId, name: r.ownerType === 'business' ? (bizName.get(r.ownerId) ?? null) : by.name },
        requestedBy: by,
        amount: r.amount,
        channel: r.channel,
        account: r.account,
        status: r.status,
        note: r.note,
        reference: r.reference,
        createdAt: r.createdAt.toISOString(),
        reviewedAt: r.reviewedAt?.toISOString() ?? null,
      };
    });
  }
}

