import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { platformSettings } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';
import { AuditService } from './audit.service';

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
    private readonly audit: AuditService,
  ) {}

  async get<T extends object>(key: string, defaults: T): Promise<T> {
    const stored = await this.cache.getOrSet(`settings:${key}`, TTL_SECONDS, async () => {
      const [row] = await this.db.select({ value: platformSettings.value }).from(platformSettings).where(eq(platformSettings.key, key));
      return (row?.value ?? null) as Partial<T> | null;
    });
    return { ...defaults, ...(stored ?? {}) };
  }

  /** Saves a setting and keeps the previous value in the audit log (the change history of prices and rules). */
  async set<T extends object>(key: string, value: T, actorId: string): Promise<T> {
    await this.db.transaction(async (tx) => {
      const [before] = await tx.select({ value: platformSettings.value }).from(platformSettings).where(eq(platformSettings.key, key)).for('update');
      await tx
        .insert(platformSettings)
        .values({ key, value, updatedById: actorId })
        .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedById: actorId, updatedAt: new Date() } });
      await this.audit.record(tx, { actorId, action: 'settings.changed', entityType: 'setting', entityId: actorId, changes: { key, before: before?.value ?? null, after: value } });
    });
    await this.cache.invalidate(`settings:${key}`);
    return value;
  }
}
