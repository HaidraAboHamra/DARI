/**
 * Merchant ERP core (docs/MERCHANT_ERP.md): currencies, the default Arabic chart of
 * accounts, and money conversion. Every journal line is balanced in the business's base
 * currency (SYP); lines also keep the original currency amount and the rate used.
 */

import { money } from '../i18n/format';

// ── Currencies ─────────────────────────────────────────────────────────────
export const ERP_CURRENCIES = ['SYP', 'USD'] as const;
export type ErpCurrency = (typeof ERP_CURRENCIES)[number];
export const ERP_BASE_CURRENCY: ErpCurrency = 'SYP';

/** `minorDigits`: what API amounts of the currency are divided by. Lira amounts already come in the stored unit (domain/lira). */
export const ERP_CURRENCY_INFO: Readonly<Record<ErpCurrency, { nameAr: string; symbol: string; minorDigits: number }>> = {
  SYP: { nameAr: 'ليرة سورية', symbol: 'ل.س', minorDigits: 0 },
  USD: { nameAr: 'دولار أمريكي', symbol: '$', minorDigits: 2 },
};

/** Integer minor units → display amount (USD cents → dollars). */
export function fromMinor(amount: number, currency: ErpCurrency): number {
  return amount / 10 ** ERP_CURRENCY_INFO[currency].minorDigits;
}
/** Display amount → integer minor units, rounded to the currency's precision. */
export function toMinor(amount: number, currency: ErpCurrency): number {
  return Math.round(amount * 10 ** ERP_CURRENCY_INFO[currency].minorDigits);
}

/**
 * Converts an amount in minor units of `currency` to stored lira units.
 * `rate` is the price of one whole unit of `currency`, in stored lira units too (1 for SYP).
 */
export function toBase(amountMinor: number, currency: ErpCurrency, rate: number): number {
  if (currency === ERP_BASE_CURRENCY) return amountMinor;
  return Math.round(fromMinor(amountMinor, currency) * rate);
}

export function formatMoney(amountMinor: number, currency: ErpCurrency): string {
  if (currency === 'SYP') return money(amountMinor);
  const { symbol, minorDigits } = ERP_CURRENCY_INFO[currency];
  return `${symbol}${fromMinor(amountMinor, currency).toLocaleString('ar-SY', { minimumFractionDigits: minorDigits, maximumFractionDigits: minorDigits })}`;
}

// ── Chart of accounts ──────────────────────────────────────────────────────
export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABEL: Readonly<Record<AccountType, string>> = {
  asset: 'الأصول',
  liability: 'الخصوم',
  equity: 'حقوق الملكية',
  income: 'الإيرادات',
  expense: 'المصاريف',
};

/** Debit-normal accounts grow with debits; the rest grow with credits. */
export function isDebitNormal(type: AccountType): boolean {
  return type === 'asset' || type === 'expense';
}

/** Accounts the system posts to automatically. A business can rename them but not delete them. */
export const SYSTEM_ACCOUNTS = [
  'cash_syp',
  'cash_usd',
  'bank',
  'receivable',
  'inventory',
  'payable',
  'equity',
  'opening_balance',
  'sales',
  'sales_returns',
  'discounts',
  'fx_gain_loss',
  'cash_over_short',
  'cogs',
  'inventory_adjust',
  'purchases',
  'expense_general',
] as const;
export type SystemAccount = (typeof SYSTEM_ACCOUNTS)[number];

export interface AccountTemplate {
  code: string;
  name: string;
  type: AccountType;
  systemKey?: SystemAccount;
  /** Cash/bank accounts hold one currency; others are base-currency. */
  currency?: ErpCurrency;
  /** Expense accounts offered in the quick «مصروف» form. */
  quickExpense?: boolean;
}

export const DEFAULT_CHART: readonly AccountTemplate[] = [
  { code: '1101', name: 'الصندوق — ليرة', type: 'asset', systemKey: 'cash_syp', currency: 'SYP' },
  { code: '1102', name: 'الصندوق — دولار', type: 'asset', systemKey: 'cash_usd', currency: 'USD' },
  { code: '1103', name: 'البنك والمحافظ الإلكترونية', type: 'asset', systemKey: 'bank', currency: 'SYP' },
  { code: '1201', name: 'ذمم الزبائن (ديون لنا)', type: 'asset', systemKey: 'receivable' },
  { code: '1301', name: 'المخزون', type: 'asset', systemKey: 'inventory' },
  { code: '2101', name: 'ذمم الموردين (ديون علينا)', type: 'liability', systemKey: 'payable' },
  { code: '3101', name: 'رأس المال', type: 'equity', systemKey: 'equity' },
  { code: '3201', name: 'أرصدة افتتاحية', type: 'equity', systemKey: 'opening_balance' },
  { code: '4101', name: 'المبيعات', type: 'income', systemKey: 'sales' },
  { code: '4102', name: 'مرتجعات المبيعات', type: 'income', systemKey: 'sales_returns' },
  { code: '4103', name: 'خصومات ممنوحة', type: 'income', systemKey: 'discounts' },
  { code: '4201', name: 'أرباح وخسائر فروق الصرف', type: 'income', systemKey: 'fx_gain_loss' },
  { code: '4301', name: 'زيادة وعجز الصندوق', type: 'income', systemKey: 'cash_over_short' },
  { code: '5101', name: 'تكلفة البضاعة المباعة', type: 'expense', systemKey: 'cogs' },
  { code: '5102', name: 'فروقات الجرد والتالف', type: 'expense', systemKey: 'inventory_adjust' },
  { code: '5103', name: 'مشتريات (دون مخزون)', type: 'expense', systemKey: 'purchases', quickExpense: true },
  { code: '5201', name: 'رواتب وأجور', type: 'expense', quickExpense: true },
  { code: '5202', name: 'إيجار', type: 'expense', quickExpense: true },
  { code: '5203', name: 'كهرباء ومولدة', type: 'expense', quickExpense: true },
  { code: '5204', name: 'نقل ومحروقات', type: 'expense', quickExpense: true },
  { code: '5205', name: 'صيانة', type: 'expense', quickExpense: true },
  { code: '5206', name: 'تسويق وإعلان', type: 'expense', quickExpense: true },
  { code: '5207', name: 'اتصالات وإنترنت', type: 'expense', quickExpense: true },
  { code: '5299', name: 'مصاريف أخرى', type: 'expense', systemKey: 'expense_general', quickExpense: true },
];

// ── Parties (customers & suppliers) ────────────────────────────────────────
export const PARTY_KINDS = ['customer', 'supplier', 'both'] as const;
export type PartyKind = (typeof PARTY_KINDS)[number];
export const PARTY_KIND_LABEL: Readonly<Record<PartyKind, string>> = { customer: 'زبون', supplier: 'مورد', both: 'زبون ومورد' };

// ── Vouchers: everyday money movements that post journal entries ───────────
export const VOUCHER_KINDS = ['receipt', 'payment', 'expense', 'customer_charge', 'supplier_charge'] as const;
export type VoucherKind = (typeof VOUCHER_KINDS)[number];
export const VOUCHER_KIND_LABEL: Readonly<Record<VoucherKind, string>> = {
  receipt: 'قبض من زبون',
  payment: 'دفع لمورد',
  expense: 'مصروف',
  customer_charge: 'دين على زبون',
  supplier_charge: 'دين لمورد',
};

export const JOURNAL_SOURCES = ['manual', 'voucher', 'opening', 'reversal', 'sale', 'purchase', 'stock', 'pos_shift'] as const;
export type JournalSource = (typeof JOURNAL_SOURCES)[number];
export const JOURNAL_SOURCE_LABEL: Readonly<Record<JournalSource, string>> = {
  manual: 'قيد يدوي',
  voucher: 'سند',
  opening: 'رصيد افتتاحي',
  reversal: 'قيد عكسي',
  sale: 'مبيعات',
  purchase: 'مشتريات',
  stock: 'مخزون',
  pos_shift: 'وردية كاشير',
};

export const AGING_BUCKET_LABEL = ['حتى 30 يوماً', '31 – 60 يوماً', '61 – 90 يوماً', 'أكثر من 90 يوماً'] as const;

/** The text of a debt reminder; the same words go in-app, by WhatsApp or by SMS. */
export function debtReminderText(customer: string, business: string, balance: string): string {
  return `مرحباً ${customer}، نذكّرك بأن رصيدك لدى ${business} هو ${balance}. شكراً لتعاملك معنا.`;
}
