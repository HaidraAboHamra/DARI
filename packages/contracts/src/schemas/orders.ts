import { ORDER_PAYMENTS } from '../domain/commissions';
import { z } from 'zod';
import { FULFILLMENT_TYPES, ORDER_STATUSES } from '../enums';
import { cursorQuerySchema, geoPointSchema, idSchema, placeSchema } from './common';

const orderItems = z
  .array(
    z.object({
      productId: idSchema,
      quantity: z.number().int().min(1).max(99),
      /** Selected option choice ids (see Product.options). */
      choices: z.array(z.string().trim().max(40)).max(40).default([]),
      /** Kitchen note for this line, e.g. «بدون بصل». */
      note: z.string().trim().max(200).optional(),
    }),
  )
  .min(1)
  .max(50);

export const createOrderSchema = z
  .object({
    businessId: idSchema,
    items: orderItems,
    fulfillment: z.enum(FULFILLMENT_TYPES),
    address: placeSchema.optional(),
    notes: z.string().trim().max(500).optional(),
    couponCode: z.string().trim().toUpperCase().max(20).optional(),
    /** Cash on delivery, or paid now from the Dari wallet (held until the order completes). */
    payment: z.enum(ORDER_PAYMENTS).default('cash'),
    /** Order ahead (see SCHEDULE); omitted = now. */
    scheduledFor: z.coerce.date().optional(),
  })
  .refine((o) => o.fulfillment === 'pickup' || o.address !== undefined, {
    message: 'عنوان التوصيل مطلوب',
    path: ['address'],
  })
  .refine((o) => new Set(o.items.map(lineKey)).size === o.items.length, {
    message: 'منتج مكرر في الطلب',
    path: ['items'],
  });
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type CreateOrderItemInput = z.input<typeof createOrderSchema>['items'][number];

/** The price of a cart before ordering it. Works for a visitor too. */
export const orderQuoteSchema = z.object({
  businessId: idSchema,
  items: orderItems,
  fulfillment: z.enum(FULFILLMENT_TYPES),
  location: geoPointSchema.optional(),
  couponCode: z.string().trim().toUpperCase().max(20).optional(),
  scheduledFor: z.coerce.date().optional(),
});
export type OrderQuoteInput = z.infer<typeof orderQuoteSchema>;
/** As a client sends it. */
export type OrderQuoteRequest = z.input<typeof orderQuoteSchema>;

/** The same product with different choices or notes is a different line. */
export function lineKey(item: { productId: string; choices?: readonly string[]; note?: string }): string {
  return [item.productId, [...(item.choices ?? [])].sort().join('+'), item.note?.trim() ?? ''].join('|');
}

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  reason: z.string().trim().max(300).optional(),
});
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

export const listOrdersQuerySchema = cursorQuerySchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
});
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
