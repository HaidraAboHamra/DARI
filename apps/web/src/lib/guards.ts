import 'server-only';
import { hasPlatformPermission, type PlatformPermission, type PlatformRole } from '@dari/contracts';
import { redirect } from 'next/navigation';
import { currentUser, type SessionUser } from './session';

/** Server-side page guard: unauthenticated users go to login and come back. */
export async function requireUser(next: string, roles?: PlatformRole[]): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (roles && !roles.includes(user.role) && user.role !== 'admin') redirect('/');
  return user;
}

/**
 * Staff page guard: the user must hold at least one of the permissions. Returns the user and a
 * `can` helper so the page renders only the sections the API would allow anyway.
 */
export async function requirePermission(next: string, ...anyOf: PlatformPermission[]) {
  const user = await requireUser(next);
  const can = (p: PlatformPermission) => hasPlatformPermission(user.role, p);
  if (!anyOf.some(can)) redirect('/account');
  return { user, can };
}
