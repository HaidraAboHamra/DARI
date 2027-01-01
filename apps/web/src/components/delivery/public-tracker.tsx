'use client';

import { DELIVERY_STAGE_LABEL, deliveryHeadline, deliveryStage, type DeliveryTrack, isLiveDelivery } from '@dari/contracts';
import { StageLine } from '@/components/ui/stage-line';
import { minutesText } from '@/lib/format';
import { useLive } from '@/lib/use-live';
import { CourierCard } from './courier-card';
import { DeliveryMap } from './live-map';

const POLL_MS = 6_000;

/** What the shared link opens: the way and the time, and no phone number. `bare` is the map alone, for the app. */
export function PublicTracker({ initial, token, bare = false }: { initial: DeliveryTrack; token: string; bare?: boolean }) {
  const { data: t } = useLive(initial, `/api/track/${encodeURIComponent(token)}`, (d) => (isLiveDelivery(d.status) ? POLL_MS : null));
  const map = (className: string) => <DeliveryMap type={t.type} from={t.pickup} to={t.dropoff} mover={t.courier?.location ?? null} vehicle={t.courier?.vehicle ?? null} className={className} />;
  if (bare) return map('h-dvh');
  return (
    <div className="flex flex-col gap-4">
      <section className="card overflow-hidden" aria-live="polite">
        {isLiveDelivery(t.status) && map('h-[50vh]')}
        <div className="flex flex-col gap-3 p-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy">{deliveryHeadline(t)}</h1>
            <p className="text-muted">
              {t.shopName ? `من ${t.shopName}` : 'توصيلة داري'} · <span dir="ltr">{t.number}</span>
              {!!t.etaMinutes && <> · خلال <b className="text-navy">{minutesText(t.etaMinutes)}</b></>}
            </p>
          </div>
          {isLiveDelivery(t.status) && t.provider === 'dari' && <StageLine labels={DELIVERY_STAGE_LABEL} at={deliveryStage(t.status)} />}
        </div>
      </section>
      {t.courier && <section className="card p-5"><CourierCard courier={t.courier} /></section>}
    </div>
  );
}
