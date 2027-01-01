import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type AcceptInviteInput, type AuthTokens, type InviteStaffInput, type InviteView, isStaff, type NewStaffInvite, type StaffInvite } from '@dari/contracts';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { assertCanGrant } from '../../common/auth/can-grant';
import type { ClientMeta } from '../../common/auth/decorators';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { RateLimiter } from '../../common/rate-limiter';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { staffInvites, userPasswords, users } from '../../infrastructure/database/schema';
import { AuditService } from '../platform/audit.service';
import { hashPassword } from './password-hash';
import { TokenService } from './token.service';

const INVITE_DAYS = 7;
const TRIES_PER_HOUR = 60;

type Invite = typeof staffInvites.$inferSelect;
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const isOpen = and(isNull(staffInvites.usedAt), gt(staffInvites.expiresAt, sql`now()`));
const view = ({ id, name, role, permissions, expiresAt }: Invite): StaffInvite => ({ id, name, role, permissions, expiresAt: expiresAt.toISOString() });

/** Also used by the server's own tool (`cli/invite`), before any admin has signed in. */
export async function newInvite(db: DbExecutor, input: InviteStaffInput, createdById: string | null): Promise<NewStaffInvite> {
  const token = randomBytes(24).toString('base64url');
  const [row] = await db
    .insert(staffInvites)
    .values({ name: input.name, role: input.role, permissions: [...new Set(input.permissions)], tokenHash: hashOf(token), createdById, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) })
    .returning();
  return { ...view(row!), token };
}

/**
 * A link that brings one person into the staff area. It needs no phone number beforehand: the
 * person types their own and picks a password, so nobody else ever knows it. Single use.
 */
@Injectable()
export class InvitesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly tokens: TokenService,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
  ) {}

  async create(actor: AuthUser, input: InviteStaffInput): Promise<NewStaffInvite> {
    assertCanGrant(actor, input.role, input.permissions);
    return this.db.transaction(async (tx) => {
      const invite = await newInvite(tx, input, actor.id);
      await this.audit.record(tx, { actorId: actor.id, action: 'staff.invited', entityType: 'invite', entityId: invite.id, changes: { name: invite.name, role: invite.role, permissions: invite.permissions } });
      return invite;
    });
  }

  async pending(): Promise<StaffInvite[]> {
    return (await this.db.select().from(staffInvites).where(isOpen).orderBy(desc(staffInvites.id))).map(view);
  }

  async cancel(actor: AuthUser, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.delete(staffInvites).where(and(eq(staffInvites.id, id), isNull(staffInvites.usedAt))).returning({ name: staffInvites.name });
      if (!row) throw new NotFoundError('الدعوة');
      await this.audit.record(tx, { actorId: actor.id, action: 'staff.invite_cancelled', entityType: 'invite', entityId: id, changes: { name: row.name } });
    });
  }

  async view(token: string, client: ClientMeta): Promise<InviteView> {
    await this.slowDown(client);
    const [row] = await this.db.select().from(staffInvites).where(and(eq(staffInvites.tokenHash, hashOf(token)), isOpen));
    if (!row) throw new NotFoundError('الدعوة');
    return { name: row.name, role: row.role };
  }

  /** Someone new to Dari. A number that already has an account is never taken over: its owner signs in, then accepts. */
  async register(token: string, input: AcceptInviteInput, client: ClientMeta): Promise<AuthTokens> {
    await this.slowDown(client);
    const hash = await hashPassword(input.password);
    const user = await this.db.transaction(async (tx) => {
      const invite = await this.claim(tx, token);
      const [row] = await tx
        .insert(users)
        .values({ phone: input.phone, name: invite.name, role: invite.role, permissions: invite.permissions })
        .onConflictDoNothing({ target: users.phone })
        .returning();
      if (!row) throw new ConflictError('هذا الرقم له حساب في داري. ادخل به أولاً، ثم افتح رابط الدعوة من جديد', 'PHONE_TAKEN');
      await tx.insert(userPasswords).values({ userId: row.id, hash });
      await this.joined(tx, invite, row.id, client);
      return row;
    });
    return this.tokens.issue(user, { deviceName: input.deviceName ?? client.userAgent ?? undefined, ip: client.ip });
  }

  /** Someone already signed in: the rights join their account, and a fresh session carries them. */
  async accept(token: string, actor: AuthUser, client: ClientMeta): Promise<AuthTokens> {
    await this.slowDown(client);
    const user = await this.db.transaction(async (tx) => {
      const [me] = await tx.select().from(users).where(eq(users.id, actor.id)).for('update');
      if (!me || isStaff(me)) throw new ConflictError('حسابك هذا من الفريق أصلاً، والرابط لشخص آخر', 'ALREADY_STAFF');
      const invite = await this.claim(tx, token);
      const [row] = await tx
        .update(users)
        .set({ role: invite.role, permissions: invite.permissions, name: me.name ?? invite.name })
        .where(eq(users.id, me.id))
        .returning();
      await this.joined(tx, invite, me.id, client);
      return row!;
    });
    return this.tokens.issue(user, { deviceName: client.userAgent ?? undefined, ip: client.ip });
  }

  private async claim(tx: DbExecutor, token: string): Promise<Invite> {
    const [invite] = await tx.update(staffInvites).set({ usedAt: new Date() }).where(and(eq(staffInvites.tokenHash, hashOf(token)), isOpen)).returning();
    if (!invite) throw new ConflictError('الرابط مستعمل أو انتهت مدته. اطلب رابطاً جديداً ممن دعاك', 'INVITE_CLOSED');
    return invite;
  }

  private async joined(tx: DbExecutor, invite: Invite, userId: string, client: ClientMeta): Promise<void> {
    await tx.update(staffInvites).set({ usedById: userId }).where(eq(staffInvites.id, invite.id));
    await this.audit.record(tx, { actorId: userId, action: 'staff.joined', entityType: 'user', entityId: userId, ip: client.ip, changes: { role: invite.role, permissions: invite.permissions } });
  }

  private slowDown(client: ClientMeta): Promise<void> {
    return this.limiter.hit(`auth:invite:ip:${client.ip}`, TRIES_PER_HOUR, 3600);
  }
}
