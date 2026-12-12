'use server';

import type { AssignSeatsInput, EventSeatingAdmin, LayoutTemplate, SaveVenueLayoutInput, VenueLayout } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, toActionError } from '@/lib/action-result';
import { api } from '@/lib/api';

const layouts = (businessId: string) => `/merchant/businesses/${businessId}/layouts`;

export async function createLayoutFromTemplate(businessId: string, template: LayoutTemplate): Promise<ActionState> {
  let created: VenueLayout;
  try {
    created = await api<VenueLayout>(`${layouts(businessId)}/from-template`, { method: 'POST', body: { template } });
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/merchant/${businessId}/plans/${created.id}`);
}

export async function saveLayout(businessId: string, layoutId: string, input: SaveVenueLayoutInput): Promise<ActionState> {
  try {
    await api(`${layouts(businessId)}/${layoutId}`, { method: 'PUT', body: input });
    revalidatePath(`/merchant/${businessId}/plans`);
    return { ok: true, message: 'حُفظ المخطط' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteLayout(businessId: string, layoutId: string): Promise<void> {
  await api(`${layouts(businessId)}/${layoutId}`, { method: 'DELETE' });
  revalidatePath(`/merchant/${businessId}/plans`);
}

export async function setEventSeating(eventId: string, layoutId: string | null, seatSelection: boolean): Promise<ActionState> {
  try {
    await api<EventSeatingAdmin>(`/events/${eventId}/seating`, { method: 'PUT', body: { layoutId, seatSelection } });
    revalidatePath(`/events/${eventId}/manage`);
    revalidatePath(`/events/${eventId}`);
    return { ok: true, message: layoutId ? 'رُبط المخطط بالفعالية' : 'أُزيل المخطط' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function assignSeats(eventId: string, input: AssignSeatsInput): Promise<ActionState & { seating?: EventSeatingAdmin }> {
  try {
    const seating = await api<EventSeatingAdmin>(`/events/${eventId}/seats`, { method: 'POST', body: input });
    revalidatePath(`/events/${eventId}/manage`);
    return { ok: true, seating };
  } catch (err) {
    return toActionError(err);
  }
}
