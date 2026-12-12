import { isTable, itemSeats, type LayoutItem, type LayoutKind, SEAT_SIZE, type SeatingLayout, seatLabels } from '@dari/contracts';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
import { colors, fonts } from '@/theme';

export interface SeatLook {
  fill: string;
  /** Not tappable (taken). */
  disabled?: boolean;
  /** Gold ring: picked, or selected on the guest map. */
  ring?: boolean;
}

interface Props {
  layout: SeatingLayout;
  kind: LayoutKind;
  seatLook?: (key: string) => SeatLook | undefined;
  onSeat?: (key: string) => void;
  /** Simple-edit mode: tap an item to select it. */
  selectedId?: string | null;
  onItem?: (id: string) => void;
}

/** Below this scale seats get too small to tap, so the plan scrolls sideways instead. */
const MIN_SCALE = 0.7;
/** Text in react-native-svg has no reliable "central" baseline; nudge by a third of the size. */
const mid = (y: number, size: number) => y + size * 0.35;

/**
 * The venue plan drawn with react-native-svg — the same geometry as the web editor
 * (shared from @dari/contracts), used for seat picking, the organizer's guest map and simple edits.
 */
export function PlanView({ layout, kind, seatLook, onSeat, selectedId, onItem }: Props) {
  const [box, setBox] = useState(0);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const centred = useRef(false);
  const screen = useWindowDimensions().width;
  const zoneColor = useMemo(() => new Map(layout.zones.map((z) => [z.id, z.color])), [layout.zones]);
  const labels = useMemo(() => seatLabels(layout, kind), [layout, kind]);
  const scale = box ? Math.max(MIN_SCALE, box / layout.width) : 0;
  // The box never outgrows the screen: during a screen transition the measured width can be off.
  const onLayout = (e: LayoutChangeEvent) => setBox(Math.min(Math.round(e.nativeEvent.layout.width), screen));

  const renderItem = (item: LayoutItem) => {
    const selected = selectedId === item.id;
    const rotate = item.rotation ? `rotate(${item.rotation} ${item.x} ${item.y})` : undefined;
    const press = onItem ? () => onItem(item.id) : undefined;
    const tone = item.zoneId ? (zoneColor.get(item.zoneId) ?? colors.navy) : colors.navy;
    if (item.type === 'stage' || item.type === 'area' || item.type === 'label') {
      const fill = item.type === 'stage' ? colors.navy : item.type === 'area' ? '#EBD59655' : 'transparent';
      return (
        <G key={item.id} transform={rotate} onPress={press}>
          <Rect x={item.x - item.w / 2} y={item.y - item.h / 2} width={item.w} height={item.h} rx={item.type === 'stage' ? 12 : 18} fill={fill} stroke={selected ? colors.gold : item.type === 'area' ? colors.gold : 'none'} strokeDasharray={item.type === 'area' && !selected ? '6 5' : undefined} strokeWidth={selected ? 4 : 1.5} />
          <SvgText x={item.x} y={mid(item.y, 16)} textAnchor="middle" fontSize={16} fontFamily={fonts.bold} fill={item.type === 'stage' ? colors.champagne : item.type === 'area' ? colors.goldDeep : colors.muted}>{item.label}</SvgText>
        </G>
      );
    }
    return (
      <G key={item.id}>
        {isTable(item.type) && (
          <G transform={rotate} onPress={press}>
            {item.type === 'round_table' ? (
              <Circle cx={item.x} cy={item.y} r={item.w / 2} fill={colors.white} stroke={selected ? colors.gold : tone} strokeWidth={selected ? 4 : item.wholeTable ? 2.5 : 1.5} />
            ) : (
              <Rect x={item.x - item.w / 2} y={item.y - item.h / 2} width={item.w} height={item.h} rx={8} fill={colors.white} stroke={selected ? colors.gold : tone} strokeWidth={selected ? 4 : item.wholeTable ? 2.5 : 1.5} />
            )}
            <SvgText x={item.x} y={mid(item.y, 13)} textAnchor="middle" fontSize={13} fontFamily={fonts.bold} fill={colors.navy}>{item.label}</SvgText>
          </G>
        )}
        {(item.type === 'row' || item.type === 'seat') && onItem && (
          <G transform={rotate} onPress={press}>
            <Rect x={item.x - SEAT_SIZE / 2 - 4} y={item.y - SEAT_SIZE / 2 - 4} width={Math.max(1, item.type === 'row' ? item.seats : 1) * 30 - 30 + SEAT_SIZE + 8} height={SEAT_SIZE + 8} rx={8} fill={selected ? '#C9A24B22' : 'transparent'} stroke={selected ? colors.gold : 'transparent'} strokeWidth={3} />
          </G>
        )}
        {item.type === 'row' && item.label && (
          <SvgText x={item.x - SEAT_SIZE} y={mid(item.y, 13)} transform={rotate} textAnchor="middle" fontSize={13} fontFamily={fonts.bold} fill={colors.muted}>{item.label}</SvgText>
        )}
        {itemSeats(item).map((s) => {
          const look = seatLook?.(s.key);
          const fill = look?.fill ?? (s.zoneId ? (zoneColor.get(s.zoneId) ?? colors.navy) : colors.navy);
          const label = labels.get(s.key) ?? s.label;
          const short = label.includes('·') ? label.split('·')[1]!.trim() : label;
          const tap = onItem ? () => onItem(item.id) : onSeat && !look?.disabled ? () => onSeat(s.key) : undefined;
          return (
            <G key={s.key} onPress={tap}>
              {look?.ring && <Circle cx={s.x} cy={s.y} r={SEAT_SIZE / 2 + 4} fill="none" stroke={colors.gold} strokeWidth={3} />}
              <Circle cx={s.x} cy={s.y} r={SEAT_SIZE / 2} fill={fill} opacity={look?.disabled ? 0.35 : 1} />
              {short.length <= 3 && <SvgText x={s.x} y={mid(s.y, 10)} textAnchor="middle" fontSize={10} fontFamily={fonts.bold} fill={colors.white}>{short}</SvgText>}
            </G>
          );
        })}
      </G>
    );
  };

  return (
    <View onLayout={onLayout} accessibilityLabel="مخطط المكان" style={{ alignSelf: 'stretch', width: '100%', borderRadius: 16, overflow: 'hidden', backgroundColor: '#FBF8F0' }}>
      {scale > 0 && (
        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={scale > box / layout.width}
          // Open on the middle of the hall (the stage), whichever edge RTL would start from.
          onContentSizeChange={(w) => {
            if (centred.current || w <= box) return;
            centred.current = true;
            scroller.current?.scrollTo({ x: (w - box) / 2, animated: false });
          }}
        >
          <Svg width={layout.width * scale} height={layout.height * scale} viewBox={`0 0 ${layout.width} ${layout.height}`}>
            {layout.items.map(renderItem)}
          </Svg>
        </ScrollView>
      )}
    </View>
  );
}
