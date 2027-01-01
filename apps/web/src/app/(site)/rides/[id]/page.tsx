import { type Ride, VEHICLE_LABEL } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { RideTracker } from '@/components/rides/tracker';
import { PageHeader } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { requireUser } from '@/lib/guards';
import { supportPhone } from '@/lib/support';

export const metadata: Metadata = { title: 'مشوارك' };

export default async function RidePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/rides/${id}`);
  const [ride, phone] = await Promise.all([apiOrNull<Ride>(`/rides/${encodeURIComponent(id)}`), supportPhone()]);
  if (!ride) notFound();
  // `rider` is there only for the one who drives: their screen is another.
  if (ride.rider) redirect('/drive');
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader title={VEHICLE_LABEL[ride.vehicleType]} subtitle={`طلبته ${timeAgo(ride.createdAt)}`} />
      <RideTracker initial={ride} supportPhone={phone} />
    </div>
  );
}
