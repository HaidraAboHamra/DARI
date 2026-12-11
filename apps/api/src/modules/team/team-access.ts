import { Inject, Injectable } from '@nestjs/common';
import { hasPlatformPermission, monthStart } from '@dari/contracts';
import { and, eq, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, ForbiddenError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { teamDepartments, teamMembers, teamPeriods } from '../../infrastructure/database/schema';

export interface TeamAccess {
  userId: string;
  isAdmin: boolean;
  /** Active memberships in active departments. */
  memberOf: Set<string>;
  headOf: Set<string>;
}

/** Same key for every team write: writes share it, closing a month takes it exclusively. */
const PERIOD_LOCK = sql`hashtextextended('team:periods', 0)`;

/**
 * Who may do what in the team area. Admins: everything. Department heads: review and enter
 * tasks for their department (not approve their own). Members: propose their own tasks.
 */
@Injectable()
export class TeamAccessService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async of(user: AuthUser): Promise<TeamAccess> {
    const rows = await this.db
      .select({ departmentId: teamMembers.departmentId, isHead: teamMembers.isHead })
      .from(teamMembers)
      .innerJoin(teamDepartments, eq(teamDepartments.id, teamMembers.departmentId))
      .where(and(eq(teamMembers.userId, user.id), eq(teamMembers.active, true), eq(teamDepartments.active, true)));
    return {
      userId: user.id,
      isAdmin: hasPlatformPermission(user.role, 'team.manage'),
      memberOf: new Set(rows.map((r) => r.departmentId)),
      headOf: new Set(rows.filter((r) => r.isHead).map((r) => r.departmentId)),
    };
  }

  async requireTeam(user: AuthUser): Promise<TeamAccess> {
    const access = await this.of(user);
    if (!access.isAdmin && access.memberOf.size === 0) throw new ForbiddenError('هذا القسم لأعضاء فريق داري فقط');
    return access;
  }

  /** Called at the start of any transaction that changes a month's numbers. */
  async lockOpenMonth(tx: DbExecutor, month: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock_shared(${PERIOD_LOCK})`);
    const [closed] = await tx.select({ period: teamPeriods.period }).from(teamPeriods).where(eq(teamPeriods.period, monthStart(month)));
    if (closed) throw new ConflictError('هذا الشهر مُغلق ولا يمكن تعديل حساباته', 'PERIOD_CLOSED');
  }

  async lockForClose(tx: DbExecutor): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(${PERIOD_LOCK})`);
  }
}
