'use client';

import { liraText, parseLira } from '@dari/contracts';
import { type ComponentProps, useState } from 'react';
import { Input } from './primitives';

/** A field typed in new lira whose value the form keeps in stored units (see contracts/domain/lira). */
export function LiraInput({ value, onChange, plain, ...props }: Omit<ComponentProps<'input'>, 'value' | 'onChange'> & { value: number | null; onChange: (units: number | null) => void; plain?: boolean }) {
  const [text, setText] = useState(liraText(value));
  const shared = {
    ...props,
    inputMode: 'decimal' as const,
    // What is being typed («12.») stays as typed while it still means the same amount.
    value: parseLira(text) === value ? text : liraText(value),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setText(e.target.value);
      onChange(parseLira(e.target.value));
    },
  };
  return plain ? <input {...shared} /> : <Input {...shared} />;
}
