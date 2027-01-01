import { z } from 'zod';
import { COUPON_KINDS, FAVORITE_TYPES, PAYMENT_METHODS, PLAN_IDS, PLATFORM_ROLES } from '../enums';
import { PLATFORM_PERMISSIONS, STAFF_ROLES } from '../domain/platform-permissions';
import { phoneSchema } from './common';
import { idSchema, moneySchema } from './common';

export const createCouponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{3,20}$/, 'أحرف لاتينية وأرقام فقط'),
    title: z.string().trim().min(2).max(120),
    kind: z.enum(COUPON_KINDS),
    /** Percent, or stored units; 0 for a free-delivery code. */
    value: z.number().int().min(0),
    minOrder: moneySchema.default(0),
    maxDiscount: moneySchema.nullable().default(null),
    maxUses: z.number().int().positive().nullable().default(null),
    /** Uses per customer, and only on a customer's first order. */
    perUser: z.number().int().positive().nullable().default(null),
    firstOrder: z.boolean().default(false),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
    isPublic: z.boolean().default(true),
  })
  .refine((c) => c.kind !== 'percent' || c.value <= 90, { message: 'الخصم لا يتجاوز 90٪', path: ['value'] })
  .refine((c) => c.kind === 'free_delivery' || c.value > 0, { message: 'أدخل قيمة الخصم', path: ['value'] });
export type CreateCouponInput = z.input<typeof createCouponSchema>;

export const validateCouponSchema = z.object({ businessId: idSchema, code: z.string().trim().toUpperCase().max(20), subtotal: moneySchema });

export const createBroadcastSchema = z.object({
  title: z.string().trim().min(3).max(100),
  body: z.string().trim().min(5).max(400),
});
export type CreateBroadcastInput = z.infer<typeof createBroadcastSchema>;

export const favoriteSchema = z.object({ entityType: z.enum(FAVORITE_TYPES), entityId: idSchema });
export type FavoriteInput = z.infer<typeof favoriteSchema>;

export const setRoleSchema = z.object({ role: z.enum(PLATFORM_ROLES) });

/** An employee's access: a preset role, plus individually ticked permissions (for role `staff`, only those). */
export const setAccessSchema = z.object({
  role: z.enum(PLATFORM_ROLES),
  permissions: z.array(z.enum(PLATFORM_PERMISSIONS)).max(64).default([]),
});
export type SetAccessInput = z.infer<typeof setAccessSchema>;

export const addStaffSchema = setAccessSchema.extend({
  phone: phoneSchema,
  name: z.string().trim().min(2).max(80).optional(),
});
export type AddStaffInput = z.infer<typeof addStaffSchema>;

/** Inviting by link needs no phone number: the person types their own. */
export const inviteStaffSchema = setAccessSchema.extend({ role: z.enum(STAFF_ROLES), name: z.string().trim().min(2).max(80) });
export type InviteStaffInput = z.infer<typeof inviteStaffSchema>;

export const recordPaymentSchema = z.object({
  plan: z.enum(PLAN_IDS).exclude(['free']),
  months: z.number().int().min(1).max(24),
  amount: moneySchema,
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().min(8).max(80).optional(),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const featureSchema = z.object({ days: z.number().int().min(0).max(365) });
