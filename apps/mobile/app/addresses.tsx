import { draftOf, EMPTY_PLACE, hasText, MAX_SAVED_ADDRESSES, placeOf, type SavedAddress } from '@dari/contracts';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PlaceField } from '@/components/delivery/place-field';
import { Badge, Button, Card, Check, ErrorText, Input, Loading, Screen, styles, T } from '@/components/ui';
import { useRequireLogin } from '@/hooks/use-require-login';
import { type AddressInput, removeAddress, saveAddress, useAddresses } from '@/lib/addresses';
import { confirmAction } from '@/lib/confirm';
import { useAction } from '@/lib/use-action';
import { space } from '@/theme';

/** «البيت»، «العمل»…: kept once, chosen with one tap in every order. */
export default function Addresses() {
  const loggedIn = useRequireLogin();
  const { addresses, loading, refetch } = useAddresses();
  /** Which address the form is open on: one of the list, a new one, or none. */
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const { busy, error, run } = useAction();
  if (!loggedIn || loading) return <Loading />;
  const save = (id: string | null, input: AddressInput) =>
    void run(async () => {
      await saveAddress(id, input);
      setEditing(null);
    });
  const adding = editing === 'new' || (editing === null && addresses.length === 0);

  return (
    <Screen onRefresh={() => void refetch()}>
      <Stack.Screen options={{ title: 'عناويني' }} />
      {addresses.map((a) =>
        editing === a.id ? (
          <AddressForm key={a.id} address={a} busy={busy} error={error} onSave={(input) => save(a.id, input)} onClose={() => setEditing(null)} />
        ) : (
          <Card key={a.id} style={{ gap: space(3) }}>
            <View>
              <View style={styles.row}>
                <T variant="label">{a.label}</T>
                {a.isDefault && <Badge label="الأساسي" tone="gold" />}
              </View>
              <T variant="muted">{a.place.text}{a.place.location ? ' · محدّد على الخريطة' : ''}</T>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button small style={{ flex: 1 }} variant="secondary" title="تعديل" onPress={() => setEditing(a.id)} />
              <Button small style={{ flex: 1 }} variant="danger" title="حذف" disabled={busy} onPress={() => confirmAction(`حذف «${a.label}»؟`, a.place.text, 'حذف', () => void run(() => removeAddress(a.id)))} />
            </View>
          </Card>
        ),
      )}
      {adding ? (
        <AddressForm address={null} busy={busy} error={error} onSave={(input) => save(null, input)} onClose={addresses.length ? () => setEditing(null) : undefined} />
      ) : (
        addresses.length < MAX_SAVED_ADDRESSES && <Button variant="secondary" title="إضافة عنوان" onPress={() => setEditing('new')} />
      )}
      {editing === null && !adding && <ErrorText message={error} />}
    </Screen>
  );
}

function AddressForm({ address, busy, error, onSave, onClose }: { address: SavedAddress | null; busy: boolean; error: string | null; onSave(input: AddressInput): void; onClose?(): void }) {
  const [label, setLabel] = useState(address?.label ?? '');
  const [draft, setDraft] = useState(address ? draftOf(address.place) : EMPTY_PLACE);
  const [isDefault, setDefault] = useState(address?.isDefault ?? false);
  return (
    <Card style={{ gap: space(4) }}>
      <Input label="اسم العنوان" placeholder="البيت، العمل…" maxLength={40} value={label} onChangeText={setLabel} />
      <PlaceField label="العنوان" placeholder="الحي، الشارع، أقرب معلم" value={draft} onChange={setDraft} phoneLabel="هاتف هذا المكان (اختياري)" />
      {!address?.isDefault && <Check label="اجعله العنوان الأساسي" value={isDefault} onChange={setDefault} />}
      <ErrorText message={error} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} title="حفظ" loading={busy} disabled={!label.trim() || !hasText(draft)} onPress={() => onSave({ label: label.trim(), place: placeOf(draft), isDefault })} />
        {onClose && <Button style={{ flex: 1 }} variant="secondary" title="إلغاء" onPress={onClose} />}
      </View>
    </Card>
  );
}
