import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '@/theme';

export type IconName = 'trash' | 'chevron' | 'clock' | 'bike' | 'star' | 'search' | 'heart' | 'heartFill' | 'share' | 'back' | 'tag' | 'bag' | 'pin' | 'phone' | 'info' | 'close' | 'check' | 'fire' | 'chart' | 'store' | 'users' | 'receipt' | 'shield' | 'list' | 'card' | 'spark' | 'team' | 'car' | 'box' | 'paper' | 'truck' | 'chat' | 'map' | 'camera';

const PATHS: Record<IconName, string> = {
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10 11v6M14 11v6',
  chevron: 'M15 6l-6 6 6 6',
  clock: 'M12 7v5l3 2',
  bike: 'M5 17a2 2 0 1 0 0.01 0M19 17a2 2 0 1 0 0.01 0M7 17h6l3-6h3M10 11h5M14 7h2l1 4',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.5 16.5L21 21',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  heartFill: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v6h14v-6',
  back: 'M9 6l6 6-6 6',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  bag: 'M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0',
  pin: 'M12 21s6-5.3 6-11a6 6 0 0 0-12 0c0 5.7 6 11 6 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  phone: 'M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z',
  info: 'M12 11v6M12 7.5h.01',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7',
  chart: 'M4 20h16M7 16v-5M12 16V7M17 16v-8',
  store: 'M4 9l1.5-5h13L20 9M4 9h16M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9M6 12v8h12v-8M10 20v-5h4v5',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18.5 14.5A6.5 6.5 0 0 1 21.5 20',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  shield: 'M12 3l7 3v6c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6zM9 12l2 2 4-4',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  card: 'M3 7h18v11H3zM3 11h18M7 15h3',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18',
  car: 'M5 16V12l2-5h10l2 5v4M4 16h16M6 16v2.5M18 16v2.5M8 12.5h.01M16 12.5h.01M7.5 9.5h9',
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  paper: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 16.2a1.8 1.8 0 1 0 .01 0M17 16.2a1.8 1.8 0 1 0 .01 0',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  map: 'M3 6.5l6-2.5 6 2.5 6-2.5v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  team: 'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5 22v-3a7 7 0 0 1 14 0v3M4 9a2 2 0 1 0 0-.01M20 9a2 2 0 1 0 0-.01',
  fire: 'M12 21c4 0 7-2.7 7-6.7 0-4.3-4-6.3-4.5-10.3C11 6.5 9.5 9 9.5 11c-1-.5-2-2-2-3C6 9.5 5 11.6 5 14.3 5 18.3 8 21 12 21z',
};
const FILLED = new Set<IconName>(['star', 'heartFill', 'fire']);
const RING = new Set<IconName>(['clock', 'info']);

/** Line icons in the brand's stroke style (filled for star/heart/fire). */
export function Icon({ name, size = 18, color = colors.navy, strokeWidth = 1.8 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const filled = FILLED.has(name);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {RING.has(name) && <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={strokeWidth} fill="none" />}
      <Path d={PATHS[name]} stroke={filled ? 'none' : color} fill={filled ? color : 'none'} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
