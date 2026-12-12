'use client';

import { useState, useTransition } from 'react';
import { writeOffLot } from '@/actions/retail';
import { Button } from '@/components/ui/button';

export function WriteOffButton({ businessId, lot }: { businessId: string; lot: { productId: string; warehouseId: string; lot: string; qty: number; name: string } }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end gap-1">
      <Button
        type="button"
        size="sm"
        variant="danger"
        disabled={pending}
        onClick={() =>
          confirm(`إتلاف دفعة ${lot.lot} من «${lot.name}»؟ تُخصم من المخزون وتُسجّل خسارة.`) &&
          start(async () => {
            const r = await writeOffLot(businessId, lot);
            setError(r.error ?? null);
          })
        }
      >
        {pending ? '…' : 'إتلاف'}
      </Button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}
