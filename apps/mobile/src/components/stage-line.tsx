import { View } from 'react-native';
import { colors, fonts } from '@/theme';
import { T } from './ui';

/** A few points from the search to the door, and where things stand among them. */
export function StageLine({ labels, at }: { labels: readonly string[]; at: number }) {
  return (
    <View accessibilityLabel={`المرحلة: ${labels[at]}`} style={{ flexDirection: 'row', gap: 6 }}>
      {labels.map((label, i) => (
        <View key={label} style={{ flex: 1, gap: 6 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: i <= at ? colors.gold : colors.sand }} />
          <T style={{ fontSize: 13, lineHeight: 19, textAlign: 'center', color: i === at ? colors.navy : colors.muted, fontFamily: i === at ? fonts.bold : fonts.regular }}>{label}</T>
        </View>
      ))}
    </View>
  );
}
