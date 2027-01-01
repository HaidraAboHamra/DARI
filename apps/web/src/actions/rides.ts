'use server';

import { type RideSettings, VEHICLE_TYPES } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { type ActionState, lira, str, toActionError } from '@/lib/action-result';

export async function reviewDriver(userId: string, status: 'approved' | 'rejected' | 'suspended', _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`/admin/rides/drivers/${userId}/review`, { method: 'POST', body: { status, note: str(form, 'note') } });
    revalidatePath('/admin/rides');
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export async function cancelRide(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`/admin/rides/${id}/cancel`, { method: 'POST', body: { reason: str(form, 'reason') ?? 'إلغاء من الإدارة' } });
    revalidatePath('/admin/rides');
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Basis points are entered as percentages (15 → 1500). */
const bps = (form: FormData, name: string, fallback: number) => {
  const v = Number(str(form, name));
  return Number.isFinite(v) && str(form, name) !== undefined ? Math.round(v * 100) : fallback;
};

export async function saveRideSettings(current: RideSettings, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const settings: RideSettings = {
      ...current,
      vehicles: Object.fromEntries(
        VEHICLE_TYPES.map((t) => {
          const c = current.vehicles[t];
          return [
            t,
            {
              enabled: form.get(`${t}.enabled`) === 'on',
              base: lira(form, `${t}.base`) ?? c.base,
              perKm: lira(form, `${t}.perKm`) ?? c.perKm,
              perMinute: lira(form, `${t}.perMinute`) ?? c.perMinute,
              minFare: lira(form, `${t}.minFare`) ?? c.minFare,
              commissionBps: bps(form, `${t}.commission`, c.commissionBps),
            },
          ];
        }),
      ) as RideSettings['vehicles'],
      roundTo: lira(form, 'roundTo') ?? current.roundTo,
      driverCreditLimit: lira(form, 'driverCreditLimit') ?? current.driverCreditLimit,
      plans: current.plans.map((c) => ({ ...c, price: lira(form, `plan.${c.id}.price`) ?? c.price, commissionBps: bps(form, `plan.${c.id}.commission`, c.commissionBps) })),
    };
    await api('/admin/rides/settings', { method: 'PUT', body: settings });
    revalidatePath('/admin/rides');
    return { ok: true, message: 'تم حفظ التسعير' };
  } catch (err) {
    return toActionError(err);
  }
}
