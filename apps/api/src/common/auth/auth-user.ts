import type { PlatformRole } from '@dari/contracts';

/** Identity attached to an authenticated request (decoded from the access token). */
export interface AuthUser {
  id: string;
  role: PlatformRole;
  /** Personal permission grants on top of the role preset. */
  permissions?: string[] | undefined;
  sessionId: string;
}

export interface AccessTokenClaims {
  sub: string;
  role: PlatformRole;
  sid: string;
  /** Personal permission grants (omitted when none). */
  perms?: string[];
}
