import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

const base = { DATABASE_URL: 'postgres://u:p@db:5432/dari', REDIS_URL: 'redis://redis:6379', JWT_SECRET: 'x'.repeat(40) };

describe('loadEnv', () => {
  it('treats empty variables (docker compose `X=`) as unset', () => {
    const env = loadEnv({ ...base, SMS_HTTP_URL: '', OTP_DEV_CODE: '', S3_ENDPOINT: '' });
    expect(env.SMS_HTTP_URL).toBeUndefined();
    expect(env.OTP_DEV_CODE).toBeUndefined();
  });

  it('refuses a production boot with the demo code or without an SMS provider', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', SMS_PROVIDER: 'log' })).toThrow(/SMS_PROVIDER/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', SMS_PROVIDER: 'http', SMS_HTTP_URL: 'https://sms.example/send', OTP_DEV_CODE: '123456' })).toThrow(/OTP_DEV_CODE/);
    expect(loadEnv({ ...base, NODE_ENV: 'production', SMS_PROVIDER: 'http', SMS_HTTP_URL: 'https://sms.example/send' }).NODE_ENV).toBe('production');
  });
});
