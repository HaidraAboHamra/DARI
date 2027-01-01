'use server';

import type { RecoveryCode, StaffNoteEntity, SupportTicket } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { type ActionState, lira, str, toActionError } from '@/lib/action-result';

async function run(paths: string[], work: () => Promise<unknown>, message?: string): Promise<ActionState> {
  try {
    await work();
    for (const p of paths) revalidatePath(p);
    return { ok: true, message: message ?? null };
  } catch (err) {
    return toActionError(err);
  }
}

// ── orders ──
export async function cancelOrder(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  return run([`/admin/orders/${id}`, '/admin/orders'], () => api(`/admin/orders/${id}/cancel`, { method: 'POST', body: { reason: str(form, 'reason') } }), 'أُلغي الطلب وأُبلغ العميل');
}

export async function reassignOrder(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const phone = str(form, 'phone') ?? '';
  return run([`/admin/orders/${id}`], () => api(`/admin/orders/${id}/reassign`, { method: 'POST', body: { phone } }), phone ? 'أُسند الطلب للمندوب' : 'عاد الطلب إلى لوحة المندوبين');
}

export async function compensateOrder(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  return run([`/admin/orders/${id}`], () => api(`/admin/orders/${id}/compensate`, { method: 'POST', body: { amount: lira(form, 'amount'), reason: str(form, 'reason') } }), 'أُضيف التعويض لمحفظة العميل');
}

export async function addStaffNote(entityType: StaffNoteEntity, entityId: string, path: string, _: ActionState, form: FormData): Promise<ActionState> {
  return run([path], () => api('/admin/notes', { method: 'POST', body: { entityType, entityId, body: str(form, 'body') } }));
}

// ── people ──
export async function suspendUser(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  return run([`/admin/customers/${id}`], () => api(`/admin/customers/${id}/suspend`, { method: 'POST', body: { reason: str(form, 'reason') } }), 'أُوقف الحساب وسُجّل خروجه من كل الأجهزة');
}

export async function reactivateUser(id: string, _: ActionState): Promise<ActionState> {
  return run([`/admin/customers/${id}`], () => api(`/admin/customers/${id}/reactivate`, { method: 'POST' }), 'أُعيد تفعيل الحساب');
}

export async function signOutUser(id: string, _: ActionState): Promise<ActionState> {
  return run([`/admin/customers/${id}`], () => api(`/admin/customers/${id}/sign-out`, { method: 'POST' }), 'سُجّل خروجه من كل الأجهزة');
}

/** «نسيت كلمة السر»: the code is shown once, to be read out to the person. */
export async function issueRecoveryCode(id: string, _: ActionState & { code?: RecoveryCode }): Promise<ActionState & { code?: RecoveryCode }> {
  try {
    return { ok: true, code: await api<RecoveryCode>(`/admin/customers/${id}/recovery-code`, { method: 'POST' }) };
  } catch (err) {
    return toActionError(err);
  }
}

export async function confirmCustomerPhone(id: string, _: ActionState): Promise<ActionState> {
  return run([`/admin/customers/${id}`], () => api(`/admin/customers/${id}/confirm-phone`, { method: 'POST' }), 'تأكّد الرقم');
}

export async function saveContact(_: ActionState, form: FormData): Promise<ActionState> {
  return run(['/admin/support'], () => api('/admin/contact', { method: 'PUT', body: { supportPhone: str(form, 'supportPhone') ?? null } }), 'تم الحفظ');
}

// ── support (staff) ──
export async function replyTicket(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  return run([`/admin/support/${id}`, '/admin/support'], () =>
    api(`/admin/support/tickets/${id}/messages`, { method: 'POST', body: { body: str(form, 'body'), internal: form.get('internal') === 'on' } }),
  );
}

export async function updateTicket(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const assignee = form.get('assigneeId');
  const body = {
    ...(str(form, 'status') && { status: str(form, 'status') }),
    ...(str(form, 'priority') && { priority: str(form, 'priority') }),
    ...(typeof assignee === 'string' && { assigneeId: assignee === '' ? null : assignee }),
  };
  return run([`/admin/support/${id}`, '/admin/support'], () => api(`/admin/support/tickets/${id}`, { method: 'PATCH', body }), 'تم الحفظ');
}

// ── support (anyone) ──
export async function openTicket(_: ActionState, form: FormData): Promise<ActionState> {
  let id: string;
  try {
    const t = await api<SupportTicket>('/support/tickets', {
      method: 'POST',
      body: { category: str(form, 'category'), subject: str(form, 'subject'), body: str(form, 'body'), orderId: str(form, 'orderId'), rideId: str(form, 'rideId') },
    });
    id = t.id;
  } catch (err) {
    return toActionError(err);
  }
  redirect(`/help/${id}`);
}

export async function replyMyTicket(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  return run([`/help/${id}`], () => api(`/support/tickets/${id}/messages`, { method: 'POST', body: { body: str(form, 'body') } }));
}
