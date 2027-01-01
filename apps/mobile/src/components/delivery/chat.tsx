import type { DeliveryMessage } from '@dari/contracts';
import { clock } from '@dari/contracts/i18n';
import { Image } from 'expo-image';
import { type ComponentRef, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { Button, Chip, ErrorText, IconButton, Input, T } from '@/components/ui';
import { api } from '@/lib/api';
import { takePhoto, uploadPhoto } from '@/lib/photo';
import { setApi, useApi } from '@/lib/query';
import { useAction } from '@/lib/use-action';
import { colors, space } from '@/theme';

const POLL_MS = 8_000;

/** The conversation between the customer and whoever carries the delivery. */
export function DeliveryChat({ taskId, quick }: { taskId: string; quick: readonly string[] }) {
  const path = `/deliveries/${taskId}/messages`;
  const messages = useApi<DeliveryMessage[]>(path, undefined, { refetchInterval: POLL_MS }).data ?? [];
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const say = async (body: string, photoUrl?: string) => setApi(path, await api.post<DeliveryMessage[]>(path, { body, photoUrl }));

  return (
    <View style={{ gap: space(3) }}>
      {messages.length > 0 && (
        <ScrollView ref={list} nestedScrollEnabled style={{ maxHeight: 280 }} contentContainerStyle={{ gap: space(2) }} onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
          {messages.map((m) => (
            <View key={m.id} style={{ alignSelf: m.mine ? 'flex-start' : 'flex-end', maxWidth: '85%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, gap: 4, backgroundColor: m.mine ? '#EBD59659' : colors.sand }}>
              {m.photoUrl && (
                <Pressable accessibilityRole="imagebutton" accessibilityLabel="صورة" onPress={() => void Linking.openURL(m.photoUrl!)}>
                  <Image source={{ uri: m.photoUrl }} style={{ width: 200, height: 150, borderRadius: 12 }} contentFit="cover" />
                </Pressable>
              )}
              {!!m.body && <T>{m.body}</T>}
              <T variant="small">{m.mine ? '' : `${m.sender} · `}{clock(m.createdAt)}</T>
            </View>
          ))}
        </ScrollView>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space(2) }}>
        {quick.map((q) => <Chip key={q} label={q} onPress={() => void run(() => say(q))} />)}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <View style={{ flex: 1 }}>
          <Input accessibilityLabel="رسالتك" placeholder="اكتب رسالتك" maxLength={500} value={text} onChangeText={setText} />
        </View>
        <IconButton
          icon="camera"
          label="أرسل صورة"
          onPress={() =>
            void run(async () => {
              const uri = await takePhoto('camera');
              if (uri) await say('', await uploadPhoto(uri));
            })
          }
        />
      </View>
      <Button
        small
        title="إرسال"
        loading={busy}
        disabled={!text.trim()}
        onPress={() =>
          void run(async () => {
            await say(text.trim());
            setText('');
          })
        }
      />
      <ErrorText message={error} />
    </View>
  );
}
