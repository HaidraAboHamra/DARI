import { PARTNER_PERMISSIONS } from '@dari/contracts';
import { loadEnv } from '../config/env';
import { createDatabase, createPool } from '../infrastructure/database/database.module';
import { newInvite } from '../modules/auth/invites.service';

/**
 * Server tool for the first colleagues, before any admin has signed in: one single-use link for
 * each name, with a partner's rights (they see the figures and change nothing).
 * Usage: node dist/cli/invite.js "الاسم" ["اسم آخر" …]
 */
async function main(): Promise<void> {
  const names = process.argv.slice(2).map((n) => n.trim()).filter(Boolean);
  if (!names.length) throw new Error('اكتب اسماً واحداً على الأقل');
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL, 1);
  try {
    const db = createDatabase(pool);
    for (const name of names) {
      const { token } = await newInvite(db, { name, role: 'staff', permissions: [...PARTNER_PERMISSIONS] }, null);
      console.log(`${name}\t${env.PUBLIC_WEB_URL ?? ''}/join/${token}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
