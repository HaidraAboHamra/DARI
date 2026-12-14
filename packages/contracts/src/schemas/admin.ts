import { z } from 'zod';
import { BUSINESS_STATUSES, PLAN_IDS, PLATFORM_ROLES } from '../enums';

const q = z.string().trim().max(80).optional();
const limit = z.coerce.number().int().min(1).max(100).default(30);

export const adminMerchantQuerySchema = z.object({
  q,
  status: z.enum(BUSINESS_STATUSES).optional(),
  plan: z.enum(PLAN_IDS).optional(),
  limit,
});
export type AdminMerchantQuery = z.infer<typeof adminMerchantQuerySchema>;

export const adminUserQuerySchema = z.object({
  q,
  /** `team` lists everyone who is not a plain citizen. */
  role: z.union([z.enum(PLATFORM_ROLES), z.literal('team')]).optional(),
  limit,
});
export type AdminUserQuery = z.infer<typeof adminUserQuerySchema>;

export const auditQuerySchema = z.object({
  before: z.string().uuid().optional(),
  /** An action or an action prefix (`settings.` lists every settings change). */
  action: z.string().trim().max(40).optional(),
  entityId: z.string().uuid().optional(),
  limit,
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;
