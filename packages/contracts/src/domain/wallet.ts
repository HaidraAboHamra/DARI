/**
 * Dari Pay (docs/SUPER_APP.md §1): a double-entry wallet. Every money movement is one
 * transaction whose lines sum to zero; balances never change any other way.
 */

/** Who owns an account. `system` accounts are Dari's own books (revenue, cash received, escrow…). */
export const WALLET_OWNER_TYPES = ['user', 'business', 'system'] as const;
export type WalletOwnerType = (typeof WALLET_OWNER_TYPES)[number];

/**
 * Dari's own accounts. Their balances are the mirror of everyone else's:
 * `cash_in` goes negative by every lira that entered from outside (transfers, agents' deposits).
 */
export const WALLET_SYSTEM_ACCOUNTS = ['cash_in', 'revenue', 'escrow', 'adjustments', 'marketing'] as const;
export type WalletSystemAccount = (typeof WALLET_SYSTEM_ACCOUNTS)[number];

export const WALLET_TX_KINDS = [
  /** A customer's transfer from Syriatel/MTN/Sham Cash, approved by finance. */
  'topup_transfer',
  /** Cash handed to an agent or a driver, who credits the customer from their own balance. */
  'cash_in',
  /** Change from a cash payment kept as balance. */
  'change',
  /** Person to person. */
  'transfer',
  'payment',
  'refund',
  'commission',
  'subscription',
  'payout',
  /** Finance correction or an agent's cash deposit at the office. */
  'adjustment',
] as const;
export type WalletTxKind = (typeof WALLET_TX_KINDS)[number];

export const WALLET_TX_LABEL: Record<WalletTxKind, string> = {
  topup_transfer: 'شحن بتحويل',
  cash_in: 'شحن نقدي',
  change: 'فكة مدفوعة',
  transfer: 'تحويل',
  payment: 'دفع',
  refund: 'استرجاع',
  commission: 'عمولة داري',
  subscription: 'اشتراك',
  payout: 'سحب أرباح',
  adjustment: 'تسوية',
};

/** Mobile-money channels a customer can top up from (manual check of the operation number). */
export const TOPUP_CHANNELS = ['syriatel_cash', 'mtn_cash', 'sham_cash'] as const;
export type TopupChannel = (typeof TOPUP_CHANNELS)[number];
export const TOPUP_CHANNEL_LABEL: Record<TopupChannel, string> = {
  syriatel_cash: 'سيريتل كاش',
  mtn_cash: 'MTN كاش',
  sham_cash: 'شام كاش',
};

export const TOPUP_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type TopupStatus = (typeof TOPUP_STATUSES)[number];
export const TOPUP_STATUS_LABEL: Record<TopupStatus, string> = { pending: 'قيد المراجعة', approved: 'تمت الإضافة', rejected: 'مرفوض' };

/** Cash-in points: shops appointed by Dari (agents) and approved drivers. */
export const CASH_IN_KINDS = ['agent', 'driver'] as const;
export type CashInKind = (typeof CASH_IN_KINDS)[number];
export const CASH_IN_KIND_LABEL: Record<CashInKind, string> = { agent: 'وكيل شحن', driver: 'سائق' };

export interface WalletChannelSettings {
  enabled: boolean;
  /** The number/account customers transfer to. */
  account: string;
  /** The name shown on the receiving account (lets the customer check before sending). */
  holder: string;
}

export interface WalletSettings {
  channels: Record<TopupChannel, WalletChannelSettings>;
  minTopup: number;
  maxTopup: number;
  /** Person-to-person transfers per user per day. */
  dailyTransferLimit: number;
  /** Cash a single cash-in point may credit per day. */
  dailyCashInLimit: number;
}

export const DEFAULT_WALLET_SETTINGS: WalletSettings = {
  channels: {
    syriatel_cash: { enabled: false, account: '', holder: '' },
    mtn_cash: { enabled: false, account: '', holder: '' },
    sham_cash: { enabled: false, account: '', holder: '' },
  },
  minTopup: 5_000,
  maxTopup: 5_000_000,
  dailyTransferLimit: 1_000_000,
  dailyCashInLimit: 10_000_000,
};

/** «0933 *** 456 · أحمد م.»: enough for the sender to check the recipient, not enough to harvest numbers. */
export function maskName(name: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'مستخدم داري';
  return parts.length === 1 ? parts[0]! : `${parts[0]} ${parts[parts.length - 1]![0]}.`;
}
