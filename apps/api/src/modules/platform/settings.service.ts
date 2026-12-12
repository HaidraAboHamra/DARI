import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { platformSettings } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';

const TTL_SECONDS = 60;

/**
 * Platform-wide settings by key (wallet channels, ride pricing, commission rates…).
 * Stored values are merged over the defaults, so a newly added field never reads as missing.
 */
@Injectable()
export class SettingsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly cache: CacheService,
  ) {}

  async get<T extends object>(key: string, defaults: T): Promise<T> {
    const stored = await this.cache.getOrSet(`settings:${key}`, TTL_SECONDS, async () => {
      const [row] = await this.db.select({ value: platformSettings.value }).from(platformSettings).where(eq(platformSettings.key, key));
      return (row?.value ?? null) as Partial<T> | null;
    });
    return { ...defaults, ...(stored ?? {}) };
  }

  async set<T extends object>(key: string, value: T, actorId: string): Promise<T> {
    await this.db
      .insert(platformSettings)
      .values({ key, value, updatedById: actorId })
      .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedById: actorId, updatedAt: new Date() } });
    await this.cache.invalidate(`settings:${key}`);
    return value;
  }
}
