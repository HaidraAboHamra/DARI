import { localPhone } from '@dari/contracts/i18n';
import { ADDRESS_NAMES, draftOf, hasText, type PlaceDraft, placeOf, type SavedAddress } from '@dari/contracts';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { PointPicker } from '@/components/point-picker';
import { Chip, ErrorText, Input, T } from '@/components/ui';
import { saveAddress } from '@/lib/addresses';
import { useSpots } from '@/lib/places/use-spots';
import { useAction } from '@/lib/use-action';
import { colors, fonts, space, touch } from '@/theme';

/** Letters of a place's name that fit on a chip. */
const SHOWN = 24;

interface Props {
  label: string;
  placeholder: string;
  value: PlaceDraft;
  onChange(value: PlaceDraft): void;
  addresses?: SavedAddress[];
  /** Where this person went before. */
  recent?: PlaceDraft[];
  /** A name alone is not enough: the place must be on the map. */
  onMap?: boolean;
  /** Starts from where the phone is, when the person already allowed that. */
  here?: boolean;
  /** Offers to keep a new address. */
  canSave?: boolean;
  /** What the number at this place is for; no number is asked for without it. */
  phoneLabel?: string;
}

/** Somewhere in the city: a saved address, a name people know, where the phone is, or a pin on the map. */
export function PlaceField({ label, placeholder, value, onChange, addresses = [], recent = [], onMap, here = false, canSave, phoneLabel }: Props) {
  const [typed, setTyped] = useState('');
  const spots = useSpots(typed);
  const keep = useAction();
  const pick = (next: PlaceDraft) => {
    setTyped('');
    onChange(next);
  };
  const known = addresses.some((a) => a.place.text === value.text.trim());
  const freeNames = ADDRESS_NAMES.filter((n) => !addresses.some((a) => a.label === n));

  return (
    <View style={{ gap: space(2) }}>
      <T variant="label" style={{ fontSize: 14 }}>{label}</T>
      {addresses.length + recent.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space(2) }}>
          {addresses.map((a) => <Chip key={a.id} label={a.label} active={a.place.text === value.text} onPress={() => pick(draftOf(a.place))} />)}
          {recent.map((r) => <Chip key={r.text} label={r.text.length > SHOWN ? `${r.text.slice(0, SHOWN)}…` : r.text} active={r.text === value.text} onPress={() => pick(r)} />)}
        </ScrollView>
      )}
      <Input
        accessibilityLabel={label}
        placeholder={placeholder}
        maxLength={300}
        value={value.text}
        onChangeText={(text) => {
          setTyped(text);
          onChange({ ...value, text });
        }}
      />
      {spots.length > 0 && (
        <View accessibilityLabel="أماكن بهذا الاسم" style={{ backgroundColor: colors.white, borderWidth: 1, borderColor: colors.sand, borderRadius: 16, overflow: 'hidden' }}>
          {spots.map((s, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              onPress={() => pick({ text: s.hint ? `${s.name}، ${s.hint}` : s.name, location: s.location, phone: value.phone || localPhone(s.phone ?? '') })}
              style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: colors.sand, backgroundColor: pressed ? colors.ivory : colors.white })}
            >
              <T style={{ fontFamily: fonts.medium, color: colors.navy }}>{s.name}</T>
              {s.hint && <T variant="small" numberOfLines={1}>{s.hint}</T>}
            </Pressable>
          ))}
        </View>
      )}
      <PointPicker
        point={value.location}
        here="موقعي الآن"
        atOnce={here && !value.location}
        onPoint={(location, asked) => {
          // Whoever started typing a place meant that place.
          if (asked || !hasText(value)) onChange({ ...value, location });
        }}
      />
      {value.location && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
          <T variant="small" style={{ color: colors.success }}>موقعه محدّد على الخريطة ✓</T>
          <Pressable accessibilityRole="button" onPress={() => onChange({ ...value, location: null })} style={{ minHeight: touch, justifyContent: 'center', paddingHorizontal: 8 }}>
            <T variant="small" style={{ textDecorationLine: 'underline' }}>إزالة</T>
          </Pressable>
        </View>
      )}
      {onMap && !value.location && hasText(value) && <T variant="small" style={{ color: colors.goldDeep }}>اختر اسماً من القائمة، أو ضع الدبوس على الخريطة ليعرف السائق المكان.</T>}
      {phoneLabel && <Input label={phoneLabel} placeholder="09XX XXX XXX" keyboardType="phone-pad" value={value.phone} onChangeText={(phone) => onChange({ ...value, phone })} />}
      {canSave && hasText(value) && !known && freeNames.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) }}>
          <T variant="small">احفظه باسم</T>
          {freeNames.map((n) => <Chip key={n} label={n} onPress={() => void keep.run(() => saveAddress(null, { label: n, place: placeOf(value) }))} />)}
        </View>
      )}
      <ErrorText message={keep.error} />
    </View>
  );
}
