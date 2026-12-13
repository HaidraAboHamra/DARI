import { z } from 'zod';
import { CASH_IN_KINDS, TOPUP_CHANNELS } from '../domain/wallet';
import { VERTICALS } from '../enums';
import { phoneSchema } from './common';

const amount = z.coerce.number().int('المبلغ بالليرة دون كسور').positive('أدخل مبلغاً').max(1_000_000_000);
/** Client-made id of one attempt: a retried request (bad network) never moves money twice. */
const attemptKey = z.uuid();

export const createTopupSchema = z.object({
  channel: z.enum(TOPUP_CHANNELS),
  amount,
  /** The operation number from the transfer SMS. */
  reference: z
    .string()
    .trim()
    .min(4, 'أدخل رقم العملية من رسالة التحويل')
    .max(40)
    .regex(/^[A-Za-z0-9-]+$/, 'رقم العملية أرقام وحروف لاتينية فقط'),
});
export type CreateTopupInput = z.infer<typeof createTopupSchema>;

export const walletTransferSchema = z.object({ phone: phoneSchema, amount, note: z.string().trim().max(120).optional(), key: attemptKey });
export type WalletTransferInput = z.infer<typeof walletTransferSchema>;

/** An agent or a driver credits a customer who paid them cash. */
export const cashInSchema = z.object({ phone: phoneSchema, amount, key: attemptKey });
export type CashInInput = z.infer<typeof cashInSchema>;

export const walletLookupSchema = z.object({ phone: phoneSchema });

export const rejectTopupSchema = z.object({ reason: z.string().trim().min(3, 'اكتب سبب الرفض').max(200) });
export type RejectTopupInput = z.infer<typeof rejectTopupSchema>;

export const topupQuerySchema = z.object({ status: z.enum(['pending', 'approved', 'rejected']).optional() });

export const cashInPointSchema = z.object({
  phone: phoneSchema,
  kind: z.enum(CASH_IN_KINDS).default('agent'),
  label: z.string().trim().min(2).max(80),
  /** How far below zero the point may go (cash it holds for Dari until it settles at the office). */
  creditLimit: z.coerce.number().int().min(0).max(1_000_000_000).default(0),
});
export type CashInPointInput = z.infer<typeof cashInPointSchema>;

export const walletAdjustSchema = z.object({
  phone: phoneSchema,
  amount: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0 && Math.abs(n) <= 1_000_000_000, 'أدخل مبلغاً (سالب للخصم)'),
  reason: z.string().trim().min(3, 'اكتب السبب').max(200),
});
export type WalletAdjustInput = z.infer<typeof walletAdjustSchema>;

const channelSettings = z.object({ enabled: z.boolean(), account: z.string().trim().max(40), holder: z.string().trim().max(80) });
export const walletSettingsSchema = z
  .object({
    channels: z.object({ syriatel_cash: channelSettings, mtn_cash: channelSettings, sham_cash: channelSettings }),
    minTopup: z.number().int().min(0),
    maxTopup: z.number().int().positive(),
    dailyTransferLimit: z.number().int().min(0),
    dailyCashInLimit: z.number().int().min(0),
  })
  .refine((s) => s.maxTopup >= s.minTopup, { message: 'الحد الأعلى أصغر من الأدنى', path: ['maxTopup'] })
  .refine((s) => Object.values(s.channels).every((c) => !c.enabled || c.account.length >= 4), { message: 'أدخل رقم الحساب لكل قناة مفعّلة', path: ['channels'] });

const bps = z.coerce.number().int().min(0).max(5000);
export const commissionSettingsSchema = z.object({
  defaultBps: bps,
  byVertical: z.partialRecord(z.enum(VERTICALS), bps),
  byBusiness: z.record(z.uuid(), bps),
  businessCreditLimit: z.coerce.number().int().min(0).max(1_000_000_000),
});
