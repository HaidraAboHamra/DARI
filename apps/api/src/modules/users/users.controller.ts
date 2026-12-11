import { Body, Controller, Delete, Get, Header, Patch, Req } from '@nestjs/common';
import { type DeleteAccountInput, deleteAccountSchema, type UpdateProfileInput, updateProfileSchema, type UserProfile } from '@dari/contracts';
import type { FastifyRequest } from 'fastify';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { AccountService } from './account.service';
import { UsersService } from './users.service';

@Controller({ path: 'me', version: '1' })
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly account: AccountService,
  ) {}

  @Get()
  me(@CurrentUser() user: AuthUser): Promise<UserProfile> {
    return this.users.getProfile(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body(zod(updateProfileSchema)) body: UpdateProfileInput): Promise<UserProfile> {
    return this.users.updateProfile(user.id, body);
  }

  /** Right of access: everything Dari holds about the caller, as a downloadable JSON file. */
  @Get('export')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Disposition', 'attachment; filename="dari-my-data.json"')
  exportData(@CurrentUser() user: AuthUser) {
    return this.account.exportData(user.id);
  }

  /** Right to erasure. Irreversible: the body must carry the confirmation phrase. */
  @Delete()
  remove(@CurrentUser() user: AuthUser, @Body(zod(deleteAccountSchema)) _body: DeleteAccountInput, @Req() req: FastifyRequest) {
    return this.account.deleteAccount(user.id, req.ip);
  }
}
