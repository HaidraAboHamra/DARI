'use server';

import type { FavoriteType } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { type ActionState, int, lira, str, toActionError } from '@/lib/action-result';
import { currentUser } from '@/lib/session';

async function requireLogin(next: string) {
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(next)}`);
}

export async function toggleFavorite(entityType: FavoriteType, entityId: string, favorite: boolean, path: string): Promise<boolean> {
  await requireLogin(path);
  await api('/me/favorites', { method: favorite ? 'PUT' : 'DELETE', body: { entityType, entityId } });
  revalidatePath('/account/favorites');
  return favorite;
}

export async function connectBusiness(businessId: string, path: string): Promise<void> {
  await requireLogin(path);
  await api(`/businesses/${businessId}/connect`, { method: 'POST' });
  revalidatePath(path);
}

export async function disconnectBusiness(businessId: string): Promise<void> {
  await api(`/businesses/${businessId}/connect`, { method: 'DELETE' });
  revalidatePath('/account/favorites');
}

/** A shop's code, or Dari's own for the whole city when `businessId` is null. */
export async function createCoupon(businessId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const days = int(form, 'days');
    const kind = str(form, 'kind');
    await api(businessId ? `/merchant/businesses/${businessId}/coupons` : '/admin/codes', {
      method: 'POST',
      body: {
        code: str(form, 'code'),
        title: str(form, 'title'),
        kind,
        value: kind === 'free_delivery' ? 0 : kind === 'amount' ? lira(form, 'value') : int(form, 'value'),
        minOrder: lira(form, 'minOrder') ?? 0,
        maxDiscount: lira(form, 'maxDiscount') ?? null,
        maxUses: int(form, 'maxUses') ?? null,
        perUser: int(form, 'perUser') ?? null,
        firstOrder: form.get('firstOrder') === 'on',
        isPublic: form.get('isPublic') === 'on',
        endsAt: days ? new Date(Date.now() + days * 86_400_000).toISOString() : undefined,
      },
    });
    revalidatePath(businessId ? `/merchant/${businessId}/marketing` : '/admin/marketing');
    return { ok: true, message: 'تم إنشاء الكود' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function toggleDariCode(id: string, isActive: boolean): Promise<void> {
  await api(`/admin/codes/${id}`, { method: 'PATCH', body: { isActive } });
  revalidatePath('/admin/marketing');
}

export async function toggleCoupon(businessId: string, couponId: string, isActive: boolean): Promise<void> {
  await api(`/merchant/businesses/${businessId}/coupons/${couponId}`, { method: 'PATCH', body: { isActive } });
  revalidatePath(`/merchant/${businessId}/marketing`);
}

export async function sendBroadcast(businessId: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const res = await api<{ audience: number }>(`/merchant/businesses/${businessId}/broadcasts`, { method: 'POST', body: { title: str(form, 'title'), body: str(form, 'body') } });
    revalidatePath(`/merchant/${businessId}/marketing`);
    return { ok: true, message: `أُرسلت إلى ${res.audience} زبون` };
  } catch (err) {
    return toActionError(err);
  }
}
