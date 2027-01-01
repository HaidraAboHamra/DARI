import { Inject, Injectable } from '@nestjs/common';
import type { UpdateProfileInput, UserProfile } from '@dari/contracts';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { sessions, userIdentities, userPasswords, users } from '../../infrastructure/database/schema';
import { CitiesService } from '../cities/cities.service';

type UserRow = typeof users.$inferSelect;

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly cities: CitiesService,
  ) {}

  /**
   * The caller proved they hold this number, so the account is theirs: created on first use, and
   * if someone had signed up on it without proof, their password, links and sessions end here.
   */
  async claimVerified(phone: string, name?: string): Promise<UserRow> {
    return this.db.transaction(async (tx) => {
      const [created] = await tx.insert(users).values({ phone, name: name ?? null, phoneVerifiedAt: new Date() }).onConflictDoNothing({ target: users.phone }).returning();
      if (created) return created;
      const [user] = await tx.select().from(users).where(eq(users.phone, phone)).for('update');
      if (!user!.phoneVerifiedAt) {
        await tx.delete(userPasswords).where(eq(userPasswords.userId, user!.id));
        await tx.delete(userIdentities).where(eq(userIdentities.userId, user!.id));
        await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, user!.id), isNull(sessions.revokedAt)));
      }
      const [row] = await tx
        .update(users)
        .set({ lastSeenAt: sql`now()`, phoneVerifiedAt: sql`coalesce(${users.phoneVerifiedAt}, now())` })
        .where(eq(users.id, user!.id))
        .returning();
      return row!;
    });
  }

  /** The signed-in owner proved their own number: everything they set up stays. */
  async confirmOwnPhone(id: string, phone: string): Promise<UserRow | null> {
    const [row] = await this.db.update(users).set({ phoneVerifiedAt: sql`now()` }).where(and(eq(users.id, id), eq(users.phone, phone))).returning();
    return row ?? null;
  }

  /** An account for someone who has not signed up yet (a colleague added by phone). Nothing is proved by it. */
  async ensureByPhone(phone: string): Promise<UserRow> {
    await this.db.insert(users).values({ phone }).onConflictDoNothing({ target: users.phone });
    return (await this.findByPhone(phone))!;
  }

  async findById(id: string): Promise<UserRow> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!row) throw new NotFoundError('المستخدم');
    return row;
  }

  async findByPhone(phone: string): Promise<UserRow | null> {
    const [row] = await this.db.select().from(users).where(eq(users.phone, phone)).limit(1);
    return row ?? null;
  }

  async getProfile(id: string): Promise<UserProfile> {
    return toProfile(await this.findById(id));
  }

  async updateProfile(id: string, input: UpdateProfileInput): Promise<UserProfile> {
    const cityId = input.citySlug ? (await this.cities.getBySlug(input.citySlug)).id : undefined;
    const [row] = await this.db
      .update(users)
      .set({ ...(input.name !== undefined && { name: input.name }), ...(cityId && { cityId }) })
      .where(eq(users.id, id))
      .returning();
    if (!row) throw new NotFoundError('المستخدم');
    return toProfile(row);
  }
}

/**
 * Rights are given to a phone number, so the account behind it must be the owner's: one opened
 * with only a password proves nothing until the number is confirmed.
 */
export async function assertTrustedPhone(tx: DbExecutor, userId: string): Promise<void> {
  const [u] = await tx
    .select({ verified: users.phoneVerifiedAt, password: userPasswords.userId, identity: sql<boolean>`exists (select 1 from user_identities i where i.user_id = "users"."id")` })
    .from(users)
    .leftJoin(userPasswords, eq(userPasswords.userId, users.id))
    .where(eq(users.id, userId));
  if (u && !u.verified && (u.password || u.identity)) {
    throw new ConflictError('صاحب هذا الرقم لم يؤكّده بعد. اتصل به وتأكّد أنه هو، ثم اضغط «أكّد الرقم» في صفحة العميل', 'PHONE_UNVERIFIED');
  }
}

export function toProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    role: row.role,
    permissions: row.permissions ?? [],
    cityId: row.cityId,
    phoneVerified: row.phoneVerifiedAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}
