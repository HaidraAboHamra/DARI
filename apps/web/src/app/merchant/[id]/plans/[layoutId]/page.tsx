import type { VenueLayout } from '@dari/contracts';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiOrNull } from '@/lib/api';
import { PlanEditor } from './editor';

export default async function PlanEditorPage({ params }: { params: Promise<{ id: string; layoutId: string }> }) {
  const { id, layoutId } = await params;
  const plan = await apiOrNull<VenueLayout>(`/merchant/businesses/${id}/layouts/${layoutId}`);
  if (!plan) notFound();
  return (
    <div className="flex flex-col gap-4">
      <Link href={`/merchant/${id}/plans`} className="text-sm text-gold-deep">‹ المخططات</Link>
      <PlanEditor businessId={id} layoutId={plan.id} initial={{ name: plan.name, kind: plan.kind, layout: plan.layout }} />
    </div>
  );
}
