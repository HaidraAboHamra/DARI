import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Req } from '@nestjs/common';
import { type DeleteAccountInput, deleteAccountSchema, type SavedAddress, type SavedAddressInput, savedAddressSchema, type UpdateProfileInput, updateProfileSchema, type UserProfile } from '@dari/contracts';
import type { FastifyRequest } from 'fastify';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { AccountService } from './account.service';
import { AddressesService } from './addresses.service';
import { UsersService } from './users.service';

@Controller({ path: 'me', version: '1' })
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly account: AccountService,
    private readonly addresses: AddressesService,
  ) {}

  @Get()
  me(@CurrentUser() user: AuthUser): Promise<UserProfile> {
    return this.users.getProfile(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body(zod(updateProfileSchema)) body: UpdateProfileInput): Promise<UserProfile> {
    return this.users.updateProfile(user.id, body);
  }

  @Get('addresses')
  savedAddresses(@CurrentUser() user: AuthUser): Promise<SavedAddress[]> {
    return this.addresses.list(user.id);
  }

  @Post('addresses')
  addAddress(@CurrentUser() user: AuthUser, @Body(zod(savedAddressSchema)) body: SavedAddressInput): Promise<SavedAddress[]> {
    return this.addresses.add(user.id, body);
  }

  @Put('addresses/:id')
  updateAddress(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(savedAddressSchema)) body: SavedAddressInput): Promise<SavedAddress[]> {
    return this.addresses.update(user.id, id, body);
  }

  @Delete('addresses/:id')
  removeAddress(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<SavedAddress[]> {
    return this.addresses.remove(user.id, id);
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
