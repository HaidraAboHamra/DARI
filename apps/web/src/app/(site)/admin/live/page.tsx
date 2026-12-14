import type { LiveOps } from '@dari/contracts';
import type { Metadata } from 'next';
import { LiveOpsBoard } from '@/components/admin/live-ops';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'مركز العمليات' };
export const dynamic = 'force-dynamic';

export default async function LiveOpsPage() {
  await requirePermission('/admin/live', 'orders.view', 'rides.view');
  const initial = await api<LiveOps>('/admin/live');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="مركز العمليات" subtitle="ما يحدث في المدينة الآن، ويتحدث كل 10 ثوانٍ" />
      <LiveOpsBoard initial={initial} />
    </div>
  );
}
