import { type LoginMethods, PASSWORD_MIN, SIGN_IN_PROVIDER_LABEL } from '@dari/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, View } from 'react-native';
import { CodeInput, PasswordInput, PhoneInput } from '@/components/auth-fields';
import { LogoMark } from '@/components/brand';
import { Button, Chip, ErrorText, Input, Screen, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { config } from '@/lib/config';
import { queryClient, useApi } from '@/lib/query';
import { switchServer } from '@/lib/server';
import { colors } from '@/theme';

type Mode = 'login' | 'register' | 'code' | 'recover';
const TITLE: Record<Mode, string> = { login: 'أهلاً بك في داري', register: 'حساب جديد', code: 'الدخول برمز', recover: 'نسيت كلمة السر؟' };

/** Every way in that works right now, in one screen. */
export default function Login() {
  const auth = useAuth();
  const methods = useApi<LoginMethods>('/auth/methods').data;
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = (next: Mode) => {
    setMode(next);
    setError(null);
    setPassword('');
    setCode('');
    setSent(false);
  };
  const run = async (action: () => Promise<void>, thenLeave = true) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      if (thenLeave) router.back();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const hasPhone = phone.trim().length >= 9;
  const newPassword = password.length >= PASSWORD_MIN;
  const providers = (['telegram', 'google'] as const).filter((p) => methods?.[p]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Screen>
        <View style={[styles.night, { alignItems: 'center', gap: 6 }]}>
          <LogoMark size={60} />
          <T variant="display" style={{ color: colors.ivory }}>{TITLE[mode]}</T>
        </View>

        {(mode === 'login' || mode === 'register') && (
          <View style={[styles.row, { justifyContent: 'center' }]}>
            <Chip label="دخول" active={mode === 'login'} onPress={() => go('login')} />
            <Chip label="حساب جديد" active={mode === 'register'} onPress={() => go('register')} />
          </View>
        )}

        {mode === 'register' && <Input label="الاسم" value={name} onChangeText={setName} textContentType="name" autoComplete="name" maxLength={80} />}
        {!(mode === 'code' && sent) && <PhoneInput value={phone} onChangeText={setPhone} />}
        {mode === 'recover' && (
          <>
            <T variant="muted">
              اتصل بدعم داري{methods?.supportPhone ? ` ${methods.supportPhone}` : ''} من رقمك نفسه. يتأكّدون أنك صاحب الحساب ويعطونك رمزاً من 8 أحرف، صالحاً نصف ساعة.
            </T>
            {methods?.supportPhone && <Button small variant="secondary" title="اتصل بالدعم" onPress={() => void Linking.openURL(`tel:${methods.supportPhone}`)} />}
            <Input label="الرمز من الدعم" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={12} placeholder="ABCD-2345" style={{ textAlign: 'center', letterSpacing: 4 }} />
          </>
        )}
        {mode !== 'code' && (
          <PasswordInput
            label={mode === 'recover' ? 'كلمة السر الجديدة' : 'كلمة السر'}
            value={password}
            onChangeText={setPassword}
            fresh={mode !== 'login'}
          />
        )}
        {mode === 'code' && sent && (
          <>
            <T variant="muted">أرسلنا رمزاً إلى {phone}</T>
            <CodeInput value={code} onChangeText={setCode} />
          </>
        )}
        <ErrorText message={error} />

        {mode === 'login' && (
          <>
            <Button title="دخول" loading={busy} disabled={!hasPhone || !password} onPress={() => void run(() => auth.login(phone, password))} />
            <Button small variant="ghost" title="نسيت كلمة السر؟" onPress={() => go('recover')} />
          </>
        )}
        {mode === 'register' && <Button title="افتح حسابي" loading={busy} disabled={!hasPhone || !newPassword || name.trim().length < 2} onPress={() => void run(() => auth.register({ phone, password, name: name.trim() }))} />}
        {mode === 'recover' && <Button title="احفظ وادخل" loading={busy} disabled={!hasPhone || !newPassword || code.length < 8} onPress={() => void run(() => auth.recover({ phone, password, code }))} />}
        {mode === 'code' &&
          (sent ? (
            <Button title="دخول" loading={busy} disabled={code.length !== 6} onPress={() => void run(() => auth.verifyCode(phone, code))} />
          ) : (
            <Button title="أرسل الرمز" loading={busy} disabled={!hasPhone} onPress={() => void run(async () => { await auth.requestCode(phone); setSent(true); }, false)} />
          ))}
        {(mode === 'recover' || mode === 'code') && <Button small variant="ghost" title="ادخل بكلمة السر" onPress={() => go('login')} />}

        {(mode === 'login' || mode === 'register') && (providers.length > 0 || !!methods?.code) && (
          <View style={{ gap: 10 }}>
            <T variant="muted" style={{ textAlign: 'center' }}>أو</T>
            {providers.map((p) => (
              <Button key={p} variant="secondary" title={`الدخول عبر ${SIGN_IN_PROVIDER_LABEL[p]}`} onPress={() => void run(() => auth.startProvider(p), false)} />
            ))}
            {methods?.code && <Button variant="secondary" title={methods.code === 'sms' ? 'ادخل برمز برسالة قصيرة' : methods.code === 'whatsapp' ? 'ادخل برمز على واتساب' : 'ادخل برمز (نسخة تجريبية)'} onPress={() => go('code')} />}
          </View>
        )}

        <T variant="small" style={{ textAlign: 'center', color: colors.muted }}>
          بالدخول أنت توافق على{' '}
          <T variant="small" style={{ color: colors.navy, textDecorationLine: 'underline' }} onPress={() => router.push('/legal/terms')}>شروط الاستخدام</T> و
          <T variant="small" style={{ color: colors.navy, textDecorationLine: 'underline' }} onPress={() => router.push('/legal/privacy')}>سياسة الخصوصية</T>
        </T>
        {config.serverSwitch && <ServerSwitch />}
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** Test builds only: point the app at the server under test. */
function ServerSwitch() {
  const [value, setValue] = useState(api.serverUrl);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      setStatus({ ok: true, text: `متصل بـ ${await switchServer(value)}` });
      void queryClient.invalidateQueries();
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'تعذر الاتصال' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 8, marginTop: 24, padding: 12, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.sand }}>
      <T variant="small">نسخة اختبار — عنوان الخادم</T>
      <Input value={value} onChangeText={setValue} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.1.20:4000" style={{ textAlign: 'left' }} />
      <Button small variant="secondary" title="حفظ واختبار الاتصال" loading={busy} onPress={() => void save()} />
      {status && <T variant="small" style={{ color: status.ok ? colors.success : colors.danger }}>{status.text}</T>}
    </View>
  );
}
