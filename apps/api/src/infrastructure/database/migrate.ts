import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadEnv } from '../../config/env';
import { createObjectStorage } from '../storage/create-storage';
import { followAddress } from '../storage/follow-address';
import { createDatabase, createPool } from './database.module';

export async function runMigrations(databaseUrl: string): Promise<void> {
  const pool = createPool(databaseUrl, 1);
  try {
    await migrate(createDatabase(pool), { migrationsFolder: path.resolve(__dirname, '../../../drizzle') });
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const env = loadEnv();
  await runMigrations(env.DATABASE_URL);
  console.log('✓ migrations applied');
  const pool = createPool(env.DATABASE_URL, 1);
  try {
    const moved = await followAddress(createDatabase(pool), createObjectStorage(env));
    if (moved) console.log(`✓ pictures now at this address: ${moved}`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main()
    .catch((err: unknown) => {
      console.error(err);
      process.exit(1);
    });
}
