'use server';

import type { MerchantService, PlanId } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { type ActionState, int, str, toActionError } from '@/lib/action-result';

const payment = (form: FormData) => ({
  amount: int(form, 'amount') ?? 0,
  method: str(form, 'method') ?? 'cash',
  reference: str(form, 'reference'),
});

/** Merchant: ask Dari to activate a plan or an add-on. */
export async function requestSubscription(
  businessId: string,
  item: { kind: 'plan'; plan: PlanId } | { kind: 'addon'; service: MerchantService },
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/billing/requests`, {
      method: 'POST',
      body: { ...item, months: int(form, 'months') ?? 1, note: str(form, 'note') },
    });
    revalidatePath(`/merchant/${businessId}/plan`);
    return { ok: true, message: 'وصل طلبك — سيتواصل معك فريق داري لاستلام الدفعة ثم يُفعّل.' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function cancelSubscriptionRequest(
  businessId: string,
  requestId: string,
): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/billing/requests/${requestId}`, {
      method: 'DELETE',
    });
    revalidatePath(`/merchant/${businessId}/plan`);
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Staff: approve once the money is in (it lands in the ledger). */
export async function approveSubscriptionRequest(
  requestId: string,
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  try {
    await api(`/admin/subscription-requests/${requestId}/approve`, {
      method: 'POST',
      body: payment(form),
    });
    revalidatePath('/admin');
    return { ok: true, message: 'تم التفعيل وتسجيل الدفعة' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function declineSubscriptionRequest(
  requestId: string,
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  try {
    await api(`/admin/subscription-requests/${requestId}/decline`, {
      method: 'POST',
      body: { note: str(form, 'note') ?? '' },
    });
    revalidatePath('/admin');
    return { ok: true, message: 'أُبلغ التاجر' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function activateAddon(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const res = await api<{ expiresAt: string }>(
      `/admin/businesses/${str(form, 'businessId')}/addons`,
      {
        method: 'POST',
        body: { service: str(form, 'service'), months: int(form, 'months') ?? 1, ...payment(form) },
      },
    );
    revalidatePath('/admin');
    return {
      ok: true,
      message: `مفعّلة حتى ${new Date(res.expiresAt).toLocaleDateString('ar-SY')}`,
    };
  } catch (err) {
    return toActionError(err);
  }
}
