import { type CityPlace, createSuggestionSchema, type GeoPoint } from '@dari/contracts';
import * as Location from 'expo-location';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { CityMapView } from '@/components/city-map-view';
import { Button, Card, Chip, Empty, ErrorText, Input, Loading, Screen, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { config } from '@/lib/config';
import { haptic } from '@/lib/haptics';
import { suggest, useOutbox } from '@/lib/places/use-outbox';
import { usePlaces } from '@/lib/places/use-places';
import { newId } from '@/lib/pos/ids';
import { colors, space } from '@/theme';

/** «أضف مكاناً», or «صحّح معلومة» with `?place=<id>`. Works without internet: it is sent later. */
export default function SuggestScreen() {
  const { place: id } = useLocalSearchParams<{ place?: string }>();
  const { copy } = usePlaces();
  const [round, setRound] = useState(0);
  if (!copy) return <Loading />;
  const place = id ? copy.places.find((p) => p.id === id) : undefined;
  return (
    <>
      <Stack.Screen options={{ title: id ? 'صحّح معلومة' : 'أضف مكاناً' }} />
      {id && !place ? (
        <Empty title="هذا المكان لم يعد على الخريطة" />
      ) : (
        <SuggestForm key={round} place={place} layers={copy.layers} onAgain={() => setRound(round + 1)} />
      )}
    </>
  );
}

const DONE = {
  sent: { title: 'وصلنا اقتراحك، شكراً لك', hint: 'يراجعه مدير الخريطة قبل أن يظهر للناس، ويصلك إشعار بالنتيجة.' },
  waiting: { title: 'حُفظ على هاتفك', hint: 'تعذّر إرساله الآن. نرسله وحدنا عند عودة الاتصال وفتح التطبيق.' },
  login: { title: 'حُفظ على هاتفك', hint: 'سجّل الدخول ليُرسل إلى مدير الخريطة.' },
} as const;

function SuggestForm({ place, layers, onAgain }: { place?: CityPlace; layers: { slug: string; nameAr: string }[]; onAgain: () => void }) {
  const { user } = useAuth();
  const [clientKey] = useState(newId);
  const [f, setF] = useState({ name: place?.name ?? '', layer: place?.layer ?? '', addressHint: place?.addressHint ?? '', phone: place?.phone ?? '', whatsapp: place?.whatsapp ?? '', note: '' });
  const [point, setPoint] = useState<GeoPoint | null>(null);
  const [gone, setGone] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<keyof typeof DONE | null>(null);
  const set = (key: keyof typeof f) => (value: string) => setF((old) => ({ ...old, [key]: value }));

  if (done)
    return (
      <Screen>
        <Empty title={DONE[done].title} hint={DONE[done].hint}>
          <View style={{ gap: space(2) }}>
            {done === 'login' && !user && <Button title="تسجيل الدخول" onPress={() => router.replace('/login')} />}
            <Button title="اقتراح آخر" variant="secondary" onPress={() => (place ? router.replace('/suggest') : onAgain())} />
          </View>
        </Empty>
        <Waiting />
      </Screen>
    );

  const submit = async () => {
    setErrors({});
    setError(null);
    const parsed = createSuggestionSchema.safeParse(toBody(clientKey, place, f, point, gone));
    if (!parsed.success) {
      const found = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path.at(-1)), i.message]).reverse());
      setErrors(found);
      setError(found.lat || found.lng ? (point ? 'الموقع خارج خريطة سلمية' : 'حدّد موقع المكان') : found.layer ? 'اختر نوع المكان' : 'راجع الحقول المكتوب تحتها خطأ');
      return;
    }
    setBusy(true);
    try {
      const result = await suggest(parsed.data, place?.name ?? f.name.trim());
      if (typeof result === 'object') return setError(result.refused);
      haptic.success();
      setDone(result);
    } catch {
      setError('تعذّر حفظ الاقتراح على الهاتف. حاول مرة ثانية.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Screen>
        <T style={{ color: colors.muted }}>{place ? `غيّر الخطأ فقط في «${place.name}» واترك الباقي.` : 'اكتب ما تعرفه واترك الباقي فارغاً.'}</T>
        {place && <Chip label="هذا المكان لم يعد موجوداً" active={gone} onPress={() => setGone(!gone)} />}
        {!gone && (
          <>
            <Input label="اسم المكان" value={f.name} onChangeText={set('name')} maxLength={120} error={errors.name} />
            <View style={{ gap: space(2) }}>
              <T variant="label" style={{ fontSize: 14 }}>النوع</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                {layers.map((l) => (
                  <Chip key={l.slug} label={l.nameAr} active={f.layer === l.slug} onPress={() => set('layer')(l.slug)} />
                ))}
              </View>
              {!layers.length && <T variant="small" style={{ color: colors.danger }}>افتح التطبيق مرة مع إنترنت لتظهر الأنواع.</T>}
            </View>
            <PointPicker point={point} start={place ?? null} onPoint={setPoint} />
            <Input label="كيف نصل إليه؟" placeholder="مثال: جنب البلدية" value={f.addressHint} onChangeText={set('addressHint')} maxLength={200} error={errors.addressHint} />
            <Input label="الهاتف" keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} error={errors.phone} />
            <Input label="واتساب" keyboardType="phone-pad" value={f.whatsapp} onChangeText={set('whatsapp')} error={errors.whatsapp} />
          </>
        )}
        <Input label={place ? 'ما الخطأ؟' : 'أوقات الدوام أو ملاحظة'} multiline value={f.note} onChangeText={set('note')} maxLength={400} error={errors.note} />
        <ErrorText message={error} />
        <Button title="أرسل للمراجعة" loading={busy} onPress={() => void submit()} />
        <Waiting />
      </Screen>
    </KeyboardAvoidingView>
  );
}

type Fields = Record<'name' | 'layer' | 'addressHint' | 'phone' | 'whatsapp' | 'note', string>;
const LABEL = { name: 'الاسم', layer: 'النوع', addressHint: 'العنوان', phone: 'الهاتف', whatsapp: 'واتساب' } as const;

/** What the form says, before the shared rules check it. A correction carries only what changed. */
function toBody(clientKey: string, place: CityPlace | undefined, f: Fields, point: GeoPoint | null, gone: boolean): unknown {
  const keys = Object.keys(LABEL) as (keyof typeof LABEL)[];
  const typed = keys.filter((k) => f[k].trim() && (!place || f[k].trim() !== (place[k] ?? '')));
  const cleared = place && !gone ? keys.filter((k) => place[k] && !f[k].trim()).map((k) => LABEL[k]) : [];
  const proposal = gone ? {} : { ...Object.fromEntries(typed.map((k) => [k, f[k].trim()])), ...point };
  const note = [f.note.trim(), cleared.length ? `معلومة خاطئة تُحذف: ${cleared.join('، ')}` : ''].filter(Boolean).join('\n') || undefined;
  return place ? { clientKey, kind: 'correction', placeId: place.id, proposal, note, gone } : { clientKey, kind: 'new', city: config.city, proposal, note };
}

/** GPS works without internet; the map is offered when it can load. */
function PointPicker({ point, start, onPoint }: { point: GeoPoint | null; start: GeoPoint | null; onPoint: (p: GeoPoint) => void }) {
  const [state, setState] = useState<'idle' | 'asking' | 'failed'>('idle');
  const [map, setMap] = useState<'closed' | 'open' | 'unavailable'>('closed');
  const here = async () => {
    setState('asking');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return setState('failed');
      const at = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      onPoint({ lat: at.coords.latitude, lng: at.coords.longitude });
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  return (
    <View style={{ gap: space(2) }}>
      <T variant="label" style={{ fontSize: 14 }}>الموقع</T>
      <T variant="small" style={{ color: point ? colors.success : colors.muted }}>{point ? 'حُدّد الموقع' : start ? 'اتركه إن كان موقعه على الخريطة صحيحاً.' : 'لم يُحدَّد بعد'}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        <Button title="أنا في المكان الآن" small variant="night" loading={state === 'asking'} onPress={() => void here()} />
        {map === 'closed' && <Button title="حدّده على الخريطة" small variant="secondary" onPress={() => setMap('open')} />}
      </View>
      {state === 'failed' && <T variant="small" style={{ color: colors.danger }}>تعذّر تحديد موقعك. اسمح بالموقع من إعدادات الهاتف وحاول مرة ثانية.</T>}
      {map === 'unavailable' && <T variant="small" style={{ color: colors.muted }}>الخريطة تحتاج إنترنت. استخدم موقعك الحالي.</T>}
      {map === 'open' && (
        <View style={{ height: 360, borderRadius: 20, overflow: 'hidden' }}>
          <CityMapView
            mode="pick"
            point={point ?? start}
            onPicked={(p) => {
              haptic.success();
              onPoint(p);
              setMap('closed');
            }}
            onUnavailable={() => setMap('unavailable')}
          />
        </View>
      )}
    </View>
  );
}

/** What has not reached the server yet, and what it refused. */
function Waiting() {
  const { items, discard } = useOutbox();
  if (!items.length) return null;
  return (
    <View style={{ gap: space(2) }}>
      <T variant="title">على هاتفك</T>
      {items.map((i) => (
        <Card key={i.body.clientKey}>
          <T style={{ fontWeight: '700' }}>{i.title}</T>
          <T variant="small" style={{ color: i.error ? colors.danger : colors.muted }}>{i.error ? `لم يُقبل: ${i.error}` : 'ينتظر الإرسال'}</T>
          <View style={{ marginTop: space(2), alignSelf: 'flex-start' }}>
            <Button title="احذفه" small variant="secondary" onPress={() => void discard(i)} />
          </View>
        </Card>
      ))}
    </View>
  );
}
