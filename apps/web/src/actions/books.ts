'use server';

import type { DebtReminder, Party } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, int, str, toActionError } from '@/lib/action-result';
import { api } from '@/lib/api';

const erp = (businessId: string) => `/merchant/businesses/${businessId}/erp`;
const num = (form: FormData, key: string) => {
  const v = str(form, key);
  if (v === undefined) return undefined;
  const n = Number(v.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : undefined;
};

export async function createParty(businessId: string, _: ActionState, form: FormData): Promise<ActionState> {
  let party: Party;
  try {
    party = await api<Party>(`${erp(businessId)}/parties`, {
      method: 'POST',
      body: { kind: str(form, 'kind'), name: str(form, 'name'), phone: str(form, 'phone'), creditLimit: int(form, 'creditLimit'), note: str(form, 'note') },
    });
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/merchant/${businessId}/books/${party.id}`);
}

export async function recordVoucher(businessId: string, partyId: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`${erp(businessId)}/vouchers`, {
      method: 'POST',
      body: { kind: str(form, 'kind'), partyId, currency: str(form, 'currency') ?? 'SYP', amount: num(form, 'amount'), date: str(form, 'date'), memo: str(form, 'memo') },
    });
    revalidatePath(`/merchant/${businessId}/books`, 'layout');
    return { ok: true, message: 'سُجّلت الحركة' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function remindParty(businessId: string, partyId: string): Promise<{ reminder?: DebtReminder; error?: string }> {
  try {
    const reminder = await api<DebtReminder>(`${erp(businessId)}/parties/${partyId}/remind`, { method: 'POST' });
    revalidatePath(`/merchant/${businessId}/books/${partyId}`);
    return { reminder };
  } catch (err) {
    return { error: toActionError(err).error ?? 'تعذّر إرسال التذكير' };
  }
}

export async function setDollarRate(businessId: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`${erp(businessId)}/rates`, { method: 'POST', body: { currency: 'USD', rate: num(form, 'rate') } });
    revalidatePath(`/merchant/${businessId}`, 'layout');
    return { ok: true, message: 'اعتُمد السعر' };
  } catch (err) {
    return toActionError(err);
  }
}

export interface PurchaseDraft {
  partyId: string;
  currency: 'SYP' | 'USD';
  supplierRef?: string;
  paid?: number;
  lines: { productId: string; qty: number; unitPrice: number; lot?: string; expiresOn?: string }[];
}

export async function createPurchase(businessId: string, draft: PurchaseDraft): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/inventory/purchases`, { method: 'POST', body: draft });
    revalidatePath(`/merchant/${businessId}`, 'layout');
    return { ok: true, message: 'سُجّلت فاتورة الشراء ودخلت البضاعة المخزن' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function countItem(businessId: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/inventory/counts`, {
      method: 'POST',
      body: { note: 'جرد من لوحة الويب', lines: [{ productId: str(form, 'productId'), counted: num(form, 'counted') }] },
    });
    revalidatePath(`/merchant/${businessId}/stock`);
    return { ok: true, message: 'تم' };
  } catch (err) {
    return toActionError(err);
  }
}
