'use client';

import type { DriverHome } from '@dari/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { subscribeDriver } from '@/actions/rides';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/primitives';
import { money, percent } from '@/lib/format';
import { requestKey } from '@/lib/request-key';

/** Less commission for whoever drives a lot, paid from the wallet. */
export function DriverPlans({ plans }: { plans: DriverHome['plans'] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(requestKey);
  const buy = (p: DriverHome['plans'][number]) => {
    if (!confirm(`الاشتراك ${p.label} بـ ${money(p.price)} من محفظتك؟`)) return;
    start(async () => {
      const out = await subscribeDriver(p.id, key);
      setError(out.error ?? null);
      if (out.error !== undefined) return;
      setKey(requestKey());
      router.refresh();
    });
  };
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {plans.map((p) => (
          <li key={p.id} className="card flex items-center justify-between gap-3 p-4 sm:flex-col sm:text-center">
            <div>
              <p className="font-bold text-navy">{p.label} · {money(p.price)}</p>
              <p className="text-sm text-muted">عمولة {percent(p.commissionBps / 10_000)} فقط</p>
            </div>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => buy(p)}>اشترك</Button>
          </li>
        ))}
      </ul>
      <FormError message={error} />
    </div>
  );
}
