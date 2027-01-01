'use server';

import type { AuthTokens, SignInProvider } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { type ActionState, str, toActionError } from '@/lib/action-result';
import { clearPending, pendingSignIn } from '@/lib/pending-sign-in';
import { safeNext } from '@/lib/safe-next';
import { clearSession, saveSession } from '@/lib/session';

/** What the person typed, so a refused form does not empty itself (never the password). */
type SignInState = ActionState & { phone?: string; name?: string };

async function signIn(path: string, body: Record<string, unknown>, next: string | undefined, kept: Omit<SignInState, keyof ActionState>): Promise<SignInState> {
  try {
    await saveSession(await api<AuthTokens>(path, { method: 'POST', body: { ...body, deviceName: 'web' }, authenticated: false }));
  } catch (err) {
    return { ...toActionError(err), ...kept };
  }
  redirect(safeNext(next));
}

export async function login(_: SignInState, form: FormData): Promise<SignInState> {
  const phone = str(form, 'phone');
  if (!phone) return { error: 'أدخل رقم الموبايل' };
  return signIn('/auth/password/login', { phone, password: form.get('password') }, str(form, 'next'), { phone });
}

export async function register(_: SignInState, form: FormData): Promise<SignInState> {
  const [phone, name] = [str(form, 'phone'), str(form, 'name')];
  return signIn('/auth/password/register', { phone: phone ?? '', name: name ?? '', password: form.get('password') }, str(form, 'next'), { phone, name });
}

/** «نسيت كلمة السر» with a code from Dari support. */
export async function recover(_: SignInState, form: FormData): Promise<SignInState> {
  const phone = str(form, 'phone');
  return signIn('/auth/password/recover', { phone: phone ?? '', code: str(form, 'code') ?? '', password: form.get('password') }, '/account', { phone });
}

/** After Google (which shares no phone number): the number once, then in. */
export async function completeSignIn(_: SignInState, form: FormData): Promise<SignInState> {
  const pending = await pendingSignIn();
  if (!pending) redirect('/login?error=expired');
  const [phone, name] = [str(form, 'phone'), str(form, 'name')];
  try {
    await saveSession(await api<AuthTokens>('/auth/provider/complete', { method: 'POST', body: { ticket: pending.ticket, phone: phone ?? '', name, deviceName: 'web' }, authenticated: false }));
  } catch (err) {
    return { ...toActionError(err), phone, name };
  }
  await clearPending();
  redirect(safeNext(pending.next));
}

export async function setPassword(_: ActionState, form: FormData): Promise<ActionState> {
  const current = form.get('current');
  try {
    await api('/auth/password', { method: 'PUT', body: { password: form.get('password'), ...(typeof current === 'string' && { current }) } });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath('/account/security');
  return { ok: true, message: 'حُفظت كلمة السر، وخرج حسابك من الأجهزة الأخرى' };
}

export async function unlinkProvider(provider: SignInProvider, _: ActionState): Promise<ActionState> {
  try {
    await api(`/auth/provider/${provider}`, { method: 'DELETE' });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath('/account/security');
  return { ok: true };
}

/** Confirms the signed-in person's own number: the session stays, the «unverified» mark goes. */
export async function confirmPhone(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await saveSession(await api<AuthTokens>('/auth/otp/verify', { method: 'POST', body: { phone: str(form, 'phone'), code: str(form, 'code') ?? '', deviceName: 'web' } }));
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath('/account/security');
  return { ok: true, message: 'تأكّد رقمك' };
}

export async function requestOtp(_: ActionState, form: FormData): Promise<ActionState & { phone?: string }> {
  const phone = str(form, 'phone');
  if (!phone) return { error: 'أدخل رقم الموبايل' };
  try {
    await api('/auth/otp/request', { method: 'POST', body: { phone }, authenticated: false });
    return { ok: true, phone };
  } catch (err) {
    return { ...toActionError(err), phone };
  }
}

export async function verifyOtp(_: ActionState, form: FormData): Promise<ActionState> {
  const phone = str(form, 'phone');
  const code = str(form, 'code');
  const next = safeNext(str(form, 'next'));
  try {
    const tokens = await api<AuthTokens>('/auth/otp/verify', {
      method: 'POST',
      body: { phone, code, deviceName: 'web' },
      authenticated: false,
    });
    await saveSession(tokens);
  } catch (err) {
    return toActionError(err);
  }
  redirect(next);
}

export async function logout(): Promise<void> {
  await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
  await clearSession();
  redirect('/');
}

export async function updateProfile(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/me', { method: 'PATCH', body: { name: str(form, 'name') } });
    return { ok: true, message: 'تم الحفظ' };
  } catch (err) {
    return toActionError(err);
  }
}

/** Right to erasure: the API refuses without the exact confirmation phrase. */
export async function deleteAccount(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/me', { method: 'DELETE', body: { confirm: str(form, 'confirm') ?? '' } });
  } catch (err) {
    return toActionError(err);
  }
  await clearSession();
  redirect('/?account=deleted');
}
