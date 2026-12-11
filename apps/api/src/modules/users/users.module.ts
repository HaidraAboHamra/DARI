import { Global, Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { AccountService } from './account.service';
import { UsersService } from './users.service';

@Global()
@Module({ controllers: [UsersController], providers: [UsersService, AccountService], exports: [UsersService] })
export class UsersModule {}
