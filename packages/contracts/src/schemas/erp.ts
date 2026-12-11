import { z } from 'zod';
import { ACCOUNT_TYPES, ERP_CURRENCIES, PARTY_KINDS, VOUCHER_KINDS } from '../domain/erp';
import { phoneSchema, queryFlagSchema } from './common';

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'التاريخ بصيغة YYYY-MM-DD');
const name = z.string().trim().min(2, 'الاسم قصير').max(120);
const memo = z.string().trim().max(500).optional();
/** Display amount (e.g. 12.5 dollars, 150000 lira); converted to minor units by the API. */
const money = z.coerce.number().positive('المبلغ يجب أن يكون أكبر من صفر').max(1e12);

export const setExchangeRateSchema = z.object({
  currency: z.enum(ERP_CURRENCIES).exclude(['SYP']),
  /** SYP for one unit of the currency. */
  rate: z.coerce.number().positive().max(10_000_000),
  date: isoDateSchema.optional(),
});
export type SetExchangeRateInput = z.infer<typeof setExchangeRateSchema>;

export const createPartySchema = z.object({
  kind: z.enum(PARTY_KINDS),
  name,
  phone: phoneSchema.optional(),
  address: z.string().trim().max(300).optional(),
  /** Credit limit in SYP; empty = no limit. */
  creditLimit: z.coerce.number().int().min(0).max(1e12).optional(),
  note: z.string().trim().max(1000).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
});
export type CreatePartyInput = z.infer<typeof createPartySchema>;

export const updatePartySchema = createPartySchema.partial().extend({ isActive: z.boolean().optional() });
export type UpdatePartyInput = z.infer<typeof updatePartySchema>;

export const partyQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  kind: z.enum(['customer', 'supplier']).optional(),
  /** Only parties with a non-zero balance (the debts book). */
  withDebt: queryFlagSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type PartyQuery = z.infer<typeof partyQuerySchema>;

export const createAccountSchema = z.object({
  code: z.string().regex(/^\d{3,6}$/, 'رمز الحساب أرقام من 3 إلى 6'),
  name,
  type: z.enum(ACCOUNT_TYPES),
  currency: z.enum(ERP_CURRENCIES).optional(),
});
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z.object({ name: name.optional(), isActive: z.boolean().optional() });
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const createVoucherSchema = z
  .object({
    kind: z.enum(VOUCHER_KINDS),
    date: isoDateSchema.optional(),
    partyId: z.uuid().optional(),
    /** The other side: expense account (expense), income account (customer_charge), expense/purchases (supplier_charge). */
    accountId: z.uuid().optional(),
    /** Cash/bank account money moves through (receipt, payment, expense). Defaults to the till of the currency. */
    cashAccountId: z.uuid().optional(),
    currency: z.enum(ERP_CURRENCIES).default('SYP'),
    amount: money,
    /** SYP per unit; defaults to the day's rate. */
    rate: z.coerce.number().positive().max(10_000_000).optional(),
    memo,
  })
  .refine((v) => v.kind === 'expense' || v.partyId, { message: 'اختر الزبون أو المورد', path: ['partyId'] })
  .refine((v) => v.kind !== 'expense' || v.accountId, { message: 'اختر نوع المصروف', path: ['accountId'] });
export type CreateVoucherInput = z.infer<typeof createVoucherSchema>;

export const journalLineInputSchema = z
  .object({
    accountId: z.uuid(),
    partyId: z.uuid().optional(),
    debit: z.coerce.number().int().min(0).max(1e12).default(0),
    credit: z.coerce.number().int().min(0).max(1e12).default(0),
    memo,
  })
  .refine((l) => (l.debit > 0) !== (l.credit > 0), { message: 'كل سطر مدين أو دائن' });

export const createJournalSchema = z
  .object({
    date: isoDateSchema,
    memo: z.string().trim().min(2).max(500),
    opening: z.boolean().optional(),
    lines: z.array(journalLineInputSchema).min(2).max(100),
  })
  .refine((j) => j.lines.reduce((s, l) => s + l.debit - l.credit, 0) === 0, { message: 'مجموع المدين لا يساوي مجموع الدائن', path: ['lines'] });
export type CreateJournalInput = z.infer<typeof createJournalSchema>;

export const lockPeriodSchema = z.object({ through: isoDateSchema });
export type LockPeriodInput = z.infer<typeof lockPeriodSchema>;

export const reportRangeSchema = z.object({ from: isoDateSchema.optional(), to: isoDateSchema.optional() });
export type ReportRange = z.infer<typeof reportRangeSchema>;

export const journalQuerySchema = reportRangeSchema.extend({
  accountId: z.uuid().optional(),
  cursor: z.string().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type JournalQuery = z.infer<typeof journalQuerySchema>;
