import type { LoyaltyOverview } from '@dari/contracts';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { requireUser } from '@/lib/guards';
import { Rewards } from './rewards';

export const metadata: Metadata = { title: 'نقاطي وداري بلس' };

export default async function RewardsPage() {
  await requireUser('/account/rewards');
  const overview = await api<LoyaltyOverview>('/loyalty');
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="نقاطي وداري بلس" />
      <Rewards initial={overview} />
    </div>
  );
}
