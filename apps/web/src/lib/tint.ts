import type { CSSProperties } from 'react';

/** A service's own colour, a little deeper by day and much lighter at night (globals.css), so it stays readable. */
export const lifted = (color: string) => `color-mix(in oklab, var(--shade, #000) var(--shift, 10%), ${color})`;
export const tintText = (color: string): CSSProperties => ({ color: lifted(color) });
