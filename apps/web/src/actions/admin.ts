'use server';

import type { PlatformRole, UserProfile } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { type ActionState, int, lira, str, toActionError } from '@/lib/action-result';

export async function recordPayment(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const res = await api<{ expiresAt: string }>(`/admin/businesses/${str(form, 'businessId')}/payments`, {
      method: 'POST',
      body: { plan: str(form, 'plan'), months: int(form, 'months'), amount: lira(form, 'amount'), method: str(form, 'method'), reference: str(form, 'reference') },
    });
    revalidatePath('/admin');
    return { ok: true, message: `تم التفعيل حتى ${new Date(res.expiresAt).toLocaleDateString('ar-SY')}` };
  } catch (err) {
    return toActionError(err);
  }
}

export async function featureBusiness(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`/admin/businesses/${str(form, 'businessId')}/featured`, { method: 'PATCH', body: { days: int(form, 'days') ?? 0 } });
    return { ok: true, message: 'تم التحديث' };
  } catch (err) {
    return toActionError(err);
  }
}

function accessBody(form: FormData) {
  return { role: str(form, 'role') as PlatformRole, permissions: form.getAll('permissions').map(String) };
}

/** Adds an employee by phone (the account is created if they have not signed up yet). */
export async function addStaff(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const user = await api<UserProfile>('/admin/staff', { method: 'POST', body: { phone: str(form, 'phone'), name: str(form, 'name') || undefined, ...accessBody(form) } });
    revalidatePath('/admin/staff');
    return { ok: true, message: `أُضيف ${user.name ?? user.phone}. صلاحياته تعمل من دخوله التالي.` };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setAccess(userId: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api<UserProfile>(`/admin/users/${userId}/access`, { method: 'PATCH', body: accessBody(form) });
    revalidatePath('/admin/staff');
    return { ok: true, message: 'حُفظت الصلاحيات وأُعيد تسجيل دخوله' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function publishArticle(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/news', {
      method: 'POST',
      body: {
        citySlug: process.env.NEXT_PUBLIC_CITY ?? 'salamiyah',
        title: str(form, 'title'),
        summary: str(form, 'summary'),
        body: str(form, 'body'),
        category: str(form, 'category'),
        coverUrl: str(form, 'coverUrl'),
        status: form.get('draft') === 'on' ? 'draft' : 'published',
      },
    });
    revalidatePath('/news');
    revalidatePath('/');
    return { ok: true, message: form.get('draft') === 'on' ? 'حُفظ كمسودة' : 'تم النشر' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveDeliveryPricing(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`/admin/cities/${str(form, 'city')}/delivery-pricing`, {
      method: 'PUT',
      body: { baseFee: lira(form, 'baseFee'), perKm: lira(form, 'perKm'), minFee: lira(form, 'minFee'), maxKm: Number(str(form, 'maxKm')), roundTo: lira(form, 'roundTo') },
    });
    revalidatePath('/admin');
    return { ok: true, message: 'تم حفظ تسعير التوصيل — يُطبّق على الطلبات الجديدة فوراً' };
  } catch (err) {
    return toActionError(err);
  }
}
