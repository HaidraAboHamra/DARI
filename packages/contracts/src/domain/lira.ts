/**
 * Money in Dari. Every lira amount in the database and the API is a whole number of hundredths
 * of a new Syrian lira (one hundredth = exactly one old lira, so nothing stored before 2026
 * had to change). People read and type new lira only: screens show amounts with `money()` and
 * read what was typed with `parseLira()`.
 */
export const LIRA = 100;

export const toLira = (units: number): number => units / LIRA;
export const fromLira = (lira: number): number => Math.round(lira * LIRA);

/** `٣٨٠` or `380.5` or `1,250` as a plain number; `null` when it is not one. */
export function parseNumber(text: string): number | null {
  const plain = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s٬']/g, '')
    .replace(/٫/g, '.')
    // A comma groups thousands («1,250»); one followed by one or two digits is a decimal («12,5»).
    .replace(/[,،](?=\d{3}(?:\D|$))/g, '')
    .replace(/[,،]/g, '.');
  return /^-?\d*\.?\d+$|^-?\d+\.$/.test(plain) ? Number(plain) : null;
}

/** What a person typed in new lira, in stored units. */
export function parseLira(text: string): number | null {
  const lira = parseNumber(text);
  return lira === null ? null : fromLira(lira);
}

/** How a stored amount appears inside a field that is typed in new lira. */
export const liraText = (units: number | null | undefined): string => (units === null || units === undefined ? '' : String(toLira(units)));
