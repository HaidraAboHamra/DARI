'use server';

import type { DutyTable, MySuggestion } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, str, toActionError } from '@/lib/action-result';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { changesOf, filled, type PlaceDraft, readPlace } from '@/lib/place-form';

export async function sendSuggestion(_: ActionState, form: FormData): Promise<ActionState> {
  const base = { clientKey: str(form, 'clientKey'), photos: form.getAll('photos').map(String) };
  const note = str(form, 'note');
  const placeId = str(form, 'placeId');
  try {
    if (!placeId) {
      const place = readPlace(form);
      if (place.lat === null || place.lng === null) return { error: 'ضع الدبوس على مكانه في الخريطة', fieldErrors: { 'proposal.lat': 'الموقع مطلوب' } };
      await api<MySuggestion>('/map/suggestions', { method: 'POST', body: { ...base, kind: 'new', city: config.city, note, proposal: filled(place) } });
      return { ok: true };
    }
    const gone = form.get('gone') === 'on';
    const { proposal, cleared } = gone ? { proposal: {}, cleared: [] } : changesOf(JSON.parse(str(form, 'original') ?? '{}') as PlaceDraft, readPlace(form));
    const words = [note, cleared.length ? `معلومة خاطئة تُحذف: ${cleared.join('، ')}` : null].filter(Boolean).join('\n') || undefined;
    await api<MySuggestion>('/map/suggestions', { method: 'POST', body: { ...base, kind: 'correction', placeId, gone, note: words, proposal } });
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

const placeBody = (form: FormData) => ({ ...readPlace(form), published: form.get('published') === 'on', verified: form.get('verified') === 'on' });

/** Creates a place, or saves the one named by `id`. */
export async function savePlace(id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    if (id) await api(`/admin/map/places/${id}`, { method: 'PATCH', body: placeBody(form) });
    else await api('/admin/map/places', { method: 'POST', query: { city: config.city }, body: placeBody(form) });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath('/admin/places', 'layout');
  if (!id) redirect('/admin/places?tab=places');
  return { ok: true, message: 'حُفظ المكان' };
}

export async function removePlace(id: string, _: ActionState, _form: FormData): Promise<ActionState> {
  try {
    await api(`/admin/map/places/${id}`, { method: 'DELETE' });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath('/admin/places', 'layout');
  redirect('/admin/places?tab=places');
}

export async function approveSuggestion(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const body = str(form, 'intent') === 'remove' ? { action: 'remove' } : { action: 'save', place: placeBody(form) };
    await api(`/admin/map/suggestions/${id}/approve`, { method: 'POST', body });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath('/admin/places', 'layout');
  redirect('/admin/places?done=approved');
}

export async function rejectSuggestion(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`/admin/map/suggestions/${id}/reject`, { method: 'POST', body: { reason: str(form, 'reason') ?? '' } });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath('/admin/places', 'layout');
  redirect('/admin/places?done=rejected');
}

export async function saveDuty(date: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const shifts = JSON.parse(str(form, 'shifts') ?? '[]') as unknown;
    await api<DutyTable>('/admin/map/duty', { method: 'PUT', body: { city: config.city, date, shifts } });
    revalidatePath('/admin/places');
    return { ok: true, message: 'حُفظت المناوبة' };
  } catch (err) {
    return toActionError(err);
  }
}
