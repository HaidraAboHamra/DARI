import { isStaff, phoneSchema, PLATFORM_ROLE_LABEL } from '@dari/contracts';
import { eq } from 'drizzle-orm';
import Redis from 'ioredis';
import { loadEnv } from '../config/env';
import { createDatabase, createPool } from '../infrastructure/database/database.module';
import { users } from '../infrastructure/database/schema';
import { RECOVERY_MINUTES, RecoveryCodes } from '../modules/auth/recovery-codes';

/**
 * Server tool for the first admin (and for any owner locked out of staff): prints a one-time code
 * for «نسيت كلمة السر» in the login page. Usage: node dist/cli/recovery-code.js 09XXXXXXXX
 */
async function main(): Promise<void> {
  const phone = phoneSchema.parse(process.argv[2] ?? '');
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL, 1);
  const redis = new Redis(env.REDIS_URL);
  try {
    const [user] = await createDatabase(pool).select().from(users).where(eq(users.phone, phone));
    if (!user) throw new Error(`لا حساب بالرقم ${phone}`);
    const code = await new RecoveryCodes(redis, env).create(phone);
    console.log(`${phone} · ${PLATFORM_ROLE_LABEL[user.role]}${isStaff(user) ? '' : ' (ليس من الفريق)'}\nالرمز: ${code.slice(0, 4)}-${code.slice(4)}\nصالح ${RECOVERY_MINUTES} دقيقة ولمرة واحدة.`);
  } finally {
    await Promise.all([pool.end(), redis.quit()]);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
