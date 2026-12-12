'use client';

import { colorHex, type Product, type ProductVariant, sameVariant, variantAxes, variantLabel } from '@dari/contracts';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { money } from '@/lib/format';

/**
 * Pick a colour then a size (clothes, shoes). Pairs that are sold out are greyed, not hidden,
 * so the buyer sees the range; the price follows the chosen pair.
 */
export function VariantDialog({ product, onClose, onAdd }: { product: Product; onClose: () => void; onAdd: (variant: ProductVariant, quantity: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { sizes, colors } = variantAxes(product.variants);
  const sellable = (v: ProductVariant) => v.isAvailable && v.stock !== 0;
  const firstGood = product.variants.find(sellable);
  const [color, setColor] = useState<string | null>(firstGood?.color ?? colors[0] ?? null);
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0]! : null);
  const [quantity, setQuantity] = useState(1);
  useEffect(() => ref.current?.showModal(), []);

  const find = (c: string | null, s: string | null) => product.variants.find((v) => sameVariant(v, { color: colors.length ? c : null, size: sizes.length ? s : null }));
  const chosen = find(color, size);
  const ready = !!chosen && sellable(chosen);
  const maxQty = chosen?.stock ?? 20;

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(92vw,30rem)] rounded-3xl p-0 backdrop:bg-navy/60" aria-label={product.name}>
      <form method="dialog" className="flex max-h-[85vh] flex-col">
        {product.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.imageUrl} alt="" className="h-48 w-full object-cover" />
        )}
        <div className="flex flex-col gap-5 overflow-y-auto p-5">
          <div>
            <h3 className="font-display text-xl font-bold text-navy">{product.name}</h3>
            {product.description && <p className="mt-1 text-sm text-muted">{product.description}</p>}
          </div>

          {colors.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-semibold text-navy">اللون{color && <span className="font-normal text-muted"> · {color}</span>}</legend>
              <div className="flex flex-wrap gap-3">
                {colors.map((c) => {
                  const any = product.variants.some((v) => v.color === c && sellable(v));
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-pressed={color === c}
                      aria-label={any ? c : `${c} (نفد)`}
                      title={c}
                      className={`grid size-11 place-items-center rounded-full ring-2 ring-offset-2 transition ${color === c ? 'ring-gold' : 'ring-transparent'} ${any ? '' : 'opacity-35'}`}
                    >
                      <i className="size-9 rounded-full ring-1 ring-black/15" style={{ background: colorHex(c) ?? '#ddd' }} />
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {sizes.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-semibold text-navy">المقاس</legend>
              <div className="flex flex-wrap gap-2">
                {sizes.map((s) => {
                  const v = find(color, s);
                  const ok = !!v && sellable(v);
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={!ok}
                      onClick={() => setSize(s)}
                      aria-pressed={size === s}
                      className={`min-h-11 min-w-12 rounded-xl px-3 font-semibold ring-1 transition disabled:cursor-not-allowed disabled:text-muted disabled:line-through disabled:opacity-50 ${size === s ? 'bg-navy text-ivory ring-navy' : 'bg-white text-navy ring-sand hover:ring-gold'}`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {chosen && chosen.stock !== null && chosen.stock > 0 && chosen.stock <= 3 && <p className="text-sm font-semibold text-danger">بقي {chosen.stock} فقط</p>}
        </div>
        <div className="flex items-center gap-3 border-t border-sand p-4">
          <div className="flex items-center gap-2" aria-label="الكمية">
            <button type="button" className="grid size-10 place-items-center rounded-full ring-1 ring-sand" onClick={() => setQuantity(Math.max(1, quantity - 1))} aria-label="أنقص">−</button>
            <span className="w-6 text-center font-semibold">{quantity}</span>
            <button type="button" className="grid size-10 place-items-center rounded-full ring-1 ring-sand" onClick={() => setQuantity(Math.min(maxQty, quantity + 1))} aria-label="زِد">+</button>
          </div>
          <Button type="button" className="flex-1" disabled={!ready} onClick={() => chosen && onAdd(chosen, quantity)}>
            {ready ? `أضف ${variantLabel(chosen)} · ${money(chosen.price * quantity)}` : sizes.length && !size ? 'اختر المقاس' : 'غير متوفر'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
