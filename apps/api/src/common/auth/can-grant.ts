import { PLATFORM_ROLE_PERMISSIONS, type PlatformPermission, platformPermissionsOf, type PlatformRole } from '@dari/contracts';
import { ForbiddenError } from '../errors/app-error';
import type { AuthUser } from './auth-user';

/** Nobody grants more than they hold; only a full admin makes admins or hands out `users.roles`. */
export function assertCanGrant(actor: AuthUser, role: PlatformRole, permissions: readonly PlatformPermission[]): void {
  if (actor.role === 'admin') return;
  if (role === 'admin' || permissions.includes('users.roles') || PLATFORM_ROLE_PERMISSIONS[role].includes('users.roles')) {
    throw new ForbiddenError('منح الإدارة أو صلاحية إضافة الموظفين للمدير العام فقط');
  }
  const mine = platformPermissionsOf(actor);
  const extra = [...PLATFORM_ROLE_PERMISSIONS[role], ...permissions].filter((p) => !mine.includes(p));
  if (extra.length) throw new ForbiddenError('لا يمكنك منح صلاحيات لا تملكها');
}
