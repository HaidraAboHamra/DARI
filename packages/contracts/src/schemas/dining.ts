import { z } from 'zod';
import { DINING_COURSES, DINING_REQUESTS } from '../domain/dining';
import { posPaymentSchema } from './pos';

const idText = z.string().trim().regex(/^[A-Za-z0-9_-]{1,24}$/);
const reason = z.string().trim().min(2).max(200);

export const diningStationSchema = z.object({ id: idText, name: z.string().trim().min(1).max(30) });

export const diningSettingsSchema = z
  .object({
    layoutId: z.uuid().nullable(),
    stations: z.array(diningStationSchema).min(1).max(10),
    routes: z.record(z.string().trim().max(60), idText).default({}),
    qrOrdering: z.boolean().default(true),
  })
  .refine((s) => new Set(s.stations.map((x) => x.id)).size === s.stations.length, { message: 'معرّفات المحطات مكررة', path: ['stations'] })
  .refine((s) => Object.values(s.routes).every((id) => s.stations.some((x) => x.id === id)), { message: 'قسم موجّه لمحطة غير موجودة', path: ['routes'] });
export type DiningSettingsInput = z.infer<typeof diningSettingsSchema>;

export const openTabSchema = z.object({
  tableId: idText,
  guests: z.coerce.number().int().min(1).max(60).default(2),
});
export type OpenTabInput = z.infer<typeof openTabSchema>;

export const diningLineSchema = z.object({
  productId: z.uuid(),
  qty: z.coerce.number().int().min(1).max(50),
  /** Option choice ids (see Product.options). */
  choices: z.array(z.string().trim().max(40)).max(40).default([]),
  note: z.string().trim().max(200).optional(),
  course: z.union(DINING_COURSES.map((c) => z.literal(c)) as [z.ZodLiteral<1>, z.ZodLiteral<2>, z.ZodLiteral<3>]).default(1),
});
export type DiningLineInput = z.infer<typeof diningLineSchema>;

export const addDiningItemsSchema = z.object({ items: z.array(diningLineSchema).min(1).max(60) });
export type AddDiningItemsInput = z.infer<typeof addDiningItemsSchema>;

export const fireCourseSchema = z.object({ course: z.union([z.literal(2), z.literal(3)]) });

export const voidItemSchema = z.object({ reason: reason.optional() });

export const serveItemsSchema = z.object({ itemIds: z.array(z.uuid()).min(1).max(100) });

export const moveTabSchema = z.object({ tableId: idText });

export const settleTabSchema = z.object({
  registerId: z.uuid(),
  /** SYP off the whole check. */
  discount: z.coerce.number().int().min(0).max(1e12).default(0),
  payments: z.array(posPaymentSchema).min(1).max(6),
  partyId: z.uuid().optional(),
  rate: z.coerce.number().positive().max(10_000_000).optional(),
});
export type SettleTabInput = z.infer<typeof settleTabSchema>;

export const kdsQuerySchema = z.object({ station: idText.optional() });
export const bumpSchema = z.object({ itemIds: z.array(z.uuid()).min(1).max(100), status: z.enum(['ready', 'fired']).default('ready') });
export type BumpInput = z.infer<typeof bumpSchema>;

/** A guest ordering from the table's QR page. */
export const guestOrderSchema = z.object({
  items: z
    .array(diningLineSchema.omit({ course: true }))
    .min(1)
    .max(30),
});
export type GuestOrderInput = z.infer<typeof guestOrderSchema>;

export const guestRequestSchema = z.object({ kind: z.enum(DINING_REQUESTS) });

export const tableCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{16,40}$/);
