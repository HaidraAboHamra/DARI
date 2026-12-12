'use client';

import { Button } from './button';

/** Prints the current page (hidden on paper). */
export function PrintButton({ label = 'طباعة' }: { label?: string }) {
  return (
    <Button type="button" variant="secondary" size="sm" className="print:hidden" onClick={() => window.print()}>
      {label}
    </Button>
  );
}
