import { z } from 'zod';
import { MAX_VARIANTS, SCALE_MODES, SCALE_PREFIX_CHOICES } from '../domain/retail';

export const scaleSettingsSchema = z.object({
  enabled: z.boolean(),
  prefixes: z.array(z.enum(SCALE_PREFIX_CHOICES)).min(1, 'اختر بادئة واحدة على الأقل').max(9),
  pluLength: z.union([z.literal(4), z.literal(5), z.literal(6)]),
  mode: z.enum(SCALE_MODES),
  priceFactor: z.union([z.literal(1), z.literal(10), z.literal(100), z.literal(1000)]),
});
export type ScaleSettingsInput = z.infer<typeof scaleSettingsSchema>;

export const retailSettingsSchema = z.object({ scale: scaleSettingsSchema });
export type RetailSettingsInput = z.infer<typeof retailSettingsSchema>;

const axisValue = z.string().trim().min(1).max(16);
const axis = z
  .array(axisValue)
  .max(30)
  .refine((a) => new Set(a).size === a.length, 'قيم مكررة');

/** Creates the missing size × colour children of a product (existing ones stay as they are). */
export const generateVariantsSchema = z
  .object({
    sizes: axis.default([]),
    colors: axis.default([]),
    /** Price of the new children; defaults to the parent's. */
    price: z.coerce.number().int().min(0).max(1e10).optional(),
    /** Give every new child an in-store EAN-13 (prefix 20) for printed labels. */
    barcodes: z.boolean().default(true),
  })
  .refine((v) => v.sizes.length || v.colors.length, 'أدخل المقاسات أو الألوان')
  .refine((v) => Math.max(1, v.sizes.length) * Math.max(1, v.colors.length) <= MAX_VARIANTS, `الحد ${MAX_VARIANTS} خياراً للمنتج الواحد`);
export type GenerateVariantsInput = z.input<typeof generateVariantsSchema>;
