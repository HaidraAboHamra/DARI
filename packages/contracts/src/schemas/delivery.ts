import { z } from 'zod';
import { ORDER_PAYMENTS } from '../domain/commissions';
import { COURIER_CASH_MODES, COURIER_STEPS, COURIER_VEHICLES, DELIVERY_FAIL_REASONS, DELIVERY_PAYERS, DELIVERY_PROVIDERS } from '../domain/delivery';
import { DELIVERY_STATUSES, DELIVERY_TASK_TYPES } from '../enums';
import { cursorQuerySchema, geoPointSchema, idSchema, placeSchema, urlSchema } from './common';

/** «اطلب أي شيء»: send something, fetch it, or have it bought. */
export const createDeliverySchema = z
  .object({
    citySlug: z.string().trim().min(2).max(60),
    type: z.enum(DELIVERY_TASK_TYPES).exclude(['merchant_to_citizen']),
    pickup: placeSchema,
    dropoff: placeSchema,
    itemDescription: z.string().trim().min(2, 'اكتب ما تريده').max(500),
    notes: z.string().trim().max(500).optional(),
    scheduledFor: z.coerce.date().optional(),
    payment: z.enum(ORDER_PAYMENTS).default('cash'),
    /** Cash parcels: where the courier takes the fee. */
    payer: z.enum(DELIVERY_PAYERS).optional(),
    /** «اشترِ لي»: the most the goods may cost. */
    budget: z.number().int().positive().max(100_000_000).optional(),
    /** Client-made id of this request: a retry never sends two couriers. */
    key: z.uuid().optional(),
  })
  .refine((d) => d.type !== 'buy_for_me' || d.budget !== undefined, { message: 'حدد أعلى مبلغ للشراء', path: ['budget'] });
export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;

export const errandQuoteSchema = z.object({
  citySlug: z.string().trim().min(2).max(60),
  pickup: geoPointSchema.optional(),
  dropoff: geoPointSchema.optional(),
});
export type ErrandQuoteInput = z.infer<typeof errandQuoteSchema>;

const code = z.string().trim().regex(/^\d{4}$/, 'الرمز أربعة أرقام');

export const updateDeliveryStatusSchema = z.object({ status: z.enum(DELIVERY_STATUSES), code: code.optional() });
export type UpdateDeliveryStatusInput = z.infer<typeof updateDeliveryStatusSchema>;

export const courierStepSchema = z.object({
  step: z.enum(COURIER_STEPS),
  /** The receiver's four digits, or a photo of the handover when they cannot give them. */
  code: code.optional(),
  proofUrl: urlSchema.optional(),
  reason: z.enum(DELIVERY_FAIL_REASONS).optional(),
});
export type CourierStepInput = z.infer<typeof courierStepSchema>;

export const courierApplySchema = z.object({
  citySlug: z.string().trim().min(2).max(60),
  vehicle: z.enum(COURIER_VEHICLES),
  plate: z.string().trim().max(20).optional(),
  photoUrl: urlSchema.optional(),
});
export type CourierApplyInput = z.infer<typeof courierApplySchema>;

/** The courier app's heartbeat: where they are, and whether they take work. */
export const courierPingSchema = z.object({ lat: geoPointSchema.shape.lat, lng: geoPointSchema.shape.lng, online: z.boolean().optional() });
export type CourierPingInput = z.infer<typeof courierPingSchema>;

export const courierOnlineSchema = z.object({ online: z.boolean() });

export const deliveryReceiptSchema = z.object({
  amount: z.number().int().positive('أدخل مبلغ الفاتورة').max(100_000_000),
  url: urlSchema.optional(),
});
export type DeliveryReceiptInput = z.infer<typeof deliveryReceiptSchema>;

export const deliveryReasonSchema = z.object({ reason: z.string().trim().max(200).optional() });
export const deliveryRateSchema = z.object({ stars: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(300).optional() });
export type DeliveryRateInput = z.infer<typeof deliveryRateSchema>;

export const deliveryMessageSchema = z
  .object({ body: z.string().trim().max(500).default(''), photoUrl: urlSchema.optional() })
  .refine((m) => m.body.length > 0 || m.photoUrl !== undefined, { message: 'اكتب رسالة', path: ['body'] });
export type DeliveryMessageInput = z.infer<typeof deliveryMessageSchema>;

/** The shop decides who brings one order: Dari, itself, or a member of its team. */
export const orderDeliverySchema = z.object({ provider: z.enum(DELIVERY_PROVIDERS), courierId: idSchema.nullable().optional() });
export type OrderDeliveryInput = z.infer<typeof orderDeliverySchema>;

// ── Operations ───────────────────────────────────────────────────────────────────────────────

const amount = z.coerce.number().int().min(0).max(100_000_000);

export const couriersQuerySchema = z.object({ status: z.enum(['pending', 'approved', 'suspended', 'rejected']).optional() });

export const courierUpdateSchema = z
  .object({
    status: z.enum(['approved', 'rejected', 'suspended']),
    note: z.string().trim().max(200),
    cashMode: z.enum(COURIER_CASH_MODES),
    cashLimit: amount,
    vehicle: z.enum(COURIER_VEHICLES),
  })
  .partial();
export type CourierUpdateInput = z.infer<typeof courierUpdateSchema>;

export const courierSettleSchema = z.object({ amount: z.coerce.number().int().positive('أدخل المبلغ').max(100_000_000), key: z.uuid() });
export type CourierSettleInput = z.infer<typeof courierSettleSchema>;

export const ADMIN_DELIVERY_FILTERS = ['live', 'unassigned', 'failed', 'done', 'all'] as const;
export type AdminDeliveryFilter = (typeof ADMIN_DELIVERY_FILTERS)[number];
export const adminDeliveriesQuerySchema = cursorQuerySchema.extend({ filter: z.enum(ADMIN_DELIVERY_FILTERS).default('live') });
export type AdminDeliveriesQuery = z.infer<typeof adminDeliveriesQuerySchema>;

/** Null sends the delivery back to the automatic search. */
export const deliveryAssignSchema = z.object({ courierId: idSchema.nullable() });
export type DeliveryAssignInput = z.infer<typeof deliveryAssignSchema>;

/** After a failed handover: try again, or the goods went back and the money is returned. */
export const deliveryResolveSchema = z.object({
  outcome: z.enum(['retry', 'returned']),
  /** Pay the courier for the trip he made, from Dari's own account. */
  payCourier: z.boolean().default(false),
});
export type DeliveryResolveInput = z.infer<typeof deliveryResolveSchema>;

export const deliverySettingsSchema = z.object({
  offerSeconds: z.coerce.number().int().min(10).max(180),
  radiiKm: z.array(z.coerce.number().min(0.5).max(50)).min(1).max(6),
  stepSeconds: z.coerce.number().int().min(5).max(300),
  maxActive: z.coerce.number().int().min(1).max(10),
  alertMinutes: z.coerce.number().int().min(1).max(60),
  commissionBps: z.coerce.number().int().min(0).max(5000),
  cashLimit: amount,
  maxBudget: amount,
  newCustomerBudget: amount,
  unansweredMinutes: z.coerce.number().int().min(5).max(240),
});
