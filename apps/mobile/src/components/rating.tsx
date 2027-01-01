import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { haptic } from '@/lib/haptics';
import { colors, space } from '@/theme';
import { Icon } from './icons';
import { Button, Card, Input, T } from './ui';

export function StarPicker({ value, onChange }: { value: number; onChange(stars: number): void }) {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === n }}
          accessibilityLabel={`${n} من 5`}
          onPress={() => {
            haptic.select();
            onChange(n);
          }}
          style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="star" size={34} color={n <= value ? colors.gold : colors.sand} />
        </Pressable>
      ))}
    </View>
  );
}

export function RatingCard({ title, busy, onRate }: { title: string; busy: boolean; onRate(stars: number, comment: string): void }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  return (
    <Card style={{ gap: space(3) }}>
      <T variant="label" style={{ fontSize: 17, textAlign: 'center' }}>{title}</T>
      <StarPicker value={stars} onChange={setStars} />
      {stars > 0 && (
        <>
          <Input accessibilityLabel="تعليق" placeholder="تعليق (اختياري)" maxLength={300} value={comment} onChangeText={setComment} />
          <Button title="أرسل التقييم" loading={busy} onPress={() => onRate(stars, comment.trim())} />
        </>
      )}
    </Card>
  );
}
