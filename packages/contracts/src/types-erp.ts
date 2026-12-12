import type { AccountType, ErpCurrency, JournalSource, PartyKind, SystemAccount, VoucherKind } from './domain/erp';

export interface CurrencyAmount {
  currency: ErpCurrency;
  /** Minor units (USD cents). */
  amount: number;
}

export interface ErpAccount {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  systemKey: SystemAccount | null;
  currency: ErpCurrency | null;
  quickExpense: boolean;
  isActive: boolean;
}

export interface ExchangeRate {
  currency: ErpCurrency;
  date: string;
  rate: number;
}

export interface Party {
  id: string;
  kind: PartyKind;
  name: string;
  phone: string | null;
  address: string | null;
  creditLimit: number | null;
  note: string | null;
  tags: string[];
  isActive: boolean;
  /** Base SYP: > 0 the party owes us, < 0 we owe the party. */
  balance: number;
  /** The same balance by original currency (what was actually lent/borrowed). */
  balances: CurrencyAmount[];
  lastMovementAt: string | null;
  lastRemindedAt: string | null;
}

export interface JournalLine {
  id: string;
  account: { id: string; code: string; name: string };
  party: { id: string; name: string } | null;
  debit: number;
  credit: number;
  currency: ErpCurrency;
  amountCurrency: number;
  rate: number;
  memo: string | null;
}

export interface JournalEntry {
  id: string;
  number: number;
  date: string;
  memo: string;
  source: JournalSource;
  sourceId: string | null;
  reversesId: string | null;
  reversedById: string | null;
  createdBy: { name: string | null; phone: string };
  createdAt: string;
  lines: JournalLine[];
}

export interface Voucher {
  id: string;
  kind: VoucherKind;
  date: string;
  party: { id: string; name: string } | null;
  account: { id: string; name: string } | null;
  cashAccount: { id: string; name: string } | null;
  currency: ErpCurrency;
  amount: number;
  rate: number;
  baseAmount: number;
  memo: string | null;
  entryNumber: number;
  voidedAt: string | null;
  createdAt: string;
}

export interface StatementLine {
  date: string;
  entryNumber: number;
  memo: string;
  source: JournalSource;
  /** Base SYP, signed from the party's view: + increases what they owe us. */
  amount: number;
  currency: ErpCurrency;
  amountCurrency: number;
  balance: number;
}

export interface PartyStatement {
  party: Party;
  opening: number;
  lines: StatementLine[];
  closing: number;
}

export interface TrialBalanceRow {
  account: ErpAccount;
  debit: number;
  credit: number;
  /** Natural-side balance (positive when on the account's normal side). */
  balance: number;
}

export interface ProfitAndLoss {
  from: string | null;
  to: string;
  income: { account: ErpAccount; amount: number }[];
  expenses: { account: ErpAccount; amount: number }[];
  totalIncome: number;
  totalExpenses: number;
  net: number;
}

export interface BalanceSheet {
  at: string;
  assets: { account: ErpAccount; amount: number }[];
  liabilities: { account: ErpAccount; amount: number }[];
  equity: { account: ErpAccount; amount: number }[];
  /** Income − expenses not yet closed into equity. */
  currentEarnings: number;
  totalAssets: number;
  totalLiabilitiesAndEquity: number;
}

export interface ErpOverview {
  baseCurrency: ErpCurrency;
  rates: ExchangeRate[];
  /** Cash and bank by currency (minor units). */
  cash: CurrencyAmount[];
  receivable: number;
  payable: number;
  monthIncome: number;
  monthExpenses: number;
  lockedThrough: string | null;
  topDebtors: Party[];
}

/** Debt by age (FIFO: payments settle the oldest charges first). Buckets: ≤30, 31–60, 61–90, >90 days. */
export interface AgingRow {
  party: { id: string; name: string; phone: string | null; kind: PartyKind };
  /** Base SYP still open; > 0 they owe us, < 0 we owe them. */
  total: number;
  buckets: [number, number, number, number];
  /** Age in days of the oldest open charge. */
  oldestDays: number | null;
}

export interface DebtReminder {
  /** Delivered to the customer's Dari app (their account is linked by phone). */
  sentInApp: boolean;
  message: string;
  phone: string | null;
  /** Ready-made links to send the same text from the merchant's phone. */
  whatsappUrl: string | null;
  smsUrl: string | null;
  lastRemindedAt: string | null;
}
