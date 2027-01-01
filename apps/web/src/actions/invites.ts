'use server';

import type { AuthTokens, NewStaffInvite } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, str, toActionError } from '@/lib/action-result';
import { api } from '@/lib/api';
import { saveSession } from '@/lib/session';

export type InviteState = ActionState & { name?: string; path?: string };

/** The link is shown this once: only its hash is kept. */
export async function inviteStaff(_: InviteState, form: FormData): Promise<InviteState> {
  const name = str(form, 'name');
  try {
    const invite = await api<NewStaffInvite>('/admin/staff/invites', { method: 'POST', body: { name: name ?? '', role: str(form, 'role'), permissions: form.getAll('permissions') } });
    revalidatePath('/admin/staff');
    return { ok: true, name: invite.name, path: `/join/${invite.token}` };
  } catch (err) {
    return { ...toActionError(err), name };
  }
}

export async function cancelInvite(id: string): Promise<ActionState> {
  try {
    await api(`/admin/staff/invites/${id}`, { method: 'DELETE' });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath('/admin/staff');
  return { ok: true };
}

/** A new account from the invitation: the person's own number and password. */
export async function joinTeam(token: string, _: ActionState & { phone?: string }, form: FormData): Promise<ActionState & { phone?: string }> {
  const phone = str(form, 'phone');
  try {
    const body = { phone: phone ?? '', password: form.get('password'), deviceName: 'web' };
    await saveSession(await api<AuthTokens>(`/auth/invites/${token}/register`, { method: 'POST', body, authenticated: false }));
  } catch (err) {
    return { ...toActionError(err), phone };
  }
  redirect('/admin');
}

/** The signed-in person takes the invitation into the account they already have. */
export async function acceptInvite(token: string, _: ActionState): Promise<ActionState> {
  try {
    await saveSession(await api<AuthTokens>(`/auth/invites/${token}/accept`, { method: 'POST' }));
  } catch (err) {
    return toActionError(err);
  }
  redirect('/admin');
}
