import { z } from 'zod';
import { MERCHANT_SERVICES } from '../domain/merchant-services';
import { PAYMENT_METHODS, PLAN_IDS, SUBSCRIPTION_REQUEST_STATUSES } from '../enums';
import { moneySchema } from './common';

const months = z.number().int().min(1).max(24);
const note = z.string().trim().max(500).optional();

/** A merchant asks Dari to activate a plan or an add-on; staff activate it after payment. */
export const createSubscriptionRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('plan'), plan: z.enum(PLAN_IDS).exclude(['free']), months, note }),
  z.object({ kind: z.literal('addon'), service: z.enum(MERCHANT_SERVICES), months, note }),
]);
export type CreateSubscriptionRequestInput = z.infer<typeof createSubscriptionRequestSchema>;

const payment = {
  amount: moneySchema,
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional(),
};

/** Approving records the payment (amount 0 = free trial/gift) and activates the item. */
export const approveSubscriptionRequestSchema = z.object({ ...payment, months: months.optional() });
export type ApproveSubscriptionRequestInput = z.infer<typeof approveSubscriptionRequestSchema>;

export const declineSubscriptionRequestSchema = z.object({ note: z.string().trim().min(2).max(500) });
export type DeclineSubscriptionRequestInput = z.infer<typeof declineSubscriptionRequestSchema>;

export const activateAddonSchema = z.object({ service: z.enum(MERCHANT_SERVICES), months, ...payment });
export type ActivateAddonInput = z.infer<typeof activateAddonSchema>;

/** Dari turns a service on or off for one business, whatever its plan; null goes back to the plan. */
export const serviceSwitchSchema = z.object({ enabled: z.boolean().nullable(), note: z.string().trim().max(300).optional() });
export type ServiceSwitchInput = z.infer<typeof serviceSwitchSchema>;

export const subscriptionRequestQuerySchema = z.object({ status: z.enum(SUBSCRIPTION_REQUEST_STATUSES).optional() });
