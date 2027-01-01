import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type AuthTokens, type CompleteProviderInput, type FinishProviderInput, type HandoffInput, phoneSchema, type ProviderResult, SIGN_IN_PROVIDER_LABEL, type SignInProvider, type StartProviderInput } from '@dari/contracts';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type Redis from 'ioredis';
import type { AuthUser } from '../../common/auth/auth-user';
import type { ClientMeta } from '../../common/auth/decorators';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../common/errors/app-error';
import { RateLimiter } from '../../common/rate-limiter';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { userIdentities, userPasswords, users } from '../../infrastructure/database/schema';
import { REDIS } from '../../infrastructure/redis/redis.module';
import { UsersService } from '../users/users.service';
import { type IdClaims, type ProviderConfig, providersFrom, verifyIdToken } from './provider-config';
import { TokenService } from './token.service';

const ROUND_TRIP_SECONDS = 10 * 60;
const TICKET_SECONDS = 15 * 60;
const HANDOFF_SECONDS = 2 * 60;
const random = (bytes = 32) => randomBytes(bytes).toString('base64url');

interface RoundTrip {
  provider: SignInProvider;
  verifier: string;
  nonce: string;
  client: 'web' | 'app';
  /** App only: the secret the app must show to collect the result. */
  secret: string | null;
  next: string;
  linkTo: string | null;
}

/** What a finished round trip means, before any token exists (this is what waits in Redis for the app). */
type Outcome =
  | { kind: 'user'; userId: string; next: string }
  | { kind: 'linked'; provider: SignInProvider; next: string }
  | { kind: 'needs_phone'; ticket: string; name: string | null; provider: SignInProvider; next: string };

interface Ticket {
  provider: SignInProvider;
  subject: string;
  label: string | null;
  name: string | null;
}

/**
 * «الدخول عبر تلغرام / Google»: OpenID Connect code flow with PKCE, run entirely by the server.
 * The website and the app share it; the app gets its result through a one-time hand-off code.
 */
@Injectable()
export class ProviderSignInService {
  private readonly logger = new Logger('SignIn');
  readonly providers: Partial<Record<SignInProvider, ProviderConfig>>;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly users: UsersService,
    private readonly tokens: TokenService,
    private readonly limiter: RateLimiter,
  ) {
    this.providers = providersFrom(env);
  }

  enabled(provider: SignInProvider): boolean {
    return !!this.providers[provider];
  }

  async start(provider: SignInProvider, input: StartProviderInput, user: AuthUser | null): Promise<{ url: string; state: string; secret: string | null }> {
    const config = this.config(provider);
    if (input.link && !user) throw new UnauthorizedError();
    // The website checks its own states against a cookie; the app's come back through the system browser.
    const state = `${input.client}.${random()}`;
    const trip: RoundTrip = {
      provider,
      verifier: random(48),
      nonce: random(),
      client: input.client,
      secret: input.client === 'app' ? random() : null,
      next: input.next ?? '/',
      linkTo: input.link ? user!.id : null,
    };
    await this.redis.set(`auth:trip:${state}`, JSON.stringify(trip), 'EX', ROUND_TRIP_SECONDS);
    const url = new URL(config.authorizeUrl);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: this.redirectUri(provider),
      response_type: 'code',
      scope: config.scope,
      state,
      nonce: trip.nonce,
      code_challenge: createHash('sha256').update(trip.verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    return { url: url.toString(), state, secret: trip.secret };
  }

  async finish(provider: SignInProvider, input: FinishProviderInput, client: ClientMeta): Promise<ProviderResult> {
    const raw = await this.redis.getdel(`auth:trip:${input.state}`);
    const trip = raw ? (JSON.parse(raw) as RoundTrip) : null;
    if (!trip || trip.provider !== provider) throw new UnauthorizedError('انتهت مهلة الدخول، جرّب من جديد');
    const outcome = await this.resolve(trip, await this.exchange(trip, input.code));
    if (trip.client === 'web') return this.deliver(outcome, input.deviceName, client);
    const code = random();
    await this.redis.set(`auth:handoff:${code}`, JSON.stringify({ outcome, secret: trip.secret }), 'EX', HANDOFF_SECONDS);
    return { kind: 'handoff', code };
  }

  /** The app collects its result; another app that caught the link lacks the secret. */
  async handoff(input: HandoffInput, client: ClientMeta): Promise<ProviderResult> {
    const raw = await this.redis.getdel(`auth:handoff:${input.code}`);
    const waiting = raw ? (JSON.parse(raw) as { outcome: Outcome; secret: string }) : null;
    if (!waiting || waiting.secret !== input.secret) throw new UnauthorizedError('انتهت مهلة الدخول، جرّب من جديد');
    return this.deliver(waiting.outcome, 'mobile', client);
  }

  /** First sign-in through a provider that shares no phone number: the person types it once. */
  async complete(input: CompleteProviderInput, client: ClientMeta): Promise<AuthTokens> {
    await this.limiter.hit(`auth:register:ip:${client.ip}`, 60, 3600);
    const key = `auth:ticket:${input.ticket}`;
    const raw = await this.redis.get(key);
    if (!raw) throw new UnauthorizedError('انتهت مهلة الدخول، جرّب من جديد');
    const ticket = JSON.parse(raw) as Ticket;
    const label = SIGN_IN_PROVIDER_LABEL[ticket.provider];
    const user = await this.db.transaction(async (tx) => {
      const [row] = await tx.insert(users).values({ phone: input.phone, name: input.name ?? ticket.name }).onConflictDoNothing({ target: users.phone }).returning();
      if (!row) throw new ConflictError(`هذا الرقم له حساب. ادخل إليه بطريقتك المعتادة، ثم اربط ${label} من صفحة حسابك`, 'PHONE_TAKEN');
      await this.attach(tx, row.id, ticket);
      return row;
    });
    await this.redis.del(key);
    return this.tokens.issue(user, { deviceName: input.deviceName ?? client.userAgent ?? undefined, ip: client.ip });
  }

  async unlink(userId: string, provider: SignInProvider): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [u] = await tx.select({ verified: users.phoneVerifiedAt }).from(users).where(eq(users.id, userId)).for('update');
      const [password] = await tx.select({ id: userPasswords.userId }).from(userPasswords).where(eq(userPasswords.userId, userId));
      const linked = await tx.select({ provider: userIdentities.provider }).from(userIdentities).where(eq(userIdentities.userId, userId));
      if (!u || !linked.some((i) => i.provider === provider)) throw new NotFoundError('الحساب المربوط');
      if (!password && linked.length === 1) throw new ConflictError('ضع كلمة سر أولاً، حتى لا تفقد الوصول إلى حسابك', 'LAST_SIGN_IN');
      await tx.delete(userIdentities).where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, provider)));
    });
  }

  private async resolve(trip: RoundTrip, claims: IdClaims): Promise<Outcome> {
    const { provider, next } = trip;
    const identity: Ticket = { provider, subject: claims.sub, label: claims.email ?? (claims.preferred_username ? `@${claims.preferred_username}` : null) ?? claims.name ?? null, name: claims.name ?? null };
    const verified = claims.phone_number_verified ?? this.config(provider).verifiedPhones ?? false;
    const verifiedPhone = verified && claims.phone_number ? phoneSchema.safeParse(`+${claims.phone_number.replace(/\D/g, '')}`) : null;
    const phone = verifiedPhone?.success ? verifiedPhone.data : null;
    const [known] = await this.db
      .select({ userId: userIdentities.userId })
      .from(userIdentities)
      .innerJoin(users, eq(users.id, userIdentities.userId))
      .where(and(eq(userIdentities.provider, provider), eq(userIdentities.subject, claims.sub), isNull(users.deletedAt)));

    if (trip.linkTo) {
      const userId = trip.linkTo;
      if (known && known.userId !== userId) throw new ConflictError(`حساب ${SIGN_IN_PROVIDER_LABEL[provider]} هذا مربوط بحساب آخر في داري`, 'IDENTITY_TAKEN');
      await this.db.transaction(async (tx) => {
        await this.attach(tx, userId, identity);
        if (phone) await tx.update(users).set({ phoneVerifiedAt: sql`now()` }).where(and(eq(users.id, userId), eq(users.phone, phone), isNull(users.phoneVerifiedAt)));
      });
      return { kind: 'linked', provider, next };
    }
    if (known) return { kind: 'user', userId: known.userId, next };
    if (phone) {
      const user = await this.users.claimVerified(phone, claims.name);
      await this.attach(this.db, user.id, identity);
      return { kind: 'user', userId: user.id, next };
    }
    const ticket = random();
    await this.redis.set(`auth:ticket:${ticket}`, JSON.stringify(identity), 'EX', TICKET_SECONDS);
    return { kind: 'needs_phone', ticket, name: identity.name, provider, next };
  }

  private async deliver(outcome: Outcome, deviceName: string | undefined, client: ClientMeta): Promise<ProviderResult> {
    if (outcome.kind !== 'user') return outcome;
    const user = await this.users.findById(outcome.userId);
    return { kind: 'signed_in', tokens: await this.tokens.issue(user, { deviceName: deviceName ?? client.userAgent ?? undefined, ip: client.ip }), next: outcome.next };
  }

  private async attach(tx: DbExecutor, userId: string, t: Ticket): Promise<void> {
    await tx
      .insert(userIdentities)
      .values({ userId, provider: t.provider, subject: t.subject, label: t.label })
      .onConflictDoUpdate({ target: [userIdentities.userId, userIdentities.provider], set: { subject: t.subject, label: t.label } });
  }

  private async exchange(trip: RoundTrip, code: string): Promise<IdClaims> {
    const config = this.config(trip.provider);
    try {
      const res = await fetch(config.tokenUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
          authorization: `Basic ${Buffer.from(`${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`).toString('base64')}`,
        },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri(trip.provider), client_id: config.clientId, code_verifier: trip.verifier }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`token endpoint answered ${res.status}`);
      const { id_token: idToken } = (await res.json()) as { id_token?: string };
      const keys = await fetch(config.jwksUrl, { signal: AbortSignal.timeout(10_000) });
      if (!keys.ok || !idToken) throw new Error('no id token or keys');
      return verifyIdToken(idToken, ((await keys.json()) as { keys: [] }).keys, config, trip.nonce);
    } catch (err) {
      this.logger.warn(`${trip.provider}: ${err instanceof Error ? err.message : String(err)}`);
      throw new UnauthorizedError(`تعذّر الدخول عبر ${SIGN_IN_PROVIDER_LABEL[trip.provider]}، جرّب من جديد`);
    }
  }

  private config(provider: SignInProvider): ProviderConfig {
    const config = this.providers[provider];
    if (!config) throw new NotFoundError(`الدخول عبر ${SIGN_IN_PROVIDER_LABEL[provider]}`);
    return config;
  }

  private redirectUri(provider: SignInProvider): string {
    return `${(this.env.PUBLIC_WEB_URL ?? this.env.CORS_ORIGINS[0]!).replace(/\/+$/, '')}/auth/callback/${provider}`;
  }
}
