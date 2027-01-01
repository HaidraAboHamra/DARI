'use server';

import type { PromoBanner } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { type ActionState, int, lira, str, toActionError } from '@/lib/action-result';

const date = (form: FormData, key: string) => {
  const v = str(form, key);
  return v ? new Date(v).toISOString() : null;
};

function promoBody(form: FormData) {
  return {
    placement: str(form, 'placement'),
    title: str(form, 'title'),
    subtitle: str(form, 'subtitle') || null,
    imageUrl: str(form, 'imageUrl') || null,
    href: str(form, 'href') || null,
    tone: str(form, 'tone') || 'navy',
    startsAt: date(form, 'startsAt'),
    endsAt: date(form, 'endsAt'),
    active: true,
    sort: int(form, 'sort') ?? 0,
  };
}

export async function createPromo(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/admin/promos', { method: 'POST', body: promoBody(form) });
    revalidatePath('/admin/marketing');
    return { ok: true, message: 'نُشر الإعلان' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function togglePromo(promo: PromoBanner): Promise<void> {
  const { id, impressions: _i, clicks: _c, ...rest } = promo;
  await api(`/admin/promos/${id}`, { method: 'PUT', body: { ...rest, active: !promo.active } });
  revalidatePath('/admin/marketing');
}

export async function deletePromo(id: string): Promise<void> {
  await api(`/admin/promos/${id}`, { method: 'DELETE' });
  revalidatePath('/admin/marketing');
}

export async function saveReferralSettings(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/admin/referrals/settings', {
      method: 'PUT',
      body: {
        enabled: form.get('enabled') === 'on',
        inviterReward: lira(form, 'inviterReward'),
        inviteeReward: lira(form, 'inviteeReward'),
        redeemWithinDays: int(form, 'redeemWithinDays'),
        maxRewardsPerInviter: int(form, 'maxRewardsPerInviter'),
      },
    });
    revalidatePath('/admin/marketing');
    return { ok: true, message: 'حُفظت إعدادات الدعوات' };
  } catch (err) {
    return toActionError(err);
  }
}

/** Customer: enter a friend's invite code. */
export async function redeemReferral(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/referrals/redeem', { method: 'POST', body: { code: str(form, 'code') } });
    revalidatePath('/wallet');
    return { ok: true, message: 'تم! تصلكما الهدية بعد أول طلب أو مشوار تكمله' };
  } catch (err) {
    return toActionError(err);
  }
}
