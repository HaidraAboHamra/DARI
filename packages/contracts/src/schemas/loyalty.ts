import { z } from 'zod';
import { placeSchema } from './common';

const units = z.coerce.number().int().min(0).max(100_000_000);
const some = units.min(1, 'أدخل قيمة أكبر من صفر');

export const loyaltySettingsSchema = z.object({
  points: z.object({ enabled: z.boolean(), earnEvery: some, value: some, minRedeem: z.coerce.number().int().min(1).max(1_000_000) }),
  plus: z.object({
    enabled: z.boolean(),
    price: some,
    days: z.coerce.number().int().min(1).max(366),
    freeFrom: units,
    maxPerOrder: some,
    pointsTimes: z.coerce.number().int().min(1).max(10),
  }),
});

/** `key` is made by the client once per tap, so a retry never pays twice. */
export const redeemPointsSchema = z.object({ points: z.coerce.number().int().positive('أدخل عدد النقاط').max(100_000_000), key: z.uuid() });
export type RedeemPointsInput = z.infer<typeof redeemPointsSchema>;

export const plusSubscribeSchema = z.object({ key: z.uuid(), autoRenew: z.boolean().default(false) });
export type PlusSubscribeInput = z.infer<typeof plusSubscribeSchema>;
export const plusRenewSchema = z.object({ autoRenew: z.boolean() });

/** «البيت», «العمل»: an address kept for next time. */
export const savedAddressSchema = z.object({
  label: z.string().trim().min(1, 'سمِّ العنوان').max(40),
  place: placeSchema,
  isDefault: z.boolean().default(false),
});
export type SavedAddressInput = z.input<typeof savedAddressSchema>;
export const MAX_SAVED_ADDRESSES = 12;
