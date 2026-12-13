import { TOPUP_CHANNEL_LABEL, TOPUP_CHANNELS } from './wallet';

/**
 * Phase 5 (docs/SUPER_APP.md): withdrawals of earnings, referral rewards and in-app promo banners.
 */

// ── Withdrawals ─────────────────────────────────────────────────────────────────────────────────

/** Where a driver or merchant receives their money: a mobile wallet, or cash at the Dari office. */
export const WITHDRAWAL_CHANNELS = [...TOPUP_CHANNELS, 'office_cash'] as const;
export type WithdrawalChannel = (typeof WITHDRAWAL_CHANNELS)[number];
export const WITHDRAWAL_CHANNEL_LABEL: Record<WithdrawalChannel, string> = { ...TOPUP_CHANNEL_LABEL, office_cash: 'نقداً من مكتب داري' };

export const WITHDRAWAL_STATUSES = ['pending', 'paid', 'rejected'] as const;
export type WithdrawalStatus = (typeof WITHDRAWAL_STATUSES)[number];
export const WITHDRAWAL_STATUS_LABEL: Record<WithdrawalStatus, string> = { pending: 'قيد التحويل', paid: 'تم الدفع', rejected: 'مرفوض' };

export interface WithdrawalSettings {
  minAmount: number;
  /** Requests waiting at the same time, per wallet. */
  maxPending: number;
}
export const DEFAULT_WITHDRAWAL_SETTINGS: WithdrawalSettings = { minAmount: 10_000, maxPending: 2 };

// ── Referrals ───────────────────────────────────────────────────────────────────────────────────

export interface ReferralSettings {
  enabled: boolean;
  /** Credited to the inviter when their friend completes a first order or ride. */
  inviterReward: number;
  /** Credited to the new user at the same moment. */
  inviteeReward: number;
  /** A code can be entered only this many days after signing up. */
  redeemWithinDays: number;
  /** Rewards one inviter can earn in total (abuse cap). */
  maxRewardsPerInviter: number;
}
export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = { enabled: true, inviterReward: 5_000, inviteeReward: 5_000, redeemWithinDays: 14, maxRewardsPerInviter: 50 };

/** Unambiguous characters only (no 0/O, 1/I/L). */
export const REFERRAL_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const REFERRAL_CODE_LENGTH = 6;

// ── Promo banners ───────────────────────────────────────────────────────────────────────────────

/** Where a banner shows in the apps. */
export const PROMO_PLACEMENTS = ['home', 'food', 'shops', 'go'] as const;
export type PromoPlacement = (typeof PROMO_PLACEMENTS)[number];
export const PROMO_PLACEMENT_LABEL: Record<PromoPlacement, string> = { home: 'الرئيسية', food: 'الطعام', shops: 'المتاجر', go: 'داري GO' };

export const PROMO_TONES = ['navy', 'gold', 'ivory'] as const;
export type PromoTone = (typeof PROMO_TONES)[number];
