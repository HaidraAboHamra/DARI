import { Logger } from '@nestjs/common';
import Redis, { type RedisOptions } from 'ioredis';

const logger = new Logger('Redis');

/** One connection of this process. Redis going away is said once, and its return once; ioredis keeps trying by itself. */
export function connectRedis(url: string, options: RedisOptions): Redis {
  const redis = new Redis(url, options);
  let lost = false;
  redis.on('error', (err: Error) => {
    if (!lost) logger.warn({ err }, 'redis connection lost');
    lost = true;
  });
  redis.on('ready', () => {
    if (lost) logger.log('redis connection is back');
    lost = false;
  });
  return redis;
}
