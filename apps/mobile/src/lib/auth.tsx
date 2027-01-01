import type { AuthTokens, ProviderResult, SignInProvider, UserProfile } from '@dari/contracts';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Linking } from 'react-native';
import { api } from './api';
import { registerForPush, unregisterPush } from './push';
import { secureStorage } from './secure-storage';
import { loadServerOverride } from './server';

const TRIP_KEY = 'dari.signin.secret';

/** A provider shared no phone number: the person types it once. */
export interface PendingSignIn {
  ticket: string;
  name: string | null;
  provider: SignInProvider;
}

interface AuthApi {
  user: UserProfile | null;
  ready: boolean;
  login(phone: string, password: string): Promise<void>;
  register(input: { phone: string; password: string; name: string }): Promise<void>;
  /** «نسيت كلمة السر» with a code from Dari support. */
  recover(input: { phone: string; code: string; password: string }): Promise<void>;
  /** Opens Telegram / Google in the system browser; the answer comes back to `/auth`. */
  startProvider(provider: SignInProvider, link?: boolean): Promise<void>;
  /** Collects that answer. Resolves to the pending sign-in when a phone number is still needed. */
  finishProvider(code: string): Promise<PendingSignIn | 'linked' | 'signed_in'>;
  completeProvider(input: { ticket: string; phone: string; name: string }): Promise<void>;
  requestCode(phone: string): Promise<void>;
  verifyCode(phone: string, code: string): Promise<void>;
  logout(): Promise<void>;
  /** Erases the account on the server (irreversible), then signs out locally. */
  deleteAccount(confirm: string): Promise<void>;
  refreshProfile(): Promise<void>;
}

const AuthContext = createContext<AuthApi | null>(null);

/** Session state for the whole app. Tokens never leave the API client + keychain. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api.listen((tokens: AuthTokens | null) => setUser(tokens?.user ?? null));
    void loadServerOverride()
      .then(() => api.restore())
      .finally(() => setReady(true));
  }, []);

  const open = useCallback(async (tokens: AuthTokens) => {
    await api.startSession(tokens);
    void registerForPush().catch(() => undefined);
  }, []);

  const login = useCallback(async (phone: string, password: string) => open(await api.post<AuthTokens>('/auth/password/login', { phone, password, deviceName: 'mobile' })), [open]);
  const register = useCallback(
    async (input: { phone: string; password: string; name: string }) => open(await api.post<AuthTokens>('/auth/password/register', { ...input, deviceName: 'mobile' })),
    [open],
  );
  const recover = useCallback(
    async (input: { phone: string; code: string; password: string }) => open(await api.post<AuthTokens>('/auth/password/recover', { ...input, deviceName: 'mobile' })),
    [open],
  );

  const startProvider = useCallback(async (provider: SignInProvider, link = false) => {
    const { url, secret } = await api.post<{ url: string; secret: string }>(`/auth/provider/${provider}/start`, { client: 'app', link });
    await secureStorage.set(TRIP_KEY, secret);
    await Linking.openURL(url);
  }, []);
  const finishProvider = useCallback(
    async (code: string) => {
      const secret = (await secureStorage.get(TRIP_KEY)) ?? '';
      await secureStorage.remove(TRIP_KEY);
      const result = await api.post<ProviderResult>('/auth/provider/handoff', { code, secret });
      if (result.kind === 'signed_in') await open(result.tokens);
      return result.kind === 'needs_phone' ? { ticket: result.ticket, name: result.name, provider: result.provider } : result.kind === 'linked' ? 'linked' : 'signed_in';
    },
    [open],
  );
  const completeProvider = useCallback(
    async (input: { ticket: string; phone: string; name: string }) => open(await api.post<AuthTokens>('/auth/provider/complete', { ...input, deviceName: 'mobile' })),
    [open],
  );

  const requestCode = useCallback(async (phone: string) => {
    await api.post('/auth/otp/request', { phone });
  }, []);

  const verifyCode = useCallback(async (phone: string, code: string) => {
    await open(await api.post<AuthTokens>('/auth/otp/verify', { phone, code, deviceName: 'mobile' }));
  }, [open]);

  const logout = useCallback(async () => {
    await unregisterPush();
    await api.post('/auth/logout').catch(() => undefined);
    await api.endSession();
  }, []);

  const deleteAccount = useCallback(async (confirm: string) => {
    await api.request('/me', { method: 'DELETE', body: { confirm } });
    await unregisterPush().catch(() => undefined);
    await api.endSession();
  }, []);

  const refreshProfile = useCallback(async () => {
    setUser(await api.get<UserProfile>('/me'));
  }, []);

  const value = useMemo(
    () => ({ user, ready, login, register, recover, startProvider, finishProvider, completeProvider, requestCode, verifyCode, logout, deleteAccount, refreshProfile }),
    [user, ready, login, register, recover, startProvider, finishProvider, completeProvider, requestCode, verifyCode, logout, deleteAccount, refreshProfile],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
