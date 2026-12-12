import { z } from 'zod';
import { LAYOUT_ITEM_TYPES, LAYOUT_KINDS, LAYOUT_TEMPLATES, layoutSeats, MAX_LAYOUT_ITEMS, MAX_LAYOUT_SEATS } from '../domain/seating';
import { phoneSchema } from './common';

const coord = z.number().finite().min(-5000).max(20000);
const shortId = z.string().regex(/^[A-Za-z0-9_]{1,24}$/, 'معرّف غير صالح');

export const layoutZoneSchema = z.object({
  id: shortId,
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  price: z.number().int().min(0).max(1e10).nullable(),
});

export const layoutItemSchema = z.object({
  id: shortId,
  type: z.enum(LAYOUT_ITEM_TYPES),
  x: coord,
  y: coord,
  rotation: z.number().finite().min(-360).max(360),
  label: z.string().trim().max(60),
  seats: z.number().int().min(0).max(200),
  w: z.number().finite().min(0).max(5000),
  h: z.number().finite().min(0).max(5000),
  zoneId: shortId.nullable(),
  wholeTable: z.boolean(),
});

export const seatingLayoutSchema = z
  .object({
    width: z.number().int().min(200).max(10000),
    height: z.number().int().min(200).max(10000),
    zones: z.array(layoutZoneSchema).max(20),
    items: z.array(layoutItemSchema).max(MAX_LAYOUT_ITEMS),
  })
  .superRefine((l, ctx) => {
    const ids = new Set<string>();
    for (const item of l.items) {
      if (ids.has(item.id)) ctx.addIssue({ code: 'custom', message: `عنصر مكرر: ${item.id}`, path: ['items'] });
      ids.add(item.id);
    }
    const zones = new Set(l.zones.map((z) => z.id));
    if (zones.size !== l.zones.length) ctx.addIssue({ code: 'custom', message: 'منطقة مكررة', path: ['zones'] });
    if (l.items.some((i) => i.zoneId && !zones.has(i.zoneId))) ctx.addIssue({ code: 'custom', message: 'عنصر مرتبط بمنطقة محذوفة', path: ['items'] });
    if (layoutSeats(l).length > MAX_LAYOUT_SEATS) ctx.addIssue({ code: 'custom', message: `الحد الأقصى ${MAX_LAYOUT_SEATS} مقعد`, path: ['items'] });
  });

export const saveVenueLayoutSchema = z.object({
  name: z.string().trim().min(2).max(80),
  kind: z.enum(LAYOUT_KINDS),
  layout: seatingLayoutSchema,
});
export type SaveVenueLayoutInput = z.infer<typeof saveVenueLayoutSchema>;

export const layoutFromTemplateSchema = z.object({ template: z.enum(LAYOUT_TEMPLATES), name: z.string().trim().min(2).max(80).optional() });
export type LayoutFromTemplateInput = z.infer<typeof layoutFromTemplateSchema>;

/** Puts a plan on an event: a copy of the saved layout, so later edits to the library do not move sold seats. */
export const setEventSeatingSchema = z.object({
  layoutId: z.uuid().nullable(),
  /** Customers pick their seat when buying (needs the «seating» service). */
  seatSelection: z.boolean().default(true),
});
export type SetEventSeatingInput = z.infer<typeof setEventSeatingSchema>;

const seatKey = z.string().regex(/^[A-Za-z0-9_]{1,24}-\d{1,3}$/, 'مقعد غير صالح');

/** The organizer's hand on one or more seats: a named guest, blocked (not for sale), or free again. */
export const assignSeatsSchema = z
  .object({
    seats: z.array(seatKey).min(1).max(200),
    action: z.enum(['assign', 'block', 'free']),
    guestName: z.string().trim().min(1).max(80).optional(),
    guestPhone: phoneSchema.optional(),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.action !== 'assign' || v.guestName, { message: 'اكتب اسم الضيف', path: ['guestName'] });
export type AssignSeatsInput = z.infer<typeof assignSeatsSchema>;

export { seatKey as seatKeySchema };
