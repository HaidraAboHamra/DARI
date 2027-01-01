'use client';

import { APPAREL_SIZES, colorHex, COLORS, KIDS_SIZES, liraText, MAX_VARIANTS, parseLira, type Product, type ProductVariant, SHOE_SIZES, variantLabel } from '@dari/contracts';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { generateVariants, updateVariant } from '@/actions/retail';
import { Button } from '@/components/ui/button';
import { LiraInput } from '@/components/ui/lira-input';
import { Field, FormError, Input } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';

const PRESETS = [
  { label: 'ملابس', sizes: APPAREL_SIZES },
  { label: 'أحذية', sizes: SHOE_SIZES },
  { label: 'أطفال', sizes: KIDS_SIZES },
] as const;

function Toggle({ on, onClick, children, swatch }: { on: boolean; onClick: () => void; children: React.ReactNode; swatch?: string | null }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition ${on ? 'bg-navy text-ivory' : 'bg-white text-navy ring-1 ring-sand hover:ring-gold'}`}
    >
      {swatch && <i className="size-4 rounded-full ring-1 ring-black/15" style={{ background: swatch }} aria-hidden="true" />}
      {children}
    </button>
  );
}

/**
 * Sizes × colours of one product (apparel, shoes). Tap the sizes and colours that exist,
 * and Dari creates one sellable item per pair, each with its own stock and shelf barcode.
 */
export function VariantsPanel({ businessId, product }: { businessId: string; product: Product }) {
  const existing = product.variants;
  const [sizes, setSizes] = useState<string[]>(() => [...new Set(existing.map((v) => v.size).filter((s): s is string => !!s))]);
  const [colors, setColors] = useState<string[]>(() => [...new Set(existing.map((v) => v.color).filter((c): c is string => !!c))]);
  const [preset, setPreset] = useState<number>(() => (existing.some((v) => v.size && (SHOE_SIZES as readonly string[]).includes(v.size)) ? 1 : 0));
  const [custom, setCustom] = useState({ size: '', color: '' });
  const [price, setPrice] = useState<number | null>(product.price);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const toggle = (list: string[], set: (v: string[]) => void, value: string) => set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  const pairs = Math.max(1, sizes.length) * Math.max(1, colors.length);
  const fresh = (sizes.length || colors.length ? pairs : 0) - existing.filter((v) => (!v.size || sizes.includes(v.size)) && (!v.color || colors.includes(v.color))).length;
  const shownSizes = [...new Set([...PRESETS[preset]!.sizes, ...sizes])];
  const shownColors = [...new Set([...COLORS.map((c) => c.name), ...colors])];

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await generateVariants(businessId, product.id, { sizes, colors, price: price || undefined, barcodes: true });
      if (r.error) setError(r.error);
    });

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-ivory/60 p-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-navy">المقاسات</span>
          {PRESETS.map((p, i) => (
            <button key={p.label} type="button" onClick={() => setPreset(i)} className={`min-h-9 rounded-full px-3 text-xs font-semibold ${preset === i ? 'bg-gold text-navy' : 'text-muted hover:text-navy'}`}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {shownSizes.map((s) => <Toggle key={s} on={sizes.includes(s)} onClick={() => toggle(sizes, setSizes, s)}>{s}</Toggle>)}
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const v = custom.size.trim();
              if (v && !sizes.includes(v)) setSizes([...sizes, v]);
              setCustom({ ...custom, size: '' });
            }}
          >
            <Input aria-label="مقاس آخر" placeholder="مقاس آخر" maxLength={16} value={custom.size} onChange={(e) => setCustom({ ...custom, size: e.target.value })} className="!h-10 w-28" />
          </form>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-bold text-navy">الألوان</span>
        <div className="flex flex-wrap gap-2">
          {shownColors.map((c) => <Toggle key={c} on={colors.includes(c)} swatch={colorHex(c) ?? '#ddd'} onClick={() => toggle(colors, setColors, c)}>{c}</Toggle>)}
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const v = custom.color.trim();
              if (v && !colors.includes(v)) setColors([...colors, v]);
              setCustom({ ...custom, color: '' });
            }}
          >
            <Input aria-label="لون آخر" placeholder="لون آخر" maxLength={16} value={custom.color} onChange={(e) => setCustom({ ...custom, color: e.target.value })} className="!h-10 w-28" />
          </form>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Field label="سعر الخيارات الجديدة (ل.س)">
          <LiraInput value={price} onChange={setPrice} className="w-40" />
        </Field>
        <Button type="button" onClick={submit} disabled={pending || fresh <= 0 || pairs > MAX_VARIANTS}>
          {pending ? '…' : fresh > 0 ? `أضف ${number(fresh)} خياراً` : 'لا جديد للإضافة'}
        </Button>
        <p className="text-sm text-muted">لكل خيار مخزونه وباركود يُطبع على ملصقه.</p>
      </div>
      {pairs > MAX_VARIANTS && <FormError message={`الحد ${number(MAX_VARIANTS)} خياراً للمنتج الواحد`} />}
      <FormError message={error} />

      {existing.length > 0 && <VariantTable businessId={businessId} productId={product.id} variants={existing} />}
    </div>
  );
}

function VariantTable({ businessId, productId, variants }: { businessId: string; productId: string; variants: ProductVariant[] }) {
  const [pending, start] = useTransition();
  const save = (v: ProductVariant, changes: { price?: number; isAvailable?: boolean }) => start(async () => void (await updateVariant(businessId, v.id, changes)));
  return (
    <div className={`flex flex-col gap-2 ${pending ? 'opacity-60' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-navy">الخيارات ({number(variants.length)})</span>
        <Link href={`/merchant/${businessId}/products/labels?product=${productId}`} className="inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-gold-deep ring-1 ring-sand hover:ring-gold">
          طباعة ملصقات الباركود
        </Link>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {variants.map((v) => (
          <li key={v.id} className="flex items-center gap-3 rounded-xl bg-white p-2.5 ring-1 ring-sand">
            <i className="size-5 shrink-0 rounded-full ring-1 ring-black/15" style={{ background: colorHex(v.color) ?? '#eee' }} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-navy">{variantLabel(v)}</span>
              <span className="block text-xs text-muted">{v.stock === null ? 'مخزون غير محدود' : `المخزون ${number(v.stock)}`}</span>
            </span>
            <input
              aria-label={`سعر ${variantLabel(v)}`}
              defaultValue={liraText(v.price)}
              inputMode="decimal"
              className="h-10 w-24 rounded-xl border border-sand px-2 text-sm"
              onBlur={(e) => {
                const price = parseLira(e.target.value);
                if (price && price !== v.price) save(v, { price });
              }}
              title={money(v.price)}
            />
            <button
              type="button"
              aria-pressed={v.isAvailable}
              onClick={() => save(v, { isAvailable: !v.isAvailable })}
              className={`inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold ${v.isAvailable ? 'bg-success/10 text-success' : 'bg-sand text-muted'}`}
            >
              {v.isAvailable ? 'متوفر' : 'نفد'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
