import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { UnauthorizedError } from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { REDIS } from '../../infrastructure/redis/redis.module';

/** No 0/O or 1/I: the code is read out over the phone. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECOVERY_MINUTES = 30;
const MAX_ATTEMPTS = 5;

/**
 * One-time codes that set a new password. Staff give one to a person they spoke to, and the
 * server's own tool (`cli/recovery-code`) gives the very first admin theirs. Stored hashed.
 */
@Injectable()
export class RecoveryCodes {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async create(phone: string): Promise<string> {
    const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    await this.redis.multi().set(this.key(phone), this.hash(phone, code), 'EX', RECOVERY_MINUTES * 60).del(this.attempts(phone)).exec();
    return code;
  }

  /** Burns the code, right or after too many wrong tries. */
  async consume(phone: string, code: string): Promise<void> {
    const stored = await this.redis.get(this.key(phone));
    const wrong = new UnauthorizedError('الرمز غير صحيح أو انتهت مدته. اطلب رمزاً جديداً من دعم داري');
    if (!stored) throw wrong;
    const tries = await this.redis.incr(this.attempts(phone));
    if (tries === 1) await this.redis.expire(this.attempts(phone), RECOVERY_MINUTES * 60);
    const match = timingSafeEqual(Buffer.from(stored, 'hex'), Buffer.from(this.hash(phone, code), 'hex'));
    if (match || tries >= MAX_ATTEMPTS) await this.redis.del(this.key(phone), this.attempts(phone));
    if (!match) throw wrong;
  }

  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.env.JWT_SECRET).update(`recover:${phone}:${code}`).digest('hex');
  }
  private key(phone: string): string {
    return `auth:recover:${phone}`;
  }
  private attempts(phone: string): string {
    return `auth:recover:tries:${phone}`;
  }
}
