import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from '../infrastructure/redis/redis.module';
import { RateLimitedError } from './errors/app-error';

/** Fixed-window counters in Redis, shared by every API instance. */
@Injectable()
export class RateLimiter {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts one use; throws when there were already `max` within the window. */
  async hit(key: string, max: number, windowSeconds: number): Promise<void> {
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, windowSeconds);
    if (count > max) await this.refuse(key);
  }

  /** Throws when the window is used up, without counting this call (count failures with `hit`). */
  async check(key: string, max: number): Promise<void> {
    if (Number(await this.redis.get(key)) >= max) await this.refuse(key);
  }

  /** Gives one use back: what it was counted for did not happen. */
  async undo(key: string): Promise<void> {
    if (Number(await this.redis.get(key)) > 0) await this.redis.decr(key);
  }

  async clear(...keys: string[]): Promise<void> {
    await this.redis.del(...keys);
  }

  private async refuse(key: string): Promise<never> {
    throw new RateLimitedError(Math.max(await this.redis.ttl(key), 1));
  }
}
