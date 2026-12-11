import { Module } from '@nestjs/common';
import { FinanceService } from './finance.service';
import { TeamAccessService } from './team-access';
import { TeamAdminController, TeamController } from './team.controller';
import { TeamService } from './team.service';

/** Team profit sharing: departments, tasks, the ledger, monthly close and payouts. */
@Module({
  controllers: [TeamController, TeamAdminController],
  providers: [TeamService, FinanceService, TeamAccessService],
  exports: [FinanceService],
})
export class TeamModule {}
