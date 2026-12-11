import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type AddTeamMemberInput,
  addTeamMemberSchema,
  type CreateDepartmentInput,
  createDepartmentSchema,
  type CreateLedgerEntryInput,
  createLedgerEntrySchema,
  type CreatePayoutInput,
  createPayoutSchema,
  type CreateTaskInput,
  createTaskSchema,
  ledgerQuerySchema,
  monthSchema,
  type ReviewTaskInput,
  reviewTaskSchema,
  type SetSharesInput,
  setSharesSchema,
  type TaskQuery,
  taskQuerySchema,
  type UpdateDepartmentInput,
  updateDepartmentSchema,
  type UpdateTaskInput,
  updateTaskSchema,
  type UpdateTeamMemberInput,
  updateTeamMemberSchema,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { FinanceService } from './finance.service';
import { TeamService } from './team.service';

const monthParam = z.object({ month: monthSchema });
const payoutQuery = z.object({ userId: z.uuid().optional() });

/** Team members: their own page, and tasks (scoped by role inside the service). */
@Controller({ path: 'team', version: '1' })
export class TeamController {
  constructor(private readonly team: TeamService) {}

  /** Cheap check for menus: is this person on the team, and do they lead a department? */
  @Get('access')
  async accessOf(@CurrentUser() user: AuthUser) {
    return this.team.accessSummary(user);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.team.me(user);
  }

  @Get('departments')
  departments(@CurrentUser() user: AuthUser) {
    return this.team.departmentsFor(user);
  }

  @Get('tasks')
  tasks(@CurrentUser() user: AuthUser, @Query(zod(taskQuerySchema)) q: TaskQuery) {
    return this.team.tasks(user, q);
  }

  @Post('tasks')
  createTask(@CurrentUser() user: AuthUser, @Body(zod(createTaskSchema)) body: CreateTaskInput) {
    return this.team.createTask(user, body);
  }

  @Patch('tasks/:id')
  @HttpCode(204)
  updateTask(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(updateTaskSchema)) body: UpdateTaskInput) {
    return this.team.updateTask(user, id, body);
  }

  @Post('tasks/:id/review')
  @HttpCode(204)
  review(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(reviewTaskSchema)) body: ReviewTaskInput) {
    return this.team.reviewTask(user, id, body);
  }

  @Delete('tasks/:id')
  @HttpCode(204)
  deleteTask(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.team.deleteTask(user, id);
  }
}

/**
 * Staff area. Team setup needs `team.manage`; the books need `finance.view` to read and
 * `finance.manage` to change (route-level permissions override the class one).
 */
@RequirePermission('team.manage')
@Controller({ path: 'admin/team', version: '1' })
export class TeamAdminController {
  constructor(
    private readonly team: TeamService,
    private readonly finance: FinanceService,
  ) {}

  @Post('departments')
  createDepartment(@CurrentUser() admin: AuthUser, @Body(zod(createDepartmentSchema)) body: CreateDepartmentInput) {
    return this.team.createDepartment(admin, body);
  }

  @Patch('departments/:id')
  @HttpCode(204)
  updateDepartment(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(updateDepartmentSchema)) body: UpdateDepartmentInput) {
    return this.team.updateDepartment(admin, id, body);
  }

  @Put('shares')
  @HttpCode(204)
  setShares(@CurrentUser() admin: AuthUser, @Body(zod(setSharesSchema)) body: SetSharesInput) {
    return this.team.setShares(admin, body);
  }

  @Post('members')
  addMember(@CurrentUser() admin: AuthUser, @Body(zod(addTeamMemberSchema)) body: AddTeamMemberInput) {
    return this.team.addMember(admin, body);
  }

  @Patch('members/:id')
  @HttpCode(204)
  updateMember(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(updateTeamMemberSchema)) body: UpdateTeamMemberInput) {
    return this.team.updateMember(admin, id, body);
  }

  @Post('demo/clear')
  clearDemo(@CurrentUser() admin: AuthUser) {
    return this.team.clearDemo(admin);
  }

  @RequirePermission('finance.view')

  @Get('overview')
  overview() {
    return this.finance.overview();
  }

  @RequirePermission('finance.view')

  @Get('periods/:month')
  period(@Param(zod(monthParam)) p: z.infer<typeof monthParam>) {
    return this.finance.period(p.month);
  }

  @RequirePermission('finance.manage')

  @Post('periods/:month/close')
  close(@CurrentUser() admin: AuthUser, @Param(zod(monthParam)) p: z.infer<typeof monthParam>) {
    return this.finance.close(admin, p.month);
  }

  @RequirePermission('finance.view')

  @Get('ledger')
  ledger(@Query(zod(ledgerQuerySchema)) q: z.infer<typeof ledgerQuerySchema>) {
    return this.finance.entries(q.month, q.kind);
  }

  @RequirePermission('finance.manage')

  @Post('ledger')
  addEntry(@CurrentUser() admin: AuthUser, @Body(zod(createLedgerEntrySchema)) body: CreateLedgerEntryInput) {
    return this.finance.addEntry(admin, body);
  }

  @RequirePermission('finance.manage')

  @Delete('ledger/:id')
  @HttpCode(204)
  deleteEntry(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.finance.deleteEntry(admin, id);
  }

  @RequirePermission('finance.view')

  @Get('balances')
  balances() {
    return this.finance.balances();
  }

  @RequirePermission('finance.view')

  @Get('payouts')
  payouts(@Query(zod(payoutQuery)) q: z.infer<typeof payoutQuery>) {
    return this.finance.payouts(q.userId);
  }

  @RequirePermission('finance.manage')

  @Post('payouts')
  pay(@CurrentUser() admin: AuthUser, @Body(zod(createPayoutSchema)) body: CreatePayoutInput) {
    return this.finance.pay(admin, body);
  }
}
