import { SIGN_IN_PROVIDER_LABEL } from '@dari/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { PhoneInput } from '@/components/auth-fields';
import { Button, Card, Empty, ErrorText, Input, Loading, Screen, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { type PendingSignIn, useAuth } from '@/lib/auth';

/** `dari://auth?code=…`: back from Telegram or Google in the system browser. */
export default function ProviderReturn() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { finishProvider, completeProvider } = useAuth();
  const [pending, setPending] = useState<PendingSignIn | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    finishProvider(code ?? '')
      .then((result) => {
        if (result === 'linked') router.replace('/security');
        else if (result === 'signed_in') router.replace('/(tabs)/account');
        else {
          setPending(result);
          setName(result.name ?? '');
        }
      })
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [code, finishProvider]);

  const complete = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      await completeProvider({ ticket: pending.ticket, phone, name: name.trim() });
      router.replace('/(tabs)/account');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!pending) {
    return (
      <Screen>
        {error ? (
          <Empty title="لم يكتمل الدخول" hint={error}>
            <Button title="عودة إلى الدخول" onPress={() => router.replace('/login')} />
          </Empty>
        ) : (
          <Loading />
        )}
      </Screen>
    );
  }
  return (
    <Screen>
      <Card style={{ gap: 14 }}>
        <T variant="title">خطوة أخيرة</T>
        <T variant="muted">دخلت عبر {SIGN_IN_PROVIDER_LABEL[pending.provider]}. نحتاج رقمك مرة واحدة فقط، ليتصل بك المندوب.</T>
        <Input label="الاسم" value={name} onChangeText={setName} maxLength={80} />
        <PhoneInput value={phone} onChangeText={setPhone} />
        <ErrorText message={error} />
        <Button title="ادخل إلى داري" loading={busy} disabled={phone.trim().length < 9 || name.trim().length < 2} onPress={() => void complete()} />
      </Card>
    </Screen>
  );
}
