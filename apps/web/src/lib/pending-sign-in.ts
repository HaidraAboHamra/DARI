import 'server-only';
import type { SignInProvider } from '@dari/contracts';
import { cookies } from 'next/headers';
import { cookieOptions } from './session';

/** A provider sign-in waiting for the phone number. In an httpOnly cookie: the ticket never shows in an address. */
export interface PendingSignIn {
  ticket: string;
  name: string | null;
  provider: SignInProvider;
  next: string;
}
const COOKIE = 'dari_pending';

export async function savePending(pending: PendingSignIn): Promise<void> {
  (await cookies()).set(COOKIE, Buffer.from(JSON.stringify(pending)).toString('base64url'), cookieOptions(900));
}

export async function pendingSignIn(): Promise<PendingSignIn | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  try {
    return raw ? (JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as PendingSignIn) : null;
  } catch {
    return null;
  }
}

export async function clearPending(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
