import { z } from 'zod';
import { BUNDLE_ID_PATTERN, PAID_PLAN_IDS } from '../domain/billing-catalog';
import { MERCHANT_AUDIENCES, MERCHANT_SERVICES } from '../domain/merchant-services';
import { PAYMENT_METHODS, PLAN_IDS, SUBSCRIPTION_REQUEST_STATUSES } from '../enums';
import { moneySchema } from './common';

const months = z.number().int().min(1).max(24);
const note = z.string().trim().max(500).optional();

/** A merchant asks Dari to activate a plan or an add-on; staff activate it after payment. */
export const createSubscriptionRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('plan'), plan: z.enum(PLAN_IDS).exclude(['free']), months, note }),
  z.object({ kind: z.literal('addon'), service: z.enum(MERCHANT_SERVICES), months, note }),
  z.object({ kind: z.literal('bundle'), bundleId: z.string().regex(BUNDLE_ID_PATTERN), months, note }),
]);
export type CreateSubscriptionRequestInput = z.infer<typeof createSubscriptionRequestSchema>;

const payment = {
  amount: moneySchema,
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional(),
  /** Same key twice = the same payment: a retried or double-clicked submit never charges twice. */
  idempotencyKey: z.string().trim().min(8).max(80).optional(),
};

/** Approving records the payment (amount 0 = free trial/gift) and activates the item. */
export const approveSubscriptionRequestSchema = z.object({ ...payment, months: months.optional() });
export type ApproveSubscriptionRequestInput = z.infer<typeof approveSubscriptionRequestSchema>;

export const declineSubscriptionRequestSchema = z.object({ note: z.string().trim().min(2).max(500) });
export type DeclineSubscriptionRequestInput = z.infer<typeof declineSubscriptionRequestSchema>;

export const activateAddonSchema = z.object({ service: z.enum(MERCHANT_SERVICES), months, ...payment });
export type ActivateAddonInput = z.infer<typeof activateAddonSchema>;

/** Dari turns a service on or off for one business, whatever its plan; null goes back to the plan. */
export const serviceSwitchSchema = z.object({
  enabled: z.boolean().nullable(),
  note: z.string().trim().max(300).optional(),
  /** A temporary grant or suspension: back to the plan after this moment. */
  until: z.iso.datetime({ offset: true }).optional(),
});
export type ServiceSwitchInput = z.infer<typeof serviceSwitchSchema>;

export const subscriptionRequestQuerySchema = z.object({ status: z.enum(SUBSCRIPTION_REQUEST_STATUSES).optional() });

export const activateBundleSchema = z.object({ bundleId: z.string().regex(BUNDLE_ID_PATTERN), months, ...payment });
export type ActivateBundleInput = z.infer<typeof activateBundleSchema>;

export const startTrialSchema = z.object({ service: z.enum(MERCHANT_SERVICES) });
export type StartTrialInput = z.infer<typeof startTrialSchema>;

const price = z.number().int().min(0).max(100_000_000);
const percent = z.number().int().min(0).max(90);
const productPriceSchema = z.object({
  monthlyPrice: price,
  quarterlyDiscount: percent,
  annualDiscount: percent,
  trialDays: z.number().int().min(0).max(90),
  active: z.boolean(),
});

export const billingCatalogSchema = z
  .object({
    plans: z.object(Object.fromEntries(PAID_PLAN_IDS.map((p) => [p, productPriceSchema])) as Record<(typeof PAID_PLAN_IDS)[number], typeof productPriceSchema>),
    services: z.object(Object.fromEntries(MERCHANT_SERVICES.map((s) => [s, productPriceSchema])) as Record<(typeof MERCHANT_SERVICES)[number], typeof productPriceSchema>),
    bundles: z
      .array(
        productPriceSchema.extend({
          id: z.string().regex(BUNDLE_ID_PATTERN, 'المعرّف: أحرف إنجليزية صغيرة وأرقام وشرطات'),
          nameAr: z.string().trim().min(2).max(60),
          description: z.string().trim().max(300),
          services: z.array(z.enum(MERCHANT_SERVICES)).min(2, 'الحزمة تجمع خدمتين على الأقل').max(MERCHANT_SERVICES.length),
          audiences: z.array(z.enum(MERCHANT_AUDIENCES)),
        }),
      )
      .max(30),
  })
  .refine((c) => new Set(c.bundles.map((b) => b.id)).size === c.bundles.length, { message: 'معرّف الحزمة مكرر', path: ['bundles'] });
export type BillingCatalogInput = z.infer<typeof billingCatalogSchema>;
