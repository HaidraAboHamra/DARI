'use server';

import type { GenerateVariantsInput, ScaleSettings } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { type ActionState, toActionError } from '@/lib/action-result';

/** Retail packs (docs/RETAIL.md): variants, scale format, expiry write-offs. */

export async function generateVariants(businessId: string, productId: string, input: GenerateVariantsInput): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/products/${productId}/variants`, { method: 'POST', body: input });
    revalidatePath(`/merchant/${businessId}/products`);
    return { ok: true, message: 'تمت إضافة الخيارات' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateVariant(businessId: string, productId: string, changes: { price?: number; isAvailable?: boolean }): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/products/${productId}`, { method: 'PATCH', body: changes });
    revalidatePath(`/merchant/${businessId}/products`);
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveScale(businessId: string, scale: ScaleSettings): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/inventory/retail`, { method: 'PUT', body: { scale } });
    revalidatePath(`/merchant/${businessId}/stock`);
    return { ok: true, message: 'حُفظت إعدادات الميزان' };
  } catch (err) {
    return toActionError(err);
  }
}

/** Takes a whole expired lot out of stock (an «expired» adjustment on that lot). */
export async function writeOffLot(businessId: string, lot: { productId: string; warehouseId: string; lot: string; qty: number }): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/inventory/adjustments`, {
      method: 'POST',
      body: { reason: 'expired', warehouseId: lot.warehouseId, note: `إتلاف دفعة ${lot.lot}`, lines: [{ productId: lot.productId, qty: -lot.qty, lot: lot.lot }] },
    });
    revalidatePath(`/merchant/${businessId}/stock/expiry`);
    revalidatePath(`/merchant/${businessId}/stock`);
    return { ok: true, message: 'أُتلفت الدفعة وسُجّلت خسارتها' };
  } catch (err) {
    return toActionError(err);
  }
}

export interface ItemSettingsDraft {
  unit: string;
  soldByWeight: boolean;
  reorderLevel: number | null;
  trackBatches: boolean;
  barcodes: string[];
  plu: string | null;
  genericName: string | null;
  rxOnly: boolean;
}

export async function saveItemSettings(businessId: string, productId: string, draft: ItemSettingsDraft): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/inventory/items/${productId}`, { method: 'PUT', body: draft });
    revalidatePath(`/merchant/${businessId}/stock`);
    return { ok: true, message: 'حُفظ' };
  } catch (err) {
    return toActionError(err);
  }
}
