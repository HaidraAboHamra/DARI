import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { TeamModule } from '../team/team.module';

@Module({ imports: [TeamModule], controllers: [AdminController], providers: [AdminService] })
export class AdminModule {}
