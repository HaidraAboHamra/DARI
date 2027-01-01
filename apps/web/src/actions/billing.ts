'use server';

import type { BillingCatalog, MerchantService, PlanId } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { type ActionState, int, lira, str, toActionError } from '@/lib/action-result';

const payment = (form: FormData) => ({
  amount: lira(form, 'amount') ?? 0,
  method: str(form, 'method') ?? 'cash',
  reference: str(form, 'reference'),
  // One key per opened form: a double click or a retried submit records the payment once.
  idempotencyKey: str(form, 'idempotencyKey'),
});

export type RequestItem = { kind: 'plan'; plan: PlanId } | { kind: 'addon'; service: MerchantService } | { kind: 'bundle'; bundleId: string };

/** Merchant: ask Dari to activate a plan or an add-on. */
export async function requestSubscription(
  businessId: string,
  item: RequestItem,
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

/** Merchant: start the free trial of one service (once per service). */
export async function startTrial(businessId: string, service: MerchantService): Promise<ActionState> {
  try {
    const res = await api<{ expiresAt: string | null }>(`/merchant/businesses/${businessId}/billing/trials`, { method: 'POST', body: { service } });
    revalidatePath(`/merchant/${businessId}/plan`);
    return { ok: true, message: res.expiresAt ? `التجربة مفعّلة حتى ${new Date(res.expiresAt).toLocaleDateString('ar-SY')}` : 'التجربة مفعّلة' };
  } catch (err) {
    return toActionError(err);
  }
}

/** Staff: save the whole price catalogue (the API keeps the previous one in the audit log). */
export async function saveCatalog(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const catalog = JSON.parse(str(form, 'catalog') ?? '{}') as BillingCatalog;
    await api('/admin/billing/catalog', { method: 'PUT', body: catalog });
    revalidatePath('/admin/subscriptions');
    return { ok: true, message: 'حُفظت الأسعار — تسري على الطلبات الجديدة' };
  } catch (err) {
    return toActionError(err);
  }
}

/** Staff: activate a bundle for a business after receiving the payment. */
export async function activateBundle(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const res = await api<{ expiresAt: string }>(`/admin/businesses/${str(form, 'businessId')}/bundles`, {
      method: 'POST',
      body: { bundleId: str(form, 'bundleId'), months: int(form, 'months') ?? 1, ...payment(form) },
    });
    revalidatePath('/admin/subscriptions');
    return { ok: true, message: `الحزمة مفعّلة حتى ${new Date(res.expiresAt).toLocaleDateString('ar-SY')}` };
  } catch (err) {
    return toActionError(err);
  }
}
