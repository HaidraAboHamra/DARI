import type { CSSProperties } from 'react';

/** A service's own colour, lifted at night (`--lift`) so it stays readable on dark surfaces. */
export const lifted = (color: string) => `color-mix(in oklab, #fff var(--lift, 0%), ${color})`;
export const tintText = (color: string): CSSProperties => ({ color: lifted(color) });
