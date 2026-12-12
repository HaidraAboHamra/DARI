import type { CashInKind, TopupChannel, TopupStatus, WalletTxKind } from './domain/wallet';

export interface WalletEntry {
  id: string;
  txId: string;
  kind: WalletTxKind;
  /** + into this wallet, − out of it. */
  amount: number;
  balanceAfter: number;
  memo: string | null;
  createdAt: string;
}

export interface TopupRequest {
  id: string;
  channel: TopupChannel;
  amount: number;
  reference: string;
  status: TopupStatus;
  note: string | null;
  createdAt: string;
  reviewedAt: string | null;
  /** Staff views only. */
  user?: { id: string; name: string | null; phone: string };
}

export interface WalletOverview {
  balance: number;
  /** How far below zero this wallet may go (drivers, agents); 0 for customers. */
  creditLimit: number;
  entries: WalletEntry[];
  topups: TopupRequest[];
  /** Enabled top-up channels with the account to send to. */
  channels: { channel: TopupChannel; account: string; holder: string }[];
  minTopup: number;
  maxTopup: number;
  /** Set when this user may credit customers who pay them cash. */
  cashIn: { kind: CashInKind; label: string } | null;
}

export interface WalletLookup {
  /** «أحمد م.» */
  name: string;
}

export interface WalletMoveResult {
  txId: string;
  balance: number;
  counterparty: string;
}

export interface CashInPoint {
  userId: string;
  name: string | null;
  phone: string;
  kind: CashInKind;
  label: string;
  active: boolean;
  creditLimit: number;
  balance: number;
  /** Cash credited to customers today. */
  today: number;
}

export interface AdminWalletSummary {
  /** What Dari owes its customers (sum of user balances). */
  customerBalances: number;
  businessBalances: number;
  /** Net money received into Dari from outside (transfers, agent deposits) minus paid out. */
  cashIn: number;
  revenue: number;
  escrow: number;
  pendingTopups: number;
  pendingAmount: number;
}
