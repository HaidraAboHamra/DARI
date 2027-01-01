import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  type AcceptInviteInput,
  acceptInviteSchema,
  type AuthTokens,
  type InviteStaffInput,
  inviteStaffSchema,
  type InviteView,
  type NewStaffInvite,
  type StaffInvite,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { Client, type ClientMeta, CurrentUser, Public, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { InvitesService } from './invites.service';

const token = zod(z.string().regex(/^[\w-]{20,64}$/));

/** Invitations to the staff area: made and cancelled by staff, opened by the person invited. */
@Controller({ version: '1' })
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @RequirePermission('users.roles')
  @Get('admin/staff/invites')
  pending(): Promise<StaffInvite[]> {
    return this.invites.pending();
  }

  @RequirePermission('users.roles')
  @Post('admin/staff/invites')
  create(@CurrentUser() user: AuthUser, @Body(zod(inviteStaffSchema)) body: InviteStaffInput): Promise<NewStaffInvite> {
    return this.invites.create(user, body);
  }

  @RequirePermission('users.roles')
  @Delete('admin/staff/invites/:id')
  @HttpCode(204)
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.invites.cancel(user, id);
  }

  @Public()
  @Get('auth/invites/:token')
  view(@Param('token', token) value: string, @Client() client: ClientMeta): Promise<InviteView> {
    return this.invites.view(value, client);
  }

  @Public()
  @Post('auth/invites/:token/register')
  register(@Param('token', token) value: string, @Body(zod(acceptInviteSchema)) body: AcceptInviteInput, @Client() client: ClientMeta): Promise<AuthTokens> {
    return this.invites.register(value, body, client);
  }

  @Post('auth/invites/:token/accept')
  @HttpCode(200)
  accept(@Param('token', token) value: string, @CurrentUser() user: AuthUser, @Client() client: ClientMeta): Promise<AuthTokens> {
    return this.invites.accept(value, user, client);
  }
}
