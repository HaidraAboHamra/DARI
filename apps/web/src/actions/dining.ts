'use server';

import type { AddDiningItemsInput, DiningFloor, DiningRequest, DiningSettingsInput, DiningTab, GuestOrderInput, SettleTabInput, TableMenu } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, toActionError } from '@/lib/action-result';
import { api } from '@/lib/api';

export type Result<T> = ActionState & { data?: T };

const base = (businessId: string) => `/merchant/businesses/${businessId}/dining`;

async function run<T>(work: () => Promise<T>, revalidate?: string): Promise<Result<T>> {
  try {
    const data = await work();
    if (revalidate) revalidatePath(revalidate);
    return { ok: true, data };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveDiningSettings(businessId: string, input: DiningSettingsInput): Promise<Result<DiningFloor>> {
  const r = await run(() => api<DiningFloor>(`${base(businessId)}/settings`, { method: 'PUT', body: input }), `/merchant/${businessId}/dining`);
  return r.ok ? { ...r, message: 'حُفظت إعدادات الصالة' } : r;
}

/** Opens (or joins) the table's check and goes to it. */
export async function openTable(businessId: string, tableId: string, guests: number): Promise<ActionState> {
  let tab: DiningTab;
  try {
    tab = await api<DiningTab>(`${base(businessId)}/tabs`, { method: 'POST', body: { tableId, guests } });
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/merchant/${businessId}/dining/tabs/${tab.id}`);
}

export async function addItems(businessId: string, tabId: string, input: AddDiningItemsInput): Promise<Result<DiningTab>> {
  return run(() => api<DiningTab>(`${base(businessId)}/tabs/${tabId}/items`, { method: 'POST', body: input }));
}

export async function fireCourse(businessId: string, tabId: string, course: 2 | 3): Promise<Result<DiningTab>> {
  return run(() => api<DiningTab>(`${base(businessId)}/tabs/${tabId}/fire`, { method: 'POST', body: { course } }));
}

export async function voidItem(businessId: string, tabId: string, itemId: string, reason?: string): Promise<Result<DiningTab>> {
  return run(() => api<DiningTab>(`${base(businessId)}/tabs/${tabId}/items/${itemId}/void`, { method: 'POST', body: { reason } }));
}

export async function serveItems(businessId: string, tabId: string, itemIds: string[]): Promise<Result<DiningTab>> {
  return run(() => api<DiningTab>(`${base(businessId)}/tabs/${tabId}/serve`, { method: 'POST', body: { itemIds } }));
}

export async function moveTab(businessId: string, tabId: string, tableId: string): Promise<Result<DiningTab>> {
  return run(() => api<DiningTab>(`${base(businessId)}/tabs/${tabId}/move`, { method: 'POST', body: { tableId } }));
}

export async function clearRequest(businessId: string, tabId: string): Promise<Result<DiningTab>> {
  return run(() => api<DiningTab>(`${base(businessId)}/tabs/${tabId}/clear-request`, { method: 'POST' }));
}

export async function cancelTab(businessId: string, tabId: string): Promise<Result<DiningTab>> {
  return run(() => api<DiningTab>(`${base(businessId)}/tabs/${tabId}/cancel`, { method: 'POST' }), `/merchant/${businessId}/dining`);
}

export async function settleTab(businessId: string, tabId: string, input: SettleTabInput): Promise<Result<DiningTab>> {
  return run(() => api<DiningTab>(`${base(businessId)}/tabs/${tabId}/settle`, { method: 'POST', body: input }), `/merchant/${businessId}/dining`);
}

export async function bumpItems(businessId: string, itemIds: string[], status: 'ready' | 'fired' = 'ready'): Promise<ActionState> {
  return run(() => api(`${base(businessId)}/kds/bump`, { method: 'POST', body: { itemIds, status } }));
}

export async function reissueTableCode(businessId: string, tableId: string): Promise<ActionState> {
  return run(() => api(`${base(businessId)}/tables/${tableId}/code`, { method: 'POST' }), `/merchant/${businessId}/dining/qr`);
}

// ── The table's QR page (no account) ──

export async function guestOrder(code: string, input: GuestOrderInput): Promise<Result<TableMenu>> {
  return run(() => api<TableMenu>(`/tables/${code}/order`, { method: 'POST', body: input, authenticated: false }));
}

export async function guestRequest(code: string, kind: DiningRequest): Promise<Result<TableMenu>> {
  return run(() => api<TableMenu>(`/tables/${code}/request`, { method: 'POST', body: { kind }, authenticated: false }));
}
