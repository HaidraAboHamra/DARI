/**
 * Venue plans (المخطط): a hall, a theatre, a bus or a dining room drawn as items on a canvas.
 * Seats are never stored in the layout: they are derived from the items, so the server, the web
 * editor and the phone always agree on which seats exist, where they are and what they are called.
 */

export const LAYOUT_KINDS = ['hall', 'bus', 'restaurant'] as const;
export type LayoutKind = (typeof LAYOUT_KINDS)[number];
export const LAYOUT_KIND_LABEL: Readonly<Record<LayoutKind, string>> = { hall: 'صالة / حفلة', bus: 'باص / رحلة', restaurant: 'صالة مطعم' };

export const LAYOUT_ITEM_TYPES = ['round_table', 'rect_table', 'row', 'seat', 'stage', 'area', 'label'] as const;
export type LayoutItemType = (typeof LAYOUT_ITEM_TYPES)[number];
export const LAYOUT_ITEM_LABEL: Readonly<Record<LayoutItemType, string>> = {
  round_table: 'طاولة دائرية',
  rect_table: 'طاولة مستطيلة',
  row: 'صف كراسي',
  seat: 'كرسي مفرد',
  stage: 'مسرح / منصة',
  area: 'مساحة (حلبة، بوفيه، مدخل)',
  label: 'نص',
};
/** Item types that carry seats. */
export const SEATED_ITEMS: ReadonlySet<LayoutItemType> = new Set(['round_table', 'rect_table', 'row', 'seat']);
export const isTable = (t: LayoutItemType) => t === 'round_table' || t === 'rect_table';

export interface LayoutZone {
  id: string;
  name: string;
  /** Hex colour of the zone's seats. */
  color: string;
  /** Price per seat in SYP; null = the event's base price. */
  price: number | null;
}

export interface LayoutItem {
  id: string;
  type: LayoutItemType;
  x: number;
  y: number;
  /** Degrees, clockwise. */
  rotation: number;
  /** Table name/number, row letter, or the text of a label. */
  label: string;
  /** Seats around the table / along the row (seated items only). */
  seats: number;
  /** Width and height for rectangles (rect tables, stage, area, label box). Round tables use `w` as the diameter. */
  w: number;
  h: number;
  zoneId: string | null;
  /** Tables only: sold or assigned as one unit (a family or VIP table). */
  wholeTable: boolean;
}

export interface SeatingLayout {
  width: number;
  height: number;
  zones: LayoutZone[];
  items: LayoutItem[];
}

export interface LayoutSeat {
  /** Stable key: `${itemId}-${n}`. */
  key: string;
  /** What people read: «طاولة 4 · 3», «B12». */
  label: string;
  itemId: string;
  zoneId: string | null;
  x: number;
  y: number;
}

export const SEAT_SIZE = 22;
const ROW_SPACING = 30;
export const MAX_LAYOUT_ITEMS = 1500;
export const MAX_LAYOUT_SEATS = 5000;

function rotate(cx: number, cy: number, x: number, y: number, deg: number): [number, number] {
  if (!deg) return [x, y];
  const r = (deg * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return [Math.round((cx + dx * Math.cos(r) - dy * Math.sin(r)) * 10) / 10, Math.round((cy + dx * Math.sin(r) + dy * Math.cos(r)) * 10) / 10];
}

/** Seat positions for one item, in layout coordinates. */
export function itemSeats(item: LayoutItem): LayoutSeat[] {
  if (!SEATED_ITEMS.has(item.type)) return [];
  const n = item.type === 'seat' ? 1 : Math.max(0, Math.floor(item.seats));
  const out: LayoutSeat[] = [];
  const push = (i: number, px: number, py: number, label: string) => {
    const [x, y] = rotate(item.x, item.y, px, py, item.rotation);
    out.push({ key: `${item.id}-${i + 1}`, label, itemId: item.id, zoneId: item.zoneId, x, y });
  };
  if (item.type === 'seat') {
    push(0, item.x, item.y, item.label || 'كرسي');
  } else if (item.type === 'round_table') {
    const r = item.w / 2 + SEAT_SIZE * 0.8;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n - Math.PI / 2;
      push(i, item.x + r * Math.cos(a), item.y + r * Math.sin(a), `${item.label} · ${i + 1}`);
    }
  } else if (item.type === 'rect_table') {
    const top = Math.ceil(n / 2);
    const bottom = n - top;
    const side = (count: number, y: number, offset: number) => {
      for (let i = 0; i < count; i++) {
        const x = item.x - item.w / 2 + (item.w * (i + 0.5)) / count;
        push(offset + i, x, y, `${item.label} · ${offset + i + 1}`);
      }
    };
    side(top, item.y - item.h / 2 - SEAT_SIZE * 0.8, 0);
    side(bottom, item.y + item.h / 2 + SEAT_SIZE * 0.8, top);
  } else {
    // A row starts at (x, y) and runs along the x axis before rotation.
    for (let i = 0; i < n; i++) push(i, item.x + i * ROW_SPACING, item.y, `${item.label}${i + 1}`);
  }
  return out;
}

export function layoutSeats(layout: SeatingLayout): LayoutSeat[] {
  return layout.items.flatMap(itemSeats);
}

/** The seat keys that must be booked together with `key` (a whole table), or just `key`. */
export function seatGroup(layout: SeatingLayout, key: string): string[] {
  const itemId = key.slice(0, key.lastIndexOf('-'));
  const item = layout.items.find((i) => i.id === itemId);
  if (!item || !item.wholeTable || !isTable(item.type)) return [key];
  return itemSeats(item).map((s) => s.key);
}

/** Price of a seat: its zone's price, else the event's base price. */
export function seatPrice(layout: SeatingLayout, seat: LayoutSeat, basePrice: number): number {
  const zone = seat.zoneId ? layout.zones.find((z) => z.id === seat.zoneId) : undefined;
  return zone?.price ?? basePrice;
}

export const ZONE_COLORS = ['#C9A24B', '#0B1424', '#286C4E', '#B0432C', '#5B6BBF', '#8E5AA8', '#2B8C9E'] as const;

/** Short unique id for editor-created items and zones. */
export function layoutId(prefix = 'i'): string {
  return `${prefix}${Math.random().toString(36).slice(2, 8)}`;
}

export function newItem(type: LayoutItemType, x: number, y: number, label = '', zoneId: string | null = null): LayoutItem {
  const sized: Record<LayoutItemType, [number, number, number]> = {
    round_table: [70, 70, 8],
    rect_table: [140, 50, 8],
    row: [0, 0, 10],
    seat: [0, 0, 1],
    stage: [300, 90, 0],
    area: [200, 140, 0],
    label: [160, 30, 0],
  };
  const [w, h, seats] = sized[type];
  return { id: layoutId(), type, x, y, rotation: 0, label: label || defaultLabel(type), seats, w, h, zoneId, wholeTable: false };
}

function defaultLabel(type: LayoutItemType): string {
  return { round_table: 'طاولة', rect_table: 'طاولة', row: 'A', seat: 'كرسي', stage: 'المسرح', area: 'حلبة الرقص', label: 'نص' }[type];
}

// ── Templates ────────────────────────────────────────────────────────────────

export const LAYOUT_TEMPLATES = ['wedding', 'theatre', 'van14', 'bus24', 'bus45', 'restaurant'] as const;
export type LayoutTemplate = (typeof LAYOUT_TEMPLATES)[number];
export const LAYOUT_TEMPLATE_LABEL: Readonly<Record<LayoutTemplate, string>> = {
  wedding: 'صالة أفراح: 12 طاولة دائرية × 8 + مسرح وحلبة',
  theatre: 'مسرح: 10 صفوف × 16 كرسي',
  van14: 'فان 14 راكب',
  bus24: 'ميكرو باص 24 راكب',
  bus45: 'بولمان 45 راكب',
  restaurant: 'صالة مطعم: 8 طاولات',
};
export const TEMPLATE_KIND: Readonly<Record<LayoutTemplate, LayoutKind>> = { wedding: 'hall', theatre: 'hall', van14: 'bus', bus24: 'bus', bus45: 'bus', restaurant: 'restaurant' };

const zone = (id: string, name: string, color: string, price: number | null = null): LayoutZone => ({ id, name, color, price });
const at = (type: LayoutItemType, x: number, y: number, patch: Partial<LayoutItem> = {}): LayoutItem => ({ ...newItem(type, x, y), ...patch });

/** A bus: `left` + `right` seats per row with an aisle between, then a full back row. Seats are numbered by `busSeatLabels`. */
function bus(left: number, right: number, rows: number, back: number): SeatingLayout {
  const aisle = 34;
  const width = 120 + (left + right) * ROW_SPACING + aisle;
  const items: LayoutItem[] = [at('area', width / 2, 45, { id: 'front', label: 'السائق والباب', w: width - 40, h: 50 })];
  for (let r = 0; r < rows; r++) {
    const y = 110 + r * 40;
    if (left) items.push(at('row', 60, y, { id: `l${r + 1}`, label: '', seats: left, zoneId: 'main' }));
    if (right) items.push(at('row', 60 + left * ROW_SPACING + aisle, y, { id: `r${r + 1}`, label: '', seats: right, zoneId: 'main' }));
  }
  if (back) items.push(at('row', 60, 110 + rows * 40, { id: 'back', label: '', seats: back, zoneId: 'main' }));
  return { width, height: 110 + (rows + (back ? 1 : 0)) * 40 + 30, zones: [zone('main', 'المقاعد', '#C9A24B')], items };
}

export function templateLayout(t: LayoutTemplate): SeatingLayout {
  switch (t) {
    case 'wedding': {
      const items: LayoutItem[] = [at('stage', 500, 70, { id: 'stage', label: 'الكوشة / المسرح', w: 360 }), at('area', 500, 230, { id: 'dance', label: 'حلبة الرقص', w: 260, h: 140 })];
      let no = 1;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          const x = c < 2 ? 140 + c * 150 : 560 + (c - 1) * 150;
          items.push(at('round_table', x, 380 + r * 150, { id: `t${no}`, label: `طاولة ${no}`, zoneId: r === 0 ? 'vip' : 'general', wholeTable: r === 0 }));
          no++;
        }
      }
      return { width: 1000, height: 820, zones: [zone('vip', 'VIP (العائلة)', '#C9A24B'), zone('general', 'عام', '#0B1424')], items };
    }
    case 'theatre': {
      const rows = 'ABCDEFGHIJ'.split('');
      const items: LayoutItem[] = [at('stage', 500, 70, { id: 'stage', label: 'المسرح', w: 520 })];
      rows.forEach((l, i) => items.push(at('row', 500 - 7.5 * ROW_SPACING, 180 + i * 40, { id: `row${l}`, label: l, seats: 16, zoneId: i < 3 ? 'front' : 'back' })));
      return { width: 1000, height: 620, zones: [zone('front', 'الصفوف الأمامية', '#C9A24B'), zone('back', 'الصفوف الخلفية', '#0B1424')], items };
    }
    case 'van14':
      return bus(1, 2, 4, 2);
    case 'bus24':
      return bus(2, 1, 7, 3);
    case 'bus45':
      return bus(2, 2, 10, 5);
    case 'restaurant': {
      const items: LayoutItem[] = [at('area', 500, 50, { id: 'kitchen', label: 'المطبخ والكاشير', w: 400, h: 60 })];
      for (let i = 0; i < 8; i++) {
        const round = i % 2 === 0;
        items.push(at(round ? 'round_table' : 'rect_table', 160 + (i % 4) * 230, 220 + Math.floor(i / 4) * 220, { id: `t${i + 1}`, label: String(i + 1), seats: round ? 4 : 6, zoneId: 'hall' }));
      }
      return { width: 1000, height: 560, zones: [zone('hall', 'الصالة', '#0B1424')], items };
    }
  }
}

/** Seat labels for a bus: numbered 1..N from the front, left to right. */
export function busSeatLabels(layout: SeatingLayout): Map<string, string> {
  const seats = layoutSeats(layout).sort((a, b) => a.y - b.y || a.x - b.x);
  return new Map(seats.map((s, i) => [s.key, String(i + 1)]));
}

/** Display label for a seat, honouring bus numbering. */
export function seatLabels(layout: SeatingLayout, kind: LayoutKind): Map<string, string> {
  if (kind === 'bus') return busSeatLabels(layout);
  return new Map(layoutSeats(layout).map((s) => [s.key, s.label]));
}

/** Most seats one buyer can take in a single booking (the API caps at 40). */
export const MAX_SEATS_PER_BOOKING = 20;

/**
 * A buyer taps a seat: toggles it together with its group (a whole VIP table goes together).
 * Shared by the web picker and the app so both behave the same.
 */
export function toggleBuyerSeat(layout: SeatingLayout, picked: readonly string[], key: string, taken: ReadonlySet<string>): { picked: string[]; error?: string } {
  const group = seatGroup(layout, key);
  if (picked.includes(key)) return { picked: picked.filter((k) => !group.includes(k)) };
  if (group.some((k) => taken.has(k))) return { picked: [...picked] };
  const next = [...new Set([...picked, ...group])];
  if (next.length > MAX_SEATS_PER_BOOKING) return { picked: [...picked], error: `الحد الأقصى ${MAX_SEATS_PER_BOOKING} مقعداً في الحجز الواحد` };
  return { picked: next };
}

/**
 * The organizer taps a seat on the guest map. A held seat is picked on its own (to see or free it);
 * a free seat brings its group and joins the other free seats picked.
 */
export function toggleOrganizerSeat(layout: SeatingLayout, picked: readonly string[], key: string, held: ReadonlySet<string>): string[] {
  if (held.has(key)) return picked.includes(key) ? picked.filter((k) => k !== key) : [key];
  const group = seatGroup(layout, key);
  if (picked.includes(key)) return picked.filter((k) => !group.includes(k));
  return [...new Set([...picked.filter((k) => !held.has(k)), ...group])];
}
