'use client';

import { isTable, itemSeats, type LayoutItem, type LayoutKind, SEAT_SIZE, type SeatingLayout, seatLabels } from '@dari/contracts';
import { type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, useMemo, useRef } from 'react';

export interface SeatLook {
  fill: string;
  /** Not clickable (taken). */
  disabled?: boolean;
  /** Ring around the seat (picked, or the selected guest). */
  ring?: boolean;
  title?: string;
}

interface Props {
  layout: SeatingLayout;
  kind: LayoutKind;
  /** How each seat looks; default is its zone colour. */
  seatLook?: (key: string) => SeatLook | undefined;
  onSeat?: (key: string) => void;
  /** Tap a whole table (the table and its chairs are one big target). Wins over `onSeat` for tables. */
  onItem?: (itemId: string) => void;
  /** Editor mode: items can be selected and dragged. */
  editor?: { selectedId: string | null; onSelect: (id: string | null) => void; onMove: (id: string, x: number, y: number) => void };
  className?: string;
}

const SNAP = 5;
/** Smallest drawing scale; below it the plan scrolls rather than shrinks. */
const MIN_SCALE = 0.7;
const snap = (n: number) => Math.round(n / SNAP) * SNAP;

/** The plan drawn in SVG: one renderer for the editor, the buyer's seat picker and the organizer's map. */
export function PlanCanvas({ layout, kind, seatLook, onSeat, onItem, editor, className }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const zoneColor = useMemo(() => new Map(layout.zones.map((z) => [z.id, z.color])), [layout.zones]);
  const labels = useMemo(() => seatLabels(layout, kind), [layout, kind]);

  const toLayout = (e: ReactPointerEvent): [number, number] => {
    const el = svg.current!;
    const pt = el.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(el.getScreenCTM()!.inverse());
    return [p.x, p.y];
  };

  const startDrag = (e: ReactPointerEvent, item: LayoutItem) => {
    if (!editor) return;
    e.stopPropagation();
    editor.onSelect(item.id);
    const [x, y] = toLayout(e);
    drag.current = { id: item.id, dx: x - item.x, dy: y - item.y };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: ReactPointerEvent) => {
    if (!editor || !drag.current) return;
    const [x, y] = toLayout(e);
    editor.onMove(drag.current.id, snap(x - drag.current.dx), snap(y - drag.current.dy));
  };
  const endDrag = () => {
    drag.current = null;
  };

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      // Seats never shrink below ~15px: on a phone the plan scrolls sideways instead (the parent scrolls).
      style={{ '--plan-min': `${Math.round(layout.width * MIN_SCALE)}px` } as CSSProperties}
      className={`paper h-auto w-full min-w-[var(--plan-min)] select-none print:min-w-0 ${editor ? 'touch-none' : 'touch-pan-x touch-pan-y'} ${className ?? ''}`}
      role="img"
      aria-label="مخطط المكان"
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
      onPointerDown={() => editor?.onSelect(null)}
    >
      <defs>
        <pattern id="plan-grid" width="25" height="25" patternUnits="userSpaceOnUse">
          <path d="M 25 0 L 0 0 0 25" fill="none" stroke="#E8E1D2" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={layout.width} height={layout.height} fill={editor ? 'url(#plan-grid)' : '#FBF8F0'} rx="16" />

      {layout.items.map((item) => {
        const selected = editor?.selectedId === item.id;
        const stroke = selected ? '#C9A24B' : 'transparent';
        const rotate = `rotate(${item.rotation} ${item.x} ${item.y})`;
        const grab = editor ? { onPointerDown: (e: ReactPointerEvent) => startDrag(e, item), style: { cursor: 'move' } } : {};
        const tone = item.zoneId ? (zoneColor.get(item.zoneId) ?? '#0B1424') : '#0B1424';
        if (item.type === 'stage' || item.type === 'area') {
          return (
            <g key={item.id} transform={rotate} {...grab}>
              <rect x={item.x - item.w / 2} y={item.y - item.h / 2} width={item.w} height={item.h} rx={item.type === 'stage' ? 12 : 18} fill={item.type === 'stage' ? '#0B1424' : '#EBD59655'} stroke={selected ? '#C9A24B' : item.type === 'area' ? '#C9A24B' : 'none'} strokeDasharray={item.type === 'area' && !selected ? '6 5' : undefined} strokeWidth={selected ? 3 : 1.5} />
              <text x={item.x} y={item.y} textAnchor="middle" dominantBaseline="central" fontSize="16" fontWeight="700" fill={item.type === 'stage' ? '#EBD596' : '#7A5C1C'}>{item.label}</text>
            </g>
          );
        }
        if (item.type === 'label') {
          return (
            <g key={item.id} transform={rotate} {...grab}>
              {editor && <rect x={item.x - item.w / 2} y={item.y - item.h / 2} width={item.w} height={item.h} fill="transparent" stroke={stroke} strokeWidth={2} rx={6} />}
              <text x={item.x} y={item.y} textAnchor="middle" dominantBaseline="central" fontSize="16" fontWeight="600" fill="#5E5D5B">{item.label}</text>
            </g>
          );
        }
        const seats = itemSeats(item);
        const whole = !editor && onItem && isTable(item.type);
        return (
          <g
            key={item.id}
            {...(whole && {
              role: 'button',
              tabIndex: 0,
              'aria-label': item.label,
              style: { cursor: 'pointer' },
              onClick: () => onItem(item.id),
              onKeyDown: (e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onItem(item.id);
                }
              },
            })}
          >
            {isTable(item.type) && (
              <g transform={rotate} {...grab}>
                {item.type === 'round_table' ? (
                  <circle cx={item.x} cy={item.y} r={item.w / 2} fill="#fff" stroke={selected ? '#C9A24B' : tone} strokeWidth={selected ? 3 : item.wholeTable ? 2.5 : 1.5} />
                ) : (
                  <rect x={item.x - item.w / 2} y={item.y - item.h / 2} width={item.w} height={item.h} rx={8} fill="#fff" stroke={selected ? '#C9A24B' : tone} strokeWidth={selected ? 3 : item.wholeTable ? 2.5 : 1.5} />
                )}
                <text x={item.x} y={item.y} textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="700" fill="#0B1424">{item.label}</text>
              </g>
            )}
            {(item.type === 'row' || item.type === 'seat') && editor && (
              <g transform={rotate} {...grab}>
                <rect x={item.x - SEAT_SIZE / 2 - 4} y={item.y - SEAT_SIZE / 2 - 4} width={Math.max(1, item.type === 'row' ? item.seats : 1) * 30 - 30 + SEAT_SIZE + 8} height={SEAT_SIZE + 8} rx={8} fill="transparent" stroke={stroke} strokeWidth={2} />
              </g>
            )}
            {item.type === 'row' && item.label && (
              <text x={item.x - SEAT_SIZE} y={item.y} transform={rotate} textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="700" fill="#5E5D5B">{item.label}</text>
            )}
            {seats.map((s) => {
              const look = seatLook?.(s.key);
              const fill = look?.fill ?? (s.zoneId ? (zoneColor.get(s.zoneId) ?? '#0B1424') : '#0B1424');
              const clickable = !editor && !whole && onSeat && !look?.disabled;
              const label = labels.get(s.key) ?? s.label;
              const short = label.includes('·') ? label.split('·')[1]!.trim() : label;
              return (
                <g
                  key={s.key}
                  onPointerDown={editor ? (e) => startDrag(e, item) : undefined}
                  onClick={clickable ? () => onSeat!(s.key) : undefined}
                  style={{ cursor: editor ? 'move' : clickable || whole ? 'pointer' : 'default' }}
                  role={clickable ? 'button' : undefined}
                  aria-label={clickable ? label : undefined}
                >
                  <title>{look?.title ?? label}</title>
                  {look?.ring && <circle cx={s.x} cy={s.y} r={SEAT_SIZE / 2 + 4} fill="none" stroke="#C9A24B" strokeWidth={3} />}
                  <circle cx={s.x} cy={s.y} r={SEAT_SIZE / 2} fill={fill} opacity={look?.disabled ? 0.35 : 1} />
                  <text x={s.x} y={s.y} textAnchor="middle" dominantBaseline="central" fontSize="10" fontWeight="700" fill="#fff" pointerEvents="none">{short.length <= 3 ? short : ''}</text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
