import { z } from 'zod';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, LEDGER_KINDS, PAYMENT_METHODS, TASK_STATUSES } from '../enums';
import { FULL_SHARE_BPS } from '../domain/profit-sharing';
import { idSchema, moneySchema, phoneSchema } from './common';

export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'الشهر بصيغة YYYY-MM');
export const calendarDateSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'التاريخ بصيغة YYYY-MM-DD');
const shareBpsSchema = z.number().int().min(0).max(FULL_SHARE_BPS);

export const createDepartmentSchema = z.object({ name: z.string().trim().min(2).max(60), shareBps: shareBpsSchema.default(0) });
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = z.object({ name: z.string().trim().min(2).max(60).optional(), active: z.boolean().optional() });
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;

/** Shares of all active departments at once; they must add up to 100 %. */
export const setSharesSchema = z
  .object({ shares: z.array(z.object({ departmentId: idSchema, shareBps: shareBpsSchema })).min(1).max(20) })
  .refine((v) => v.shares.reduce((a, s) => a + s.shareBps, 0) === FULL_SHARE_BPS, { message: 'مجموع النسب يجب أن يكون 100٪', path: ['shares'] });
export type SetSharesInput = z.infer<typeof setSharesSchema>;

export const addTeamMemberSchema = z.object({
  phone: phoneSchema,
  name: z.string().trim().min(2).max(80).optional(),
  departmentId: idSchema,
  isHead: z.boolean().default(false),
});
export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;

export const updateTeamMemberSchema = z.object({ isHead: z.boolean().optional(), active: z.boolean().optional() });
export type UpdateTeamMemberInput = z.infer<typeof updateTeamMemberSchema>;

const taskFields = {
  title: z.string().trim().min(3).max(160),
  details: z.string().trim().max(2000).optional(),
  points: z.number().int().min(1).max(100),
  doneOn: calendarDateSchema,
};
export const createTaskSchema = z.object({ departmentId: idSchema, assigneeId: idSchema.optional(), ...taskFields });
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  title: taskFields.title.optional(),
  details: taskFields.details,
  points: taskFields.points.optional(),
  doneOn: taskFields.doneOn.optional(),
});
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const reviewTaskSchema = z.object({ decision: z.enum(['approved', 'rejected']), note: z.string().trim().max(300).optional() });
export type ReviewTaskInput = z.infer<typeof reviewTaskSchema>;

export const taskQuerySchema = z.object({
  month: monthSchema.optional(),
  departmentId: idSchema.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  assigneeId: idSchema.optional(),
  mine: z.coerce.boolean().optional(),
});
export type TaskQuery = z.infer<typeof taskQuerySchema>;

export const createLedgerEntrySchema = z
  .object({
    kind: z.enum(LEDGER_KINDS),
    category: z.enum([...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES]),
    amount: moneySchema.refine((n) => n > 0, 'المبلغ يجب أن يكون أكبر من صفر'),
    occurredOn: calendarDateSchema,
    method: z.enum(PAYMENT_METHODS),
    counterparty: z.string().trim().max(120).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .refine((v) => (v.kind === 'income' ? (INCOME_CATEGORIES as readonly string[]) : (EXPENSE_CATEGORIES as readonly string[])).includes(v.category), {
    message: 'التصنيف لا يناسب نوع الحركة',
    path: ['category'],
  });
export type CreateLedgerEntryInput = z.infer<typeof createLedgerEntrySchema>;

export const ledgerQuerySchema = z.object({ month: monthSchema, kind: z.enum(LEDGER_KINDS).optional() });

export const createPayoutSchema = z.object({
  userId: idSchema,
  amount: moneySchema.refine((n) => n > 0, 'المبلغ يجب أن يكون أكبر من صفر'),
  method: z.enum(PAYMENT_METHODS),
  paidOn: calendarDateSchema,
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional(),
});
export type CreatePayoutInput = z.infer<typeof createPayoutSchema>;
