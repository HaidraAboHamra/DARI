import { Global, Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { AccountService } from './account.service';
import { AddressesService } from './addresses.service';
import { UsersService } from './users.service';

@Global()
@Module({ controllers: [UsersController], providers: [UsersService, AccountService, AddressesService], exports: [UsersService] })
export class UsersModule {}
