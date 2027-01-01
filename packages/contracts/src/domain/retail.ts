/**
 * Retail packs (docs/RETAIL.md): EAN-13 and in-store barcodes, scale labels (supermarkets),
 * size × colour variants (apparel, shoes) and expiry buckets (pharmacies).
 * Pure functions, shared by the API, the web console and the offline cashier.
 */
import type { Product, ProductVariant } from '../types';
import { roundQty, type StockUnit } from './inventory';

// ── EAN-13 ───────────────────────────────────────────────────────────────────
/** GS1 check digit of the first 12 digits. */
export function ean13CheckDigit(data12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(data12[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

export function isValidEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code) === Number(code[12]);
}

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** The 95 modules of an EAN-13 symbol ('1' = bar), for drawing labels. */
export function ean13Modules(code: string): string {
  if (!isValidEan13(code)) throw new Error('INVALID_EAN13');
  const d = [...code].map(Number);
  const parity = PARITY[d[0]!]!;
  let out = '101';
  for (let i = 1; i <= 6; i++) out += (parity[i - 1] === 'L' ? L : G)[d[i]!];
  out += '01010';
  for (let i = 7; i <= 12; i++) out += R[d[i]!];
  return out + '101';
}

// ── In-store numbers ─────────────────────────────────────────────────────────
/**
 * GS1 keeps prefixes 20–29 for use inside one shop. Dari prints its own labels (variants,
 * unlabelled goods) under 20 and leaves 21–29 to the scale.
 */
export const INTERNAL_PREFIX = '20';
export const SCALE_PREFIX_CHOICES = ['21', '22', '23', '24', '25', '26', '27', '28', '29'] as const;

/** «20» + 10 digits + check digit. */
export function internalBarcode(n: number): string {
  const data = INTERNAL_PREFIX + String(Math.floor(n) % 1e10).padStart(10, '0');
  return data + ean13CheckDigit(data);
}

// ── Scale labels ─────────────────────────────────────────────────────────────
export const SCALE_MODES = ['weight', 'price'] as const;
export type ScaleMode = (typeof SCALE_MODES)[number];
export const SCALE_MODE_LABEL: Readonly<Record<ScaleMode, string>> = { weight: 'الوزن بالغرام', price: 'السعر' };
/** What the five digits on a price label count: hundredths of a lira, tenths, lira, or tens of lira. */
export const SCALE_PRICE_FACTORS = [1, 10, 100, 1000] as const;
export type ScalePriceFactor = (typeof SCALE_PRICE_FACTORS)[number];
export const SCALE_PRICE_FACTOR_LABEL: Readonly<Record<ScalePriceFactor, string>> = { 1: 'بأجزاء المئة من الليرة', 10: 'بأعشار الليرة', 100: 'بالليرة', 1000: 'بعشرات الليرات' };

export interface ScaleSettings {
  enabled: boolean;
  /** Two-digit prefixes the scale prints (21–29). */
  prefixes: string[];
  /** Digits of the item code (PLU) after the prefix; the value takes the rest of the 12 data digits. */
  pluLength: 4 | 5 | 6;
  mode: ScaleMode;
  /** Price mode: the printed value × factor = stored lira units. */
  priceFactor: ScalePriceFactor;
}

export const DEFAULT_SCALE: ScaleSettings = { enabled: false, prefixes: ['21', '22'], pluLength: 5, mode: 'weight', priceFactor: 1 };

export type ScaleRead = { plu: number; kind: 'weight'; grams: number } | { plu: number; kind: 'price'; amount: number };

/** Reads a scale label: `PP` + PLU + value + check. Null when it is not one (or the check digit is wrong). */
export function readScaleBarcode(code: string, s: ScaleSettings): ScaleRead | null {
  const c = code.trim();
  if (!s.enabled || !isValidEan13(c) || !s.prefixes.includes(c.slice(0, 2))) return null;
  const plu = Number(c.slice(2, 2 + s.pluLength));
  const value = Number(c.slice(2 + s.pluLength, 12));
  if (!value) return null;
  return s.mode === 'weight' ? { plu, kind: 'weight', grams: value } : { plu, kind: 'price', amount: value * s.priceFactor };
}

/** Builds a scale label (tests, shelf demos). */
export function buildScaleBarcode(prefix: string, plu: number, value: number, s: Pick<ScaleSettings, 'pluLength'>): string {
  const width = 10 - s.pluLength;
  const data = prefix + String(plu).padStart(s.pluLength, '0') + String(Math.round(value)).padStart(width, '0');
  if (data.length !== 12) throw new Error('VALUE_TOO_LONG');
  return data + ean13CheckDigit(data);
}

/** Quantity a scale label puts in the cart, in the item's own unit. */
export function scaleQty(read: ScaleRead, unitPrice: number, unit: StockUnit): number {
  if (read.kind === 'weight') return roundQty(unit === 'g' ? read.grams : read.grams / 1000);
  return unitPrice > 0 ? roundQty(read.amount / unitPrice) : 0;
}

// ── Size × colour variants ───────────────────────────────────────────────────
export const APPAREL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] as const;
export const SHOE_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'] as const;
export const KIDS_SIZES = ['2', '4', '6', '8', '10', '12', '14'] as const;
export const COLORS: readonly { name: string; hex: string }[] = [
  { name: 'أسود', hex: '#1B1B1B' },
  { name: 'أبيض', hex: '#FFFFFF' },
  { name: 'رمادي', hex: '#8C8C8C' },
  { name: 'كحلي', hex: '#1F2A4D' },
  { name: 'أزرق', hex: '#2F6FD0' },
  { name: 'أحمر', hex: '#C0392B' },
  { name: 'أخضر', hex: '#2E7D4F' },
  { name: 'بيج', hex: '#D9C3A0' },
  { name: 'بني', hex: '#6D4C35' },
  { name: 'وردي', hex: '#E58FB0' },
  { name: 'أصفر', hex: '#E8C33A' },
  { name: 'زيتي', hex: '#6B6B3A' },
];
export const MAX_VARIANTS = 150;

export interface VariantAttrs {
  size: string | null;
  color: string | null;
}

export function colorHex(name: string | null): string | null {
  return COLORS.find((c) => c.name === name)?.hex ?? null;
}

/** «أحمر / M». */
export function variantLabel(v: VariantAttrs): string {
  return [v.color, v.size].filter(Boolean).join(' / ');
}

export function variantName(parentName: string, v: VariantAttrs): string {
  return `${parentName} · ${variantLabel(v)}`;
}

/** Every size × colour pair (an empty axis is left out). */
export function variantMatrix(sizes: readonly string[], colors: readonly string[]): VariantAttrs[] {
  const ss = sizes.length ? sizes : [null];
  const cs = colors.length ? colors : [null];
  return cs.flatMap((color) => ss.map((size) => ({ size, color })));
}

export const sameVariant = (a: VariantAttrs, b: VariantAttrs): boolean => (a.size ?? null) === (b.size ?? null) && (a.color ?? null) === (b.color ?? null);

// ── Expiry (pharmacies, food) ────────────────────────────────────────────────
export const EXPIRY_BUCKETS = ['expired', 'month', 'quarter', 'later'] as const;
export type ExpiryBucket = (typeof EXPIRY_BUCKETS)[number];
export const EXPIRY_BUCKET_LABEL: Readonly<Record<ExpiryBucket, string>> = {
  expired: 'منتهية الصلاحية',
  month: 'تنتهي خلال 30 يوماً',
  quarter: 'تنتهي خلال 90 يوماً',
  later: 'بعد ذلك',
};

export function expiryBucket(daysLeft: number | null): ExpiryBucket {
  if (daysLeft === null) return 'later';
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= 30) return 'month';
  if (daysLeft <= 90) return 'quarter';
  return 'later';
}

export function daysUntil(isoDate: string, today: string): number {
  return Math.round((Date.parse(isoDate) - Date.parse(today)) / 86_400_000);
}

/** «يوم واحد / يومان / ٥ أيام / ١٢ يوماً» — Arabic counted noun for a day count (`fmt` localises the digits). */
export function arabicDays(n: number, fmt: (n: number) => string = String): string {
  const a = Math.abs(n);
  if (a === 1) return 'يوم واحد';
  if (a === 2) return 'يومان';
  if (a >= 3 && a <= 10) return `${fmt(a)} أيام`;
  return `${fmt(a)} يوماً`;
}

/** A child as a sellable product for the cart (named «القميص · أحمر / M», the parent's photo when it has none). */
export function variantProduct(parent: Product, v: ProductVariant): Product {
  return { ...parent, id: v.id, name: variantName(parent.name, v), price: v.price, stock: v.stock, isAvailable: v.isAvailable, options: [], parentId: parent.id, variant: { size: v.size, color: v.color }, variants: [] };
}

/** The distinct sizes and colours of a parent, in their own order. */
export function variantAxes(variants: readonly VariantAttrs[]): { sizes: string[]; colors: string[] } {
  const sizes = [...new Set(variants.map((v) => v.size).filter((x): x is string => !!x))];
  const colors = [...new Set(variants.map((v) => v.color).filter((x): x is string => !!x))];
  return { sizes, colors };
}

/** The menu as buyable products: plain ones as they are, a parent replaced by its sizes (reorder, lookups by id). */
export function flattenMenu(menu: readonly Product[]): Product[] {
  return menu.flatMap((p) => (p.variants.length ? p.variants.filter((v) => v.isAvailable).map((v) => variantProduct(p, v)) : [p]));
}
