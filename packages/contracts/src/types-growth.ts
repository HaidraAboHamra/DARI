import type { PromoPlacement, PromoTone, WithdrawalChannel, WithdrawalStatus } from './domain/growth';

export interface Withdrawal {
  id: string;
  owner: { type: 'user' | 'business'; id: string; name: string | null };
  requestedBy: { id: string; name: string | null; phone: string };
  amount: number;
  channel: WithdrawalChannel;
  account: string;
  status: WithdrawalStatus;
  note: string | null;
  reference: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface BusinessWallet {
  balance: number;
  creditLimit: number;
  /** Commission Dari took on this business's orders in the last 30 days. */
  commission30d: number;
  entries: { id: string; kind: string; amount: number; balanceAfter: number; memo: string | null; createdAt: string }[];
  withdrawals: Withdrawal[];
}

export interface ReferralOverview {
  code: string;
  enabled: boolean;
  inviterReward: number;
  inviteeReward: number;
  invited: number;
  rewarded: number;
  earned: number;
  /** The code this user entered, if any, and whether its reward has been paid. */
  redeemed: { code: string; rewarded: boolean } | null;
  /** True while the user may still enter a friend's code. */
  canRedeem: boolean;
}

export interface PromoBanner {
  id: string;
  placement: PromoPlacement;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  href: string | null;
  tone: PromoTone;
  businessId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  sort: number;
  impressions: number;
  clicks: number;
}

export interface AdminReferralStats {
  redeemed: number;
  rewarded: number;
  paid: number;
  top: { id: string; name: string | null; phone: string; invited: number; rewarded: number }[];
}
