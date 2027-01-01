'use server';

import type { CourierHome, CourierStepInput, CreateDeliveryInput, DeliveryMessage, DeliveryTask, ErrandQuote, GeoPoint, OrderDeliveryInput } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { type ActionState, lira, str, toActionError } from '@/lib/action-result';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { attempt, type Outcome } from '@/lib/outcome';
import { currentUser } from '@/lib/session';

// ── The customer ─────────────────────────────────────────────────────────────────────────────

export async function quoteErrand(points: { pickup?: GeoPoint; dropoff?: GeoPoint }): Promise<Outcome<ErrandQuote>> {
  return attempt(() => api<ErrandQuote>('/deliveries/quote', { method: 'POST', body: { citySlug: config.city, ...points } }));
}

export async function requestErrand(input: Omit<CreateDeliveryInput, 'citySlug'>): Promise<Outcome<DeliveryTask> & { needsLogin?: boolean }> {
  if (!(await currentUser())) return { error: 'سجّل دخولك أولاً', needsLogin: true };
  return attempt(() => api<DeliveryTask>('/deliveries', { method: 'POST', body: { ...input, citySlug: config.city } }));
}

export async function cancelDelivery(id: string, reason?: string): Promise<Outcome<DeliveryTask>> {
  return attempt(() => api<DeliveryTask>(`/deliveries/${id}/cancel`, { method: 'POST', body: { reason } }));
}

export async function answerReceipt(id: string, approve: boolean): Promise<Outcome<DeliveryTask>> {
  return attempt(() => api<DeliveryTask>(`/deliveries/${id}/receipt`, { method: 'POST', body: { approve } }));
}

export async function rateDelivery(id: string, stars: number, comment: string): Promise<Outcome<DeliveryTask>> {
  return attempt(() => api<DeliveryTask>(`/deliveries/${id}/rate`, { method: 'POST', body: { stars, ...(comment.trim() && { comment: comment.trim() }) } }));
}

export async function sayInDelivery(id: string, body: string, photoUrl?: string): Promise<Outcome<DeliveryMessage[]>> {
  return attempt(() => api<DeliveryMessage[]>(`/deliveries/${id}/messages`, { method: 'POST', body: { body, photoUrl } }));
}

// ── The courier ──────────────────────────────────────────────────────────────────────────────

const courier = (path: string, body: object = {}) => attempt(() => api<CourierHome>(`/courier/${path}`, { method: 'POST', body }));

export async function applyAsCourier(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/courier/apply', { method: 'POST', body: { citySlug: config.city, vehicle: str(form, 'vehicle'), plate: str(form, 'plate'), photoUrl: str(form, 'photoUrl') } });
    revalidatePath('/courier');
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export async function goOffline(): Promise<Outcome<CourierHome>> {
  return courier('online', { online: false });
}

export async function answerOffer(id: string, take: boolean): Promise<Outcome<CourierHome>> {
  return courier(`offers/${id}/${take ? 'accept' : 'decline'}`);
}

export async function courierStep(taskId: string, input: CourierStepInput): Promise<Outcome<CourierHome>> {
  return courier(`tasks/${taskId}/step`, input);
}

export async function courierReceipt(taskId: string, amount: number, url?: string): Promise<Outcome<CourierHome>> {
  return courier(`tasks/${taskId}/receipt`, { amount, url });
}

export async function dropTask(taskId: string, reason?: string): Promise<Outcome<CourierHome>> {
  return courier(`tasks/${taskId}/drop`, { reason });
}

export async function claimTask(taskId: string): Promise<ActionState> {
  try {
    await api(`/deliveries/${taskId}/claim`, { method: 'POST' });
    revalidatePath('/courier');
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

// ── The shop ─────────────────────────────────────────────────────────────────────────────────

export async function setOrderBearer(businessId: string, orderId: string, input: OrderDeliveryInput): Promise<ActionState> {
  try {
    await api(`/merchant/businesses/${businessId}/orders/${orderId}/delivery`, { method: 'PUT', body: input });
    revalidatePath(`/merchant/${businessId}`);
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

// ── The operations desk ──────────────────────────────────────────────────────────────────────

async function desk(path: string, method: 'POST' | 'PATCH' | 'PUT', body: object, message: string, page: string): Promise<ActionState> {
  try {
    await api(`/admin/${path}`, { method, body });
    revalidatePath(page);
    return { ok: true, message };
  } catch (err) {
    return toActionError(err);
  }
}

export async function assignDelivery(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const courierId = str(form, 'courierId') ?? null;
  return desk(`deliveries/${id}/assign`, 'POST', { courierId }, courierId ? 'أُسندت التوصيلة' : 'عادت إلى البحث التلقائي', '/admin/deliveries');
}

export async function resolveDelivery(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  return desk(`deliveries/${id}/resolve`, 'POST', { outcome: str(form, 'outcome'), payCourier: form.get('payCourier') === 'on' }, 'سُجّل القرار', '/admin/deliveries');
}

export async function confirmDelivery(id: string): Promise<ActionState> {
  return desk(`deliveries/${id}/deliver`, 'POST', {}, 'سُجّل التسليم', '/admin/deliveries');
}

export async function cancelDeliveryByStaff(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  return desk(`deliveries/${id}/cancel`, 'POST', { reason: str(form, 'reason') ?? '' }, 'أُلغيت التوصيلة', '/admin/deliveries');
}

export async function reviewCourier(userId: string, status: 'approved' | 'rejected' | 'suspended', _: ActionState, form: FormData): Promise<ActionState> {
  return desk(`couriers/${userId}`, 'PATCH', { status, note: str(form, 'note') }, 'حُفظ القرار', '/admin/couriers');
}

export async function saveCourierCash(userId: string, _: ActionState, form: FormData): Promise<ActionState> {
  return desk(`couriers/${userId}`, 'PATCH', { cashMode: str(form, 'cashMode'), cashLimit: lira(form, 'cashLimit') }, 'حُفظت طريقة النقد', '/admin/couriers');
}

export async function settleCourier(userId: string, key: string, _: ActionState, form: FormData): Promise<ActionState> {
  return desk(`couriers/${userId}/settle`, 'POST', { amount: lira(form, 'amount'), key }, 'سُجّل استلام النقد', '/admin/couriers');
}

export async function saveDeliverySettings(_: ActionState, form: FormData): Promise<ActionState> {
  const n = (key: string) => Number(str(form, key) ?? NaN);
  return desk(
    'delivery-settings',
    'PUT',
    {
      offerSeconds: n('offerSeconds'),
      radiiKm: (str(form, 'radiiKm') ?? '').split(/[\s,،]+/).filter(Boolean).map(Number),
      stepSeconds: n('stepSeconds'),
      maxActive: n('maxActive'),
      alertMinutes: n('alertMinutes'),
      commissionBps: Math.round(n('commission') * 100),
      cashLimit: lira(form, 'cashLimit'),
      maxBudget: lira(form, 'maxBudget'),
      newCustomerBudget: lira(form, 'newCustomerBudget'),
      unansweredMinutes: n('unansweredMinutes'),
    },
    'حُفظت قواعد التوزيع',
    '/admin/couriers',
  );
}
