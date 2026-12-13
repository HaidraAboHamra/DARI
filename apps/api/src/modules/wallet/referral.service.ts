import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  type AdminReferralStats,
  DEFAULT_REFERRAL_SETTINGS,
  REFERRAL_ALPHABET,
  REFERRAL_CODE_LENGTH,
  type ReferralOverview,
  type ReferralSettings,
} from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type Transaction } from '../../infrastructure/database/database.module';
import { isUniqueViolation } from '../../infrastructure/database/pg-errors';
import { referralCodes, referrals, users, walletEntries, walletTxs } from '../../infrastructure/database/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../platform/settings.service';
import { LedgerService } from './ledger.service';

export const REFERRAL_SETTINGS_KEY = 'referrals';
const newCode = () => Array.from({ length: REFERRAL_CODE_LENGTH }, () => REFERRAL_ALPHABET[randomInt(REFERRAL_ALPHABET.length)]).join('');

/**
 * Invite a friend (docs/SUPER_APP.md phase 5): the new user enters a code soon after signing up;
 * both get wallet credit (paid by Dari's `marketing` account) when the newcomer completes a first
 * order or ride. Paying only on a real first purchase keeps fake sign-ups worthless.
 */
@Injectable()
export class ReferralService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  referralSettings(): Promise<ReferralSettings> {
    return this.settings.get(REFERRAL_SETTINGS_KEY, DEFAULT_REFERRAL_SETTINGS);
  }

  saveSettings(staff: AuthUser, value: ReferralSettings): Promise<ReferralSettings> {
    return this.settings.set(REFERRAL_SETTINGS_KEY, value, staff.id);
  }

  private async codeOf(userId: string): Promise<string> {
    const [row] = await this.db.select({ code: referralCodes.code }).from(referralCodes).where(eq(referralCodes.userId, userId));
    if (row) return row.code;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await this.db.insert(referralCodes).values({ userId, code: newCode() }).onConflictDoNothing({ target: referralCodes.userId });
        const [made] = await this.db.select({ code: referralCodes.code }).from(referralCodes).where(eq(referralCodes.userId, userId));
        if (made) return made.code;
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
      }
    }
    throw new ConflictError('تعذّر إنشاء رمز الدعوة، حاول مجدداً', 'REFERRAL_CODE');
  }

  async overview(user: AuthUser): Promise<ReferralOverview> {
    const s = await this.referralSettings();
    const code = await this.codeOf(user.id);
    const [stats] = await this.db
      .select({ invited: sql<number>`count(*)::int`, rewarded: sql<number>`count(${referrals.rewardedAt})::int` })
      .from(referrals)
      .where(eq(referrals.inviterId, user.id));
    const [mine] = await this.db.select().from(referrals).where(eq(referrals.inviteeId, user.id));
    const [me] = await this.db.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, user.id));
    const [earned] = await this.db
      .select({ total: sql<number>`coalesce(sum(${walletEntries.amount}), 0)::int` })
      .from(walletEntries)
      .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
      .where(
        and(
          sql`${walletTxs.key} like 'referral:%'`,
          sql`${walletTxs.key} <> ${`referral:${user.id}:invitee`}`,
          sql`${walletEntries.accountId} = (select id from wallet_accounts where owner_type = 'user' and owner_id = ${user.id})`,
        ),
      );
    const withinWindow = !!me && Date.now() - me.createdAt.getTime() < s.redeemWithinDays * 86_400_000;
    return {
      code,
      enabled: s.enabled,
      inviterReward: s.inviterReward,
      inviteeReward: s.inviteeReward,
      invited: stats?.invited ?? 0,
      rewarded: stats?.rewarded ?? 0,
      earned: earned?.total ?? 0,
      redeemed: mine ? { code: mine.code, rewarded: !!mine.rewardedAt } : null,
      canRedeem: s.enabled && !mine && withinWindow,
    };
  }

  async redeem(user: AuthUser, code: string): Promise<ReferralOverview> {
    const s = await this.referralSettings();
    if (!s.enabled) throw new ValidationError('برنامج الدعوات متوقف حالياً');
    const [owner] = await this.db.select({ userId: referralCodes.userId }).from(referralCodes).where(eq(referralCodes.code, code));
    if (!owner) throw new NotFoundError('رمز الدعوة');
    if (owner.userId === user.id) throw new ValidationError('لا يمكنك استخدام رمزك');
    const [me] = await this.db.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, user.id));
    if (!me || Date.now() - me.createdAt.getTime() > s.redeemWithinDays * 86_400_000) {
      throw new ConflictError(`رمز الدعوة يُدخل خلال ${s.redeemWithinDays} يوماً من التسجيل فقط`, 'REFERRAL_LATE');
    }
    // A person who invited me cannot be invited back by me (no reward loops).
    const [loop] = await this.db.select().from(referrals).where(and(eq(referrals.inviteeId, owner.userId), eq(referrals.inviterId, user.id)));
    if (loop) throw new ValidationError('لا يمكن تبادل الدعوات');
    const [row] = await this.db.insert(referrals).values({ inviteeId: user.id, inviterId: owner.userId, code }).onConflictDoNothing().returning();
    if (!row) throw new ConflictError('أدخلت رمز دعوة سابقاً', 'REFERRAL_USED');
    return this.overview(user);
  }

  /**
   * Called when a user completes an order or a ride (inside that transaction). Pays the pending
   * referral once; a no-op for everyone else, so it is cheap to call on every completion.
   */
  async qualify(tx: Transaction, userId: string): Promise<void> {
    const [ref] = await tx.select().from(referrals).where(and(eq(referrals.inviteeId, userId), isNull(referrals.rewardedAt))).for('update', { skipLocked: true });
    if (!ref) return;
    const s = await this.referralSettings();
    if (!s.enabled) return;
    const [paid] = await tx.select({ n: sql<number>`count(*)::int` }).from(referrals).where(and(eq(referrals.inviterId, ref.inviterId), isNotNull(referrals.rewardedAt)));
    const inviterReward = (paid?.n ?? 0) < s.maxRewardsPerInviter ? s.inviterReward : 0;
    const lines = [
      ...(inviterReward > 0 ? [{ account: { user: ref.inviterId }, amount: inviterReward, memo: 'مكافأة دعوة صديق' }] : []),
      ...(s.inviteeReward > 0 ? [{ account: { user: userId }, amount: s.inviteeReward, memo: 'هدية الانضمام عبر دعوة' }] : []),
    ];
    let txId: string | null = null;
    if (lines.length) {
      const total = lines.reduce((sum, l) => sum + l.amount, 0);
      const posted = await this.ledger.post(tx, {
        kind: 'adjustment',
        key: `referral:${userId}:invitee`,
        ref: `referral:${userId}`,
        memo: 'مكافآت برنامج الدعوات',
        lines: [{ account: { system: 'marketing' }, amount: -total }, ...lines],
      });
      txId = posted.txId;
    }
    await tx.update(referrals).set({ rewardedAt: new Date(), txId }).where(eq(referrals.inviteeId, userId));
    await this.notifications.notify(
      [
        ...(inviterReward > 0 ? [{ userId: ref.inviterId, type: 'referral.rewarded', title: 'ربحت مكافأة دعوة 🎉', body: `أكمل صديقك أول طلب: أُضيف ${money(inviterReward)} لمحفظتك.`, data: { href: '/wallet' } }] : []),
        ...(s.inviteeReward > 0 ? [{ userId, type: 'referral.rewarded', title: 'هدية الانضمام 🎁', body: `أُضيف ${money(s.inviteeReward)} لمحفظتك في داري.`, data: { href: '/wallet' } }] : []),
      ],
      tx,
    );
  }

  async stats(): Promise<AdminReferralStats> {
    const [row] = await this.db
      .select({ redeemed: sql<number>`count(*)::int`, rewarded: sql<number>`count(${referrals.rewardedAt})::int` })
      .from(referrals);
    const [paid] = await this.db
      .select({ total: sql<number>`coalesce(-sum(${walletEntries.amount}), 0)::bigint` })
      .from(walletEntries)
      .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
      .where(and(sql`${walletTxs.key} like 'referral:%'`, sql`${walletEntries.accountId} = (select id from wallet_accounts where system_code = 'marketing')`));
    const top = await this.db
      .select({ id: users.id, name: users.name, phone: users.phone, invited: sql<number>`count(*)::int`, rewarded: sql<number>`count(${referrals.rewardedAt})::int` })
      .from(referrals)
      .innerJoin(users, eq(users.id, referrals.inviterId))
      .groupBy(users.id)
      .orderBy(desc(sql`count(*)`))
      .limit(10);
    return { redeemed: row?.redeemed ?? 0, rewarded: row?.rewarded ?? 0, paid: Number(paid?.total ?? 0), top };
  }
}
