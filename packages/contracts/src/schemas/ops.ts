import { z } from 'zod';
import { ADMIN_ORDER_FILTERS, OVERVIEW_RANGES } from '../domain/ops';
import { STAFF_NOTE_ENTITIES, SUPPORT_CATEGORIES, SUPPORT_PRIORITIES, SUPPORT_STATUSES } from '../domain/support';
import { ORDER_PAYMENTS } from '../domain/commissions';
import { phoneSchema } from './common';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ بصيغة YYYY-MM-DD');
const limit = z.coerce.number().int().min(1).max(100).default(30);
const q = z.string().trim().max(80).optional();
const reason = z.string().trim().min(3, 'اكتب السبب').max(300);

/** A date range: a preset, or an explicit from/to (inclusive days, Damascus time). */
export const overviewRangeSchema = z.object({
  range: z.enum(OVERVIEW_RANGES).optional(),
  from: day.optional(),
  to: day.optional(),
});
export type OverviewRangeQuery = z.infer<typeof overviewRangeSchema>;

export const adminOrdersQuerySchema = z.object({
  filter: z.enum(ADMIN_ORDER_FILTERS).default('active'),
  q,
  businessId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  payment: z.enum(ORDER_PAYMENTS).optional(),
  from: day.optional(),
  to: day.optional(),
  cursor: z.string().optional(),
  limit,
});
export type AdminOrdersQuery = z.infer<typeof adminOrdersQuerySchema>;

export const adminOrderCancelSchema = z.object({ reason });
export const adminReassignSchema = z.object({
  /** The courier's phone; empty sends the delivery back to the open board. */
  phone: z.union([phoneSchema, z.literal('')]).default(''),
});
export type AdminReassignInput = z.infer<typeof adminReassignSchema>;

export const compensateSchema = z.object({
  amount: z.coerce.number().int().min(1, 'أدخل مبلغاً').max(10_000_000),
  reason,
});
export type CompensateInput = z.infer<typeof compensateSchema>;

export const suspendSchema = z.object({ reason });

export const staffNoteSchema = z.object({
  entityType: z.enum(STAFF_NOTE_ENTITIES),
  entityId: z.string().uuid(),
  body: z.string().trim().min(2, 'اكتب الملاحظة').max(1000),
});
export type StaffNoteInput = z.infer<typeof staffNoteSchema>;

export const supportCreateSchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES),
  subject: z.string().trim().min(3, 'اكتب عنواناً قصيراً').max(120),
  body: z.string().trim().min(5, 'اشرح المشكلة').max(2000),
  orderId: z.string().uuid().optional(),
  rideId: z.string().uuid().optional(),
});
export type SupportCreateInput = z.infer<typeof supportCreateSchema>;

export const supportReplySchema = z.object({
  body: z.string().trim().min(1, 'اكتب الرد').max(2000),
  internal: z.coerce.boolean().default(false),
});
export type SupportReplyInput = z.infer<typeof supportReplySchema>;

export const supportUpdateSchema = z
  .object({
    status: z.enum(SUPPORT_STATUSES).optional(),
    priority: z.enum(SUPPORT_PRIORITIES).optional(),
    assigneeId: z.string().uuid().nullable().optional(),
  })
  .refine((v) => v.status || v.priority || v.assigneeId !== undefined, 'لا يوجد تغيير');
export type SupportUpdateInput = z.infer<typeof supportUpdateSchema>;

export const supportQuerySchema = z.object({
  status: z.union([z.enum(SUPPORT_STATUSES), z.literal('active'), z.literal('all')]).default('active'),
  priority: z.enum(SUPPORT_PRIORITIES).optional(),
  category: z.enum(SUPPORT_CATEGORIES).optional(),
  assignee: z.enum(['me', 'none']).optional(),
  overdue: z.coerce.boolean().optional(),
  q,
  cursor: z.string().optional(),
  limit,
});
export type SupportQuery = z.infer<typeof supportQuerySchema>;
