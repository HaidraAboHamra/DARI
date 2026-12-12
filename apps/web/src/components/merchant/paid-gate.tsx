import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/primitives';

/** Shown in place of a back-office page the business has not subscribed to. */
export function PaidGate({ businessId, title, hint }: { businessId: string; title: string; hint: string }) {
  return (
    <EmptyState title={title} hint={hint}>
      <ButtonLink href={`/merchant/${businessId}/plan`}>باقتي والخدمات</ButtonLink>
    </EmptyState>
  );
}
