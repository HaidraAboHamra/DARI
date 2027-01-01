'use client';

import { DELIVERY_PROVIDER_LABEL, type Order } from '@dari/contracts';
import { useState, useTransition } from 'react';
import { setOrderBearer } from '@/actions/deliveries';
import { PhoneIcon } from '@/components/ui/icons';
import { minutesText } from '@/lib/format';
import { DELIVERY_STATUS_LABEL } from '@/lib/labels';

/** A member of the shop's team who can carry an order. */
export interface ShopBearer {
  id: string;
  name: string;
}

/** Who brings this order, and where he is. Until he takes it the shop may change its mind. */
export function BearerControl({ order: o, businessId, team }: { order: Order; businessId: string; team: ShopBearer[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const d = o.delivery;
  if (!d) return null;
  const open = d.status === 'requested' || d.status === 'assigned';
  const change = (value: string) =>
    start(async () => {
      const [provider, courierId] = value.split(':');
      setError((await setOrderBearer(businessId, o.id, { provider: provider === 'dari' ? 'dari' : 'shop', courierId: courierId || null })).error ?? null);
    });
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-ivory px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <b className="text-navy">{d.courierName ?? DELIVERY_PROVIDER_LABEL[d.provider]}</b>
          <span className="text-muted"> · {d.provider === 'shop' && !d.courierName ? 'توصلونه بأنفسكم' : DELIVERY_STATUS_LABEL[d.status]}{d.etaMinutes !== null && d.status === 'picked_up' && ` · يصل الزبون خلال ${minutesText(d.etaMinutes)}`}</span>
        </span>
        {d.courierPhone && <a href={`tel:${d.courierPhone}`} className="inline-flex min-h-10 items-center gap-1 font-semibold text-gold-deep"><PhoneIcon className="size-4" /> اتصل بالمندوب</a>}
      </div>
      {open && (
        <label className="flex items-center gap-2">
          <span className="shrink-0 text-muted">يوصله</span>
          <select
            value={d.provider === 'dari' ? 'dari' : `shop:${d.courierId ?? ''}`}
            disabled={pending}
            onChange={(e) => change(e.target.value)}
            className="h-10 flex-1 rounded-xl border border-sand bg-white px-3"
          >
            <option value="dari">{DELIVERY_PROVIDER_LABEL.dari}</option>
            <option value="shop:">المحل بنفسه</option>
            {team.map((m) => <option key={m.id} value={`shop:${m.id}`}>من فريقنا: {m.name}</option>)}
          </select>
        </label>
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
}
