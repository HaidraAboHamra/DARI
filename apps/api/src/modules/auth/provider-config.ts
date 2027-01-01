import { createPublicKey, type JsonWebKey, verify } from 'node:crypto';
import type { SignInProvider } from '@dari/contracts';
import type { Env } from '../../config/env';

/** One OpenID Connect provider: everything the code flow needs. */
export interface ProviderConfig {
  clientId: string;
  clientSecret: string;
  scope: string;
  authorizeUrl: string;
  tokenUrl: string;
  jwksUrl: string;
  issuers: readonly string[];
  /** It shares only numbers it verified itself, even when the token does not say so. */
  verifiedPhones?: boolean;
}

/** Only the providers whose id and secret are on the server exist at all. */
export function providersFrom(env: Env): Partial<Record<SignInProvider, ProviderConfig>> {
  return {
    ...(env.TELEGRAM_LOGIN_CLIENT_ID &&
      env.TELEGRAM_LOGIN_CLIENT_SECRET && {
        // https://core.telegram.org/bots/telegram-login («phone»: the user's verified phone number)
        telegram: {
          verifiedPhones: true,
          clientId: env.TELEGRAM_LOGIN_CLIENT_ID,
          clientSecret: env.TELEGRAM_LOGIN_CLIENT_SECRET,
          scope: 'openid phone profile',
          authorizeUrl: 'https://oauth.telegram.org/auth',
          tokenUrl: 'https://oauth.telegram.org/token',
          jwksUrl: 'https://oauth.telegram.org/.well-known/jwks.json',
          issuers: ['https://oauth.telegram.org'],
        },
      }),
    ...(env.GOOGLE_CLIENT_ID &&
      env.GOOGLE_CLIENT_SECRET && {
        // https://accounts.google.com/.well-known/openid-configuration
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          scope: 'openid email profile',
          authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
          tokenUrl: 'https://oauth2.googleapis.com/token',
          jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
          issuers: ['https://accounts.google.com', 'accounts.google.com'],
        },
      }),
  };
}

export interface IdClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  nonce?: string;
  name?: string;
  email?: string;
  preferred_username?: string;
  phone_number?: string;
  phone_number_verified?: boolean;
}

const LEEWAY_SECONDS = 60;
const json = <T>(part: string): T => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T;

/** Checks an RS256 id token against the provider's published keys; throws on anything off. */
export function verifyIdToken(token: string, keys: readonly (JsonWebKey & { kid?: string })[], config: ProviderConfig, nonce: string, now = Date.now()): IdClaims {
  const [header, payload, signature] = token.split('.');
  if (!header || !payload || !signature) throw new Error('malformed id token');
  const { alg, kid } = json<{ alg: string; kid?: string }>(header);
  if (alg !== 'RS256') throw new Error(`unexpected algorithm ${alg}`);
  const key = keys.find((k) => k.kid === kid) ?? (keys.length === 1 && !kid ? keys[0] : undefined);
  if (!key) throw new Error('unknown signing key');
  if (!verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), createPublicKey({ key, format: 'jwk' }), Buffer.from(signature, 'base64url'))) throw new Error('bad signature');
  const claims = json<IdClaims>(payload);
  if (!config.issuers.includes(claims.iss)) throw new Error('wrong issuer');
  if (![claims.aud].flat().map(String).includes(config.clientId)) throw new Error('wrong audience');
  if (!(claims.exp > now / 1000 - LEEWAY_SECONDS)) throw new Error('expired id token');
  if (claims.nonce !== undefined && claims.nonce !== nonce) throw new Error('wrong nonce');
  if (!claims.sub) throw new Error('no subject');
  return { ...claims, sub: String(claims.sub) };
}
