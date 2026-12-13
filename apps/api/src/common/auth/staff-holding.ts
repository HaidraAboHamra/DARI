import { rolesWithPermission, type PlatformPermission } from '@dari/contracts';
import { and, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { users } from '../../infrastructure/database/schema';

/**
 * WHERE clause for "live users who hold this permission", either through their role preset
 * or a personal grant. Admins always qualify.
 */
export function holdsPermission(permission: PlatformPermission): SQL {
  const roles = [...new Set([...rolesWithPermission(permission), 'admin' as const])];
  return and(isNull(users.deletedAt), or(inArray(users.role, roles), sql`${permission} = any(${users.permissions})`))!;
}
