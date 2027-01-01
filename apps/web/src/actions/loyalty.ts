'use server';

import type { LoyaltyOverview } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { type ActionState, int, lira, toActionError } from '@/lib/action-result';
import { api } from '@/lib/api';
import { attempt, type Outcome } from '@/lib/outcome';

/** `key` is made once per tap, so a retry never pays twice. */
export async function redeemPoints(points: number, key: string): Promise<Outcome<LoyaltyOverview>> {
  return attempt(() => api<LoyaltyOverview>('/loyalty/redeem', { method: 'POST', body: { points, key } }));
}

export async function joinPlus(autoRenew: boolean, key: string): Promise<Outcome<LoyaltyOverview>> {
  return attempt(() => api<LoyaltyOverview>('/loyalty/plus', { method: 'POST', body: { autoRenew, key } }));
}

export async function setPlusRenewal(autoRenew: boolean): Promise<Outcome<LoyaltyOverview>> {
  return attempt(() => api<LoyaltyOverview>('/loyalty/plus', { method: 'PATCH', body: { autoRenew } }));
}

export async function saveLoyaltySettings(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/admin/loyalty/settings', {
      method: 'PUT',
      body: {
        points: { enabled: form.get('points') === 'on', earnEvery: lira(form, 'earnEvery'), value: lira(form, 'value'), minRedeem: int(form, 'minRedeem') },
        plus: { enabled: form.get('plus') === 'on', price: lira(form, 'price'), days: int(form, 'days'), freeFrom: lira(form, 'freeFrom') ?? 0, maxPerOrder: lira(form, 'maxPerOrder'), pointsTimes: int(form, 'pointsTimes') },
      },
    });
    revalidatePath('/admin/marketing');
    return { ok: true, message: 'حُفظت' };
  } catch (err) {
    return toActionError(err);
  }
}
