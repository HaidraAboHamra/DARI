'use client';

import { useState, useTransition } from 'react';
import { claimTask } from '@/actions/deliveries';
import { Button } from '@/components/ui/button';

export function ClaimButton({ taskId }: { taskId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      {error && <span role="alert" className="text-sm text-danger">{error}</span>}
      <Button type="button" size="sm" disabled={pending} onClick={() => start(async () => setError((await claimTask(taskId)).error ?? null))}>آخذها</Button>
    </div>
  );
}
