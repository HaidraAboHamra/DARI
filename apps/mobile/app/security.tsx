import { type AccountSecurity, type LoginMethods, PASSWORD_MIN, SIGN_IN_PROVIDER_LABEL, SIGN_IN_PROVIDERS } from '@dari/contracts';
import { localPhone } from '@dari/contracts/i18n';
import { useState } from 'react';
import { View } from 'react-native';
import { CodeInput, PasswordInput } from '@/components/auth-fields';
import { Badge, Button, Card, Empty, ErrorText, Loading, Screen, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { useApi } from '@/lib/query';
import { colors } from '@/theme';

/** How the person signs in: number, password, and linked accounts. */
export default function Security() {
  const { user, requestCode, verifyCode, startProvider } = useAuth();
  const security = useApi<AccountSecurity>(user ? '/auth/security' : null);
  const methods = useApi<LoginMethods>('/auth/methods').data;
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, message?: string) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await action();
      await security.refetch();
      setDone(message ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!user) return <Screen><Empty title="سجّل الدخول أولاً" /></Screen>;
  const s = security.data;
  if (!s) return <Screen><Loading /></Screen>;
  const providers = SIGN_IN_PROVIDERS.filter((p) => methods?.[p] || s.identities.some((i) => i.provider === p));

  return (
    <Screen refreshing={security.isRefetching} onRefresh={() => void security.refetch()}>
      <ErrorText message={error} />
      {done && <T style={{ color: colors.success }}>{done}</T>}

      <Card style={{ gap: 12 }}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <T variant="label">رقم الموبايل</T>
            <T variant="muted">{localPhone(user.phone)}</T>
          </View>
          <Badge label={s.phoneVerified ? 'مؤكّد' : 'غير مؤكّد'} tone={s.phoneVerified ? 'success' : 'gold'} />
        </View>
        {!s.phoneVerified &&
          (!methods?.code ? (
            <T variant="muted">يتأكّد رقمك عندما تربط حساب تلغرام على الرقم نفسه، أو عندما تتصل بدعم داري. لا يمنعك هذا من الطلب.</T>
          ) : sent ? (
            <>
              <CodeInput value={code} onChangeText={setCode} />
              <Button small title="تأكيد" loading={busy} disabled={code.length !== 6} onPress={() => void run(() => verifyCode(user.phone, code), 'تأكّد رقمك')} />
            </>
          ) : (
            <Button small variant="secondary" title="أكّد رقمي برمز" loading={busy} onPress={() => void run(async () => { await requestCode(user.phone); setSent(true); })} />
          ))}
      </Card>

      <Card style={{ gap: 12 }}>
        <View style={styles.row}>
          <T variant="label" style={{ flex: 1 }}>كلمة السر</T>
          <Badge label={s.hasPassword ? 'موجودة' : 'غير موجودة'} tone={s.hasPassword ? 'success' : 'neutral'} />
        </View>
        {s.hasPassword && <PasswordInput label="كلمة السر الحالية" value={current} onChangeText={setCurrent} />}
        <PasswordInput label={s.hasPassword ? 'الجديدة' : 'اختر كلمة سر'} value={password} onChangeText={setPassword} fresh />
        <Button
          small
          title={s.hasPassword ? 'غيّر كلمة السر' : 'احفظ كلمة السر'}
          loading={busy}
          disabled={password.length < PASSWORD_MIN || (s.hasPassword && !current)}
          onPress={() =>
            void run(async () => {
              await api.request('/auth/password', { method: 'PUT', body: { password, ...(s.hasPassword && { current }) } });
              setCurrent('');
              setPassword('');
            }, 'حُفظت كلمة السر، وخرج حسابك من الأجهزة الأخرى')
          }
        />
      </Card>

      {providers.map((p) => {
        const linked = s.identities.find((i) => i.provider === p);
        return (
          <Card key={p} style={[styles.row, { gap: 12 }] as never}>
            <View style={{ flex: 1 }}>
              <T variant="label">{SIGN_IN_PROVIDER_LABEL[p]}</T>
              <T variant="muted" numberOfLines={1}>{linked ? (linked.label ?? 'مربوط') : 'غير مربوط'}</T>
            </View>
            {linked ? (
              <Button small variant="ghost" title="فصل" onPress={() => confirmAction(`فصل ${SIGN_IN_PROVIDER_LABEL[p]}`, 'لن تستطيع الدخول به بعد ذلك.', 'فصل', () => void run(() => api.request(`/auth/provider/${p}`, { method: 'DELETE' })))} />
            ) : (
              <Button small variant="secondary" title="ربط" onPress={() => void run(() => startProvider(p, true))} />
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
