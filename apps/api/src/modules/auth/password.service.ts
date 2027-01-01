import { Inject, Injectable } from '@nestjs/common';
import { type AuthTokens, passwordIsPhone, type PasswordLoginInput, type RecoverPasswordInput, type RegisterInput, type SetPasswordInput } from '@dari/contracts';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import type { ClientMeta } from '../../common/auth/decorators';
import { ConflictError, UnauthorizedError, ValidationError } from '../../common/errors/app-error';
import { RateLimiter } from '../../common/rate-limiter';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { sessions, userPasswords, users } from '../../infrastructure/database/schema';
import { AuditService } from '../platform/audit.service';
import { hashPassword, verifyPassword } from './password-hash';
import { RecoveryCodes } from './recovery-codes';
import { TokenService } from './token.service';

const QUARTER_HOUR = 15 * 60;
const MAX_FAILS_PER_PHONE = 10;
/** High on purpose: a whole neighbourhood can share one address behind the mobile network. */
const MAX_FAILS_PER_IP = 150;
const MAX_REGISTRATIONS_PER_IP = 60;
/** Checked when the phone is unknown, so both answers take the same time. */
const NOBODY = hashPassword('nobody has this password');

/** Phone + password: works with no outside service. */
@Injectable()
export class PasswordService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly tokens: TokenService,
    private readonly limiter: RateLimiter,
    private readonly codes: RecoveryCodes,
    private readonly audit: AuditService,
  ) {}

  /**
   * A new account. The number stays «unverified» until its owner proves it, and a number that
   * already has an account (staff included) can never be taken this way.
   */
  async register(input: RegisterInput, client: ClientMeta): Promise<AuthTokens> {
    await this.limiter.hit(`auth:register:ip:${client.ip}`, MAX_REGISTRATIONS_PER_IP, 3600);
    const hash = await hashPassword(input.password);
    const user = await this.db.transaction(async (tx) => {
      const [row] = await tx.insert(users).values({ phone: input.phone, name: input.name }).onConflictDoNothing({ target: users.phone }).returning();
      if (!row) throw new ConflictError('هذا الرقم له حساب. ادخل بكلمة السر، أو اضغط «نسيت كلمة السر»', 'PHONE_TAKEN');
      await tx.insert(userPasswords).values({ userId: row.id, hash });
      return row;
    });
    return this.tokens.issue(user, { deviceName: input.deviceName ?? client.userAgent ?? undefined, ip: client.ip });
  }

  async login(input: PasswordLoginInput, client: ClientMeta): Promise<AuthTokens> {
    const byPhone = `auth:fail:phone:${input.phone}`;
    const byIp = `auth:fail:ip:${client.ip}`;
    await this.limiter.check(byPhone, MAX_FAILS_PER_PHONE);
    await this.limiter.check(byIp, MAX_FAILS_PER_IP);
    const [row] = await this.db
      .select({ user: users, hash: userPasswords.hash })
      .from(users)
      .innerJoin(userPasswords, eq(userPasswords.userId, users.id))
      .where(and(eq(users.phone, input.phone), isNull(users.deletedAt)));
    const ok = await verifyPassword(input.password, row?.hash ?? (await NOBODY));
    if (!row || !ok) {
      await this.limiter.hit(byPhone, MAX_FAILS_PER_PHONE, QUARTER_HOUR);
      await this.limiter.hit(byIp, MAX_FAILS_PER_IP, QUARTER_HOUR);
      throw new UnauthorizedError('الرقم أو كلمة السر غير صحيحة');
    }
    await this.limiter.clear(byPhone);
    return this.tokens.issue(row.user, { deviceName: input.deviceName ?? client.userAgent ?? undefined, ip: client.ip });
  }

  /** From the account page. Other devices are signed out. */
  async set(actor: AuthUser, input: SetPasswordInput): Promise<void> {
    const [row] = await this.db
      .select({ phone: users.phone, hash: userPasswords.hash })
      .from(users)
      .leftJoin(userPasswords, eq(userPasswords.userId, users.id))
      .where(eq(users.id, actor.id));
    if (!row) throw new UnauthorizedError();
    if (row.hash) {
      const key = `auth:fail:set:${actor.id}`;
      await this.limiter.check(key, MAX_FAILS_PER_PHONE);
      if (!input.current || !(await verifyPassword(input.current, row.hash))) {
        await this.limiter.hit(key, MAX_FAILS_PER_PHONE, QUARTER_HOUR);
        throw new ValidationError('كلمة السر الحالية غير صحيحة', [{ path: 'current', message: 'غير صحيحة' }]);
      }
    }
    this.refusePhone(input.password, row.phone);
    const hash = await hashPassword(input.password);
    await this.db.transaction(async (tx) => {
      await tx.insert(userPasswords).values({ userId: actor.id, hash }).onConflictDoUpdate({ target: userPasswords.userId, set: { hash, updatedAt: new Date() } });
      await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, actor.id), ne(sessions.id, actor.sessionId), isNull(sessions.revokedAt)));
      await this.audit.record(tx, { actorId: actor.id, action: 'user.password', entityType: 'user', entityId: actor.id });
    });
  }

  /** «نسيت كلمة السر»: a code from support proves the number as well. */
  async recover(input: RecoverPasswordInput, client: ClientMeta): Promise<AuthTokens> {
    await this.limiter.hit(`auth:recover:ip:${client.ip}`, MAX_FAILS_PER_IP, QUARTER_HOUR);
    this.refusePhone(input.password, input.phone);
    await this.codes.consume(input.phone, input.code);
    const hash = await hashPassword(input.password);
    const user = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(users)
        .set({ phoneVerifiedAt: sql`coalesce(${users.phoneVerifiedAt}, now())` })
        .where(and(eq(users.phone, input.phone), isNull(users.deletedAt)))
        .returning();
      if (!row) throw new UnauthorizedError('لا حساب بهذا الرقم');
      await tx.insert(userPasswords).values({ userId: row.id, hash }).onConflictDoUpdate({ target: userPasswords.userId, set: { hash, updatedAt: new Date() } });
      await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, row.id), isNull(sessions.revokedAt)));
      await this.audit.record(tx, { actorId: row.id, action: 'user.password_recovered', entityType: 'user', entityId: row.id, ip: client.ip });
      return row;
    });
    await this.limiter.clear(`auth:fail:phone:${input.phone}`);
    return this.tokens.issue(user, { deviceName: input.deviceName ?? client.userAgent ?? undefined, ip: client.ip });
  }

  private refusePhone(password: string, phone: string): void {
    if (passwordIsPhone(password, phone)) throw new ValidationError('لا تجعل رقم هاتفك كلمة السر', [{ path: 'password', message: 'لا تجعل رقم هاتفك كلمة السر' }]);
  }
}
