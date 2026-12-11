import { ACCOUNT_DELETE_PHRASE } from '@dari/contracts';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { Button, Card, ErrorText, Input, Screen, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/theme';

/** Data rights in the app: a copy of my data, the policies, and in-app account deletion. */
export default function PrivacyCenter() {
  const { user, ready, deleteAccount } = useAuth();
  const leaving = useRef(false);
  useEffect(() => {
    if (ready && !user && !leaving.current) router.push('/login');
  }, [ready, user]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const [open, setOpen] = useState(false);

  const shareMyData = async () => {
    setExporting(true);
    setExportError(undefined);
    try {
      const data = await api.get<unknown>('/me/export');
      await Share.share({ title: 'بياناتي في داري', message: JSON.stringify(data, null, 2) });
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    setDeleteError(undefined);
    leaving.current = true;
    try {
      await deleteAccount(confirm.trim());
      router.replace('/');
    } catch (err) {
      leaving.current = false;
      setDeleteError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  if (!user) return null;
  return (
    <Screen>
      <Stack.Screen options={{ title: 'بياناتي وخصوصيتي' }} />
      <Card style={{ gap: 10 }}>
        <T variant="title">نسخة من بياناتي</T>
        <T variant="muted">كل ما تحفظه داري عنك: الملف الشخصي، الطلبات، الحجوزات، التذاكر، المفضلة، الموافقات والأجهزة.</T>
        <Button title="صدّر بياناتي" variant="secondary" loading={exporting} onPress={() => void shareMyData()} />
        <ErrorText message={exportError} />
      </Card>

      <Card style={{ padding: 0 }}>
        {([['privacy', 'سياسة الخصوصية'], ['terms', 'شروط الاستخدام']] as const).map(([doc, label], i) => (
          <Pressable key={doc} onPress={() => router.push(`/legal/${doc}`)} style={{ padding: 16, borderTopWidth: i ? 1 : 0, borderTopColor: colors.sand }}>
            <T variant="label">{label}</T>
          </Pressable>
        ))}
      </Card>

      <Card style={{ gap: 10, borderWidth: 1, borderColor: '#C4553D40' }}>
        <T variant="title" style={{ color: colors.danger }}>حذف الحساب</T>
        <T variant="muted">
          نمحو رقمك واسمك وأجهزتك ومفضلتك وإشعاراتك وتقييماتك فوراً، ولا يمكن التراجع. تبقى طلباتك السابقة في سجلات التجار دون ما يعرّف بك.
        </T>
        {!open ? (
          <Button title="أريد حذف حسابي" variant="danger" onPress={() => setOpen(true)} />
        ) : (
          <View style={{ gap: 10 }}>
            <Input label={`اكتب «${ACCOUNT_DELETE_PHRASE}» للتأكيد`} value={confirm} onChangeText={setConfirm} autoCorrect={false} />
            <Button title="احذف حسابي نهائياً" variant="danger" loading={deleting} disabled={confirm.trim() !== ACCOUNT_DELETE_PHRASE} onPress={() => void remove()} />
            <Button title="تراجع" variant="ghost" onPress={() => { setOpen(false); setConfirm(''); }} />
            <ErrorText message={deleteError} />
          </View>
        )}
      </Card>
    </Screen>
  );
}
