'use client';

import { DINING_REQUEST_LABEL, type DiningFloor, type FloorTableView, TABLE_STATE_COLOR, TABLE_STATE_LABEL, TABLE_STATES, tableTitle } from '@dari/contracts';
import Link from 'next/link';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { openTable } from '@/actions/dining';
import { PlanCanvas } from '@/components/seating/plan-canvas';
import { Button } from '@/components/ui/button';
import { FormError, Input } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';

const since = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));

/** The floor: tables coloured by state on the plan, and the same tables as cards for quick taps. */
export function FloorView({ businessId, floor }: { businessId: string; floor: DiningFloor }) {
  const [picked, setPicked] = useState<FloorTableView | null>(null);
  const byTable = useMemo(() => new Map(floor.tables.map((t) => [t.id, t])), [floor.tables]);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const counts = Object.fromEntries(TABLE_STATES.map((s) => [s, floor.tables.filter((t) => t.state === s).length]));
  // A seat key is `<tableId>-<n>`: colour every chair by its table's state.
  const tableOfSeat = (key: string) => byTable.get(key.slice(0, key.lastIndexOf('-')));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-4 text-sm">
        {TABLE_STATES.map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <i className="h-3 w-3 rounded-full" style={{ background: TABLE_STATE_COLOR[s] }} />
            {TABLE_STATE_LABEL[s]} {number(counts[s] ?? 0)}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="card overflow-x-auto p-2">
          <PlanCanvas
            layout={floor.layout!}
            kind="restaurant"
            onItem={(itemId) => setPicked(byTable.get(itemId) ?? null)}
            seatLook={(key) => {
              const t = tableOfSeat(key);
              return t ? { fill: TABLE_STATE_COLOR[t.state], ring: picked?.id === t.id, title: `${tableTitle(t.label)} · ${TABLE_STATE_LABEL[t.state]}` } : undefined;
            }}
          />
        </div>
        <div className="flex flex-col gap-3">
          {picked ? <TablePanel key={picked.id} businessId={businessId} table={picked} /> : <p className="card p-4 text-sm text-muted">اضغط على أي طاولة في المخطط، أو اختر من القائمة بالأسفل.</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {floor.tables.map((t) => (
          <button key={t.id} type="button" onClick={() => setPicked(t)} className="card flex flex-col items-start gap-1 border-s-4 p-3 text-start hover:border-gold" style={{ borderInlineStartColor: TABLE_STATE_COLOR[t.state] }}>
            <span className="font-semibold text-navy">{tableTitle(t.label)}</span>
            <span className="text-xs font-semibold" style={{ color: t.state === 'free' ? '#5E5D5B' : TABLE_STATE_COLOR[t.state] }}>
              {t.tab?.request ? DINING_REQUEST_LABEL[t.tab.request] : TABLE_STATE_LABEL[t.state]}
            </span>
            {t.tab ? (
              <span className="text-xs text-muted">{money(t.tab.total)} · {number(since(t.tab.openedAt))} د · {number(t.tab.guests)} أشخاص</span>
            ) : (
              <span className="text-xs text-muted">{number(t.seats)} كراسي</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function TablePanel({ businessId, table }: { businessId: string; table: FloorTableView }) {
  const [guests, setGuests] = useState(Math.min(table.seats || 2, 4));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tab = table.tab;
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-xl font-bold text-navy">{tableTitle(table.label)}</h3>
        <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: TABLE_STATE_COLOR[table.state] }}>{TABLE_STATE_LABEL[table.state]}</span>
      </div>
      {tab ? (
        <>
          {tab.request && <p className="rounded-xl bg-danger/10 p-2 text-sm font-semibold text-danger">{DINING_REQUEST_LABEL[tab.request]}</p>}
          <dl className="grid grid-cols-2 gap-1 text-sm">
            <dt className="text-muted">الحساب</dt>
            <dd className="font-semibold">{money(tab.total)}</dd>
            <dt className="text-muted">منذ</dt>
            <dd>{number(since(tab.openedAt))} دقيقة</dd>
            <dt className="text-muted">في المطبخ</dt>
            <dd>{number(tab.counts.fired)}</dd>
            <dt className="text-muted">جاهز للتقديم</dt>
            <dd>{number(tab.counts.ready)}</dd>
            {tab.waiterName && (
              <>
                <dt className="text-muted">النادل</dt>
                <dd>{tab.waiterName}</dd>
              </>
            )}
          </dl>
          <Link href={`/merchant/${businessId}/dining/tabs/${tab.id}`} className="inline-flex h-11 items-center justify-center rounded-full bg-gold font-semibold text-navy">افتح الحساب</Link>
        </>
      ) : (
        <>
          <label className="flex items-center gap-3 text-sm">
            عدد الأشخاص
            <Input type="number" min={1} max={60} value={guests} onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))} className="w-24" />
          </label>
          <Button disabled={pending} onClick={() => start(async () => setError((await openTable(businessId, table.id, guests))?.error ?? null))}>
            {pending ? 'جارٍ الفتح…' : 'افتح الطاولة'}
          </Button>
          <FormError message={error} />
        </>
      )}
    </div>
  );
}
