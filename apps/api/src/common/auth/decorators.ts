import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PlatformPermission, PlatformRole } from '@dari/contracts';
import type { FastifyRequest } from 'fastify';
import { UnauthorizedError } from '../errors/app-error';
import type { AuthUser } from './auth-user';

export const IS_PUBLIC = 'auth:isPublic';
export const PLATFORM_ROLES_KEY = 'auth:platformRoles';
export const PLATFORM_PERMISSIONS_KEY = 'auth:platformPermissions';

type RequestWithUser = FastifyRequest & { user?: AuthUser };

/** Route is reachable without a token; a valid token is still decoded when present. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Restricts a route to platform roles. Prefer `RequirePermission` for staff routes. */
export const RequirePlatformRole = (...roles: PlatformRole[]) => SetMetadata(PLATFORM_ROLES_KEY, roles);

/** Restricts a route to roles that hold this platform permission (see PLATFORM_ROLE_PERMISSIONS). */
export const RequirePermission = (permission: PlatformPermission) => SetMetadata(PLATFORM_PERMISSIONS_KEY, permission);

/** The authenticated user. Throws on public routes when no token was sent. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest<RequestWithUser>().user;
  if (!user) throw new UnauthorizedError();
  return user;
});

/** The authenticated user, or `null` for anonymous callers on public routes. */
export const OptionalUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser | null => ctx.switchToHttp().getRequest<RequestWithUser>().user ?? null,
);

export interface ClientMeta {
  ip: string;
  userAgent: string | null;
}

export const Client = createParamDecorator((_: unknown, ctx: ExecutionContext): ClientMeta => {
  const req = ctx.switchToHttp().getRequest<FastifyRequest>();
  return { ip: req.ip, userAgent: req.headers['user-agent'] ?? null };
});
