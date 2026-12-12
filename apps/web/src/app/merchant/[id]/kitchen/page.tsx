import type { DiningFloor, KdsTicket } from '@dari/contracts';
import Link from 'next/link';
import { PaidGate } from '@/components/merchant/paid-gate';
import { EmptyState } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';
import { KitchenView } from './kitchen-view';

/** The kitchen display (KDS): one screen per station, oldest ticket first, bump when it is ready. */
export default async function KitchenPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ station?: string }> }) {
  const [{ id }, { station }] = await Promise.all([params, searchParams]);
  let floor: DiningFloor;
  try {
    floor = await api<DiningFloor>(`/merchant/businesses/${id}/dining/floor`);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'PLAN_FEATURE') return <PaidGate businessId={id} title="شاشة المطبخ ضمن خدمة الصالة والمطبخ" hint="كل محطة ترى طلباتها فور إرسالها من النادل أو من QR الطاولة." />;
    if (err instanceof ApiError && err.status === 403) return <EmptyState title="هذه الشاشة لفريق المطبخ والصالة" />;
    throw err;
  }
  const stations = floor.settings.stations;
  const current = stations.some((s) => s.id === station) ? station : undefined;
  const qs = current ? `?station=${encodeURIComponent(current)}` : '';
  const kds = await api<{ active: KdsTicket[]; recent: KdsTicket[] }>(`/merchant/businesses/${id}/dining/kds${qs}`);

  return (
    <div className="flex flex-col gap-4">
      <nav className="flex flex-wrap gap-2" aria-label="المحطات">
        {[{ id: undefined, name: 'كل المحطات' }, ...stations].map((s) => (
          <Link
            key={s.id ?? 'all'}
            href={`/merchant/${id}/kitchen${s.id ? `?station=${encodeURIComponent(s.id)}` : ''}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${current === s.id ? 'bg-navy text-champagne' : 'bg-sand/60 text-navy'}`}
          >
            {s.name}
          </Link>
        ))}
      </nav>
      <KitchenView businessId={id} active={kds.active} recent={kds.recent} />
    </div>
  );
}
