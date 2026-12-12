'use client';

import type { LayoutTemplate } from '@dari/contracts';
import { useState, useTransition } from 'react';
import { createLayoutFromTemplate } from '@/actions/seating';

export function TemplateButton({ businessId, template, label }: { businessId: string; template: LayoutTemplate; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => setError((await createLayoutFromTemplate(businessId, template)).error ?? null))}
      className="card flex flex-col items-start gap-1 p-4 text-right hover:border-gold disabled:opacity-60"
    >
      <span className="font-semibold text-navy">{label.split(':')[0]}</span>
      <span className="text-sm text-muted">{label.split(':')[1] ?? ''}</span>
      {pending && <span className="text-xs text-gold-deep">جارٍ الإنشاء…</span>}
      {error && <span className="text-xs text-danger">{error}</span>}
    </button>
  );
}
