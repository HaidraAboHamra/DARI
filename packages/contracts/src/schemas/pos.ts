import { z } from 'zod';
import { ERP_CURRENCIES } from '../domain/erp';
import { POS_PAYMENT_METHODS, POS_SALE_KINDS } from '../domain/pos';
import { queryFlagSchema } from './common';
import { isoDateSchema } from './erp';

const displayMoney = z.coerce.number().min(0).max(1e12);
const cashBox = z.object({ SYP: displayMoney.default(0), USD: displayMoney.default(0) });
const note = z.string().trim().max(300).optional();

export const posRegisterSchema = z.object({
  name: z.string().trim().min(2).max(60),
  warehouseId: z.uuid().optional(),
});
export type PosRegisterInput = z.infer<typeof posRegisterSchema>;

export const updatePosRegisterSchema = posRegisterSchema.partial().extend({ isActive: z.boolean().optional() });
export type UpdatePosRegisterInput = z.infer<typeof updatePosRegisterSchema>;

/** Shifts are opened on the device (maybe offline), so the device chooses the id. */
export const openShiftSchema = z.object({
  id: z.uuid(),
  registerId: z.uuid(),
  openedAt: z.iso.datetime({ offset: true }).optional(),
  /** Float in the drawer, display units per currency. */
  opening: cashBox.default({ SYP: 0, USD: 0 }),
});
export type OpenShiftInput = z.infer<typeof openShiftSchema>;

export const closeShiftSchema = z.object({
  closedAt: z.iso.datetime({ offset: true }).optional(),
  /** What the cashier actually counted in the drawer. */
  counted: cashBox,
  note,
});
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;

export const posLineSchema = z.object({
  productId: z.uuid(),
  qty: z.coerce.number().positive().max(1e6),
  /** SYP per unit as charged on the device. */
  unitPrice: z.coerce.number().int().min(0).max(1e12),
  /** SYP off this line. */
  discount: z.coerce.number().int().min(0).max(1e12).default(0),
});

export const posPaymentSchema = z.object({
  method: z.enum(POS_PAYMENT_METHODS),
  currency: z.enum(ERP_CURRENCIES).default('SYP'),
  /** Display units of `currency` (dollars, not cents). */
  amount: z.coerce.number().positive().max(1e12),
});

/** One sale or return as recorded on the device; `id` is the device's UUID (idempotency key). */
export const posSaleSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(POS_SALE_KINDS).default('sale'),
    registerId: z.uuid(),
    shiftId: z.uuid(),
    returnOfId: z.uuid().optional(),
    receiptNo: z.string().trim().max(30).optional(),
    soldAt: z.iso.datetime({ offset: true }),
    partyId: z.uuid().optional(),
    /** SYP per USD used on the device for this sale. */
    rate: z.coerce.number().positive().max(10_000_000).optional(),
    lines: z.array(posLineSchema).min(1).max(300),
    /** SYP off the whole invoice. */
    discount: z.coerce.number().int().min(0).max(1e12).default(0),
    payments: z.array(posPaymentSchema).max(6).default([]),
    note,
  })
  .refine((s) => s.kind === 'sale' || s.returnOfId, { message: 'المرتجع يحتاج الفاتورة الأصلية', path: ['returnOfId'] })
  .refine((s) => !s.payments.some((p) => p.method === 'credit') || s.partyId, { message: 'البيع على الحساب يحتاج اسم الزبون', path: ['partyId'] })
  .refine((s) => !s.payments.some((p) => p.method !== 'cash' && p.currency !== 'SYP'), { message: 'الدولار نقداً فقط', path: ['payments'] });
export type PosSaleInput = z.infer<typeof posSaleSchema>;

export const posSyncSchema = z.object({ sales: z.array(z.unknown()).min(1).max(200) });
export type PosSyncInput = z.infer<typeof posSyncSchema>;

export const posSalesQuerySchema = z.object({
  shiftId: z.uuid().optional(),
  registerId: z.uuid().optional(),
  date: isoDateSchema.optional(),
  flagged: queryFlagSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type PosSalesQuery = z.infer<typeof posSalesQuerySchema>;

