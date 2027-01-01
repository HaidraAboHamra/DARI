import { isRideActive, type Ride, RIDE_STATUS_LABEL, VEHICLE_LABEL } from '@dari/contracts';
import Link from 'next/link';
import { Badge } from '@/components/ui/primitives';
import { dayAndClock, money, timeAgo } from '@/lib/format';

/** A person's trips: booked ones by their time, the others by when they were asked for. */
export function RideList({ rides }: { rides: Ride[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {rides.map((r) => (
        <li key={r.id}>
          <Link href={`/rides/${r.id}`} className="card flex flex-col gap-1.5 p-4 hover:shadow-lg">
            <span className="flex items-center justify-between gap-3">
              <span className="font-semibold text-navy">{VEHICLE_LABEL[r.vehicleType]}</span>
              <Badge tone={r.status === 'completed' ? 'success' : isRideActive(r.status) || r.status === 'scheduled' ? 'gold' : 'danger'}>{RIDE_STATUS_LABEL[r.status]}</Badge>
            </span>
            <span className="line-clamp-1 text-sm">{r.pickup.text} ← {r.dropoff.text}</span>
            <span className="text-sm text-muted">{money(r.fare)} · {r.status === 'scheduled' && r.scheduledAt ? dayAndClock(r.scheduledAt) : timeAgo(r.createdAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
