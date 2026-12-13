import { z } from 'zod';
import { PROMO_PLACEMENTS, PROMO_TONES, REFERRAL_CODE_LENGTH, WITHDRAWAL_CHANNELS, WITHDRAWAL_STATUSES } from '../domain/growth';

const amount = z.coerce.number().int().positive().max(1_000_000_000);

export const withdrawalRequestSchema = z.object({
  amount,
  channel: z.enum(WITHDRAWAL_CHANNELS),
  /** Mobile-wallet number; ignored for office cash. */
  account: z.string().trim().max(40).default(''),
  /** Withdraw from a business wallet (owner/manager) instead of the personal one. */
  businessId: z.string().uuid().optional(),
});
export type WithdrawalRequestInput = z.infer<typeof withdrawalRequestSchema>;

export const withdrawalsQuerySchema = z.object({ status: z.enum(WITHDRAWAL_STATUSES).optional() });
export const withdrawalPaySchema = z.object({ reference: z.string().trim().max(80).optional() });
export const withdrawalRejectSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const withdrawalSettingsSchema = z.object({ minAmount: amount, maxPending: z.coerce.number().int().min(1).max(10) });

export const redeemReferralSchema = z.object({ code: z.string().trim().toUpperCase().length(REFERRAL_CODE_LENGTH) });
export const referralSettingsSchema = z.object({
  enabled: z.boolean(),
  inviterReward: z.coerce.number().int().min(0).max(1_000_000),
  inviteeReward: z.coerce.number().int().min(0).max(1_000_000),
  redeemWithinDays: z.coerce.number().int().min(1).max(365),
  maxRewardsPerInviter: z.coerce.number().int().min(1).max(10_000),
});

const href = z.string().trim().max(300).refine((v) => v.startsWith('/') || /^https?:\/\//.test(v), 'رابط يبدأ بـ / أو http');
export const promoBannerSchema = z.object({
  placement: z.enum(PROMO_PLACEMENTS),
  title: z.string().trim().min(2).max(80),
  subtitle: z.string().trim().max(160).nullish(),
  imageUrl: z.string().trim().url().max(500).nullish(),
  href: href.nullish(),
  tone: z.enum(PROMO_TONES).default('navy'),
  businessId: z.string().uuid().nullish(),
  startsAt: z.coerce.date().nullish(),
  endsAt: z.coerce.date().nullish(),
  active: z.boolean().default(true),
  sort: z.coerce.number().int().min(0).max(999).default(0),
});
export type PromoBannerInput = z.infer<typeof promoBannerSchema>;
export const promoQuerySchema = z.object({ placement: z.enum(PROMO_PLACEMENTS).default('home'), city: z.string().optional() });
