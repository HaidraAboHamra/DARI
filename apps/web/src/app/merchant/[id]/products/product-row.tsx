'use client';

import type { Product } from '@dari/contracts';
import { useState, useTransition } from 'react';
import { deleteProduct, toggleProduct } from '@/actions/merchant';
import { Badge } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';
import { ProductForm } from './product-form';
import { VariantsPanel } from './variants-panel';

export function ProductRow({ businessId, product, variants = false }: { businessId: string; product: Product; variants?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [sizes, setSizes] = useState(false);
  const count = product.variants.length;
  const prices = product.variants.map((v) => v.price);
  const [pending, start] = useTransition();
  if (editing) {
    return (
      <li className="p-4">
        <ProductForm businessId={businessId} product={product} onDone={() => setEditing(false)} />
        <button type="button" className="mt-2 text-sm text-muted" onClick={() => setEditing(false)}>إلغاء</button>
      </li>
    );
  }
  return (
    <li className={`flex flex-wrap items-center gap-3 p-4 ${pending ? 'opacity-50' : ''}`}>
      <div className="min-w-48 flex-1">
        <p className="font-semibold text-navy">{product.name}</p>
        <p className="text-sm text-muted">
          {product.section ?? '—'}
          {count > 0 && `، ${number(count)} مقاس/لون`}
        </p>
      </div>
      <span className="font-semibold">
        {count && Math.min(...prices) !== Math.max(...prices) ? `${money(Math.min(...prices))} – ${money(Math.max(...prices))}` : money(count ? prices[0]! : product.price)}
        {product.compareAt !== null && <s className="block text-sm font-normal text-muted">{money(product.compareAt)}</s>}
      </span>
      {(variants || count > 0) && !product.options.length && (
        <button
          type="button"
          aria-expanded={sizes}
          onClick={() => setSizes(!sizes)}
          className={`inline-flex min-h-9 items-center rounded-full px-3 text-sm font-semibold ring-1 ${sizes ? 'bg-navy text-ivory ring-navy' : 'text-navy ring-sand hover:ring-gold'}`}
        >
          {count ? 'المقاسات والألوان' : '+ مقاسات وألوان'}
        </button>
      )}
      {!count && product.stock !== null && <Badge tone={product.stock === 0 ? 'danger' : product.stock < 10 ? 'gold' : 'neutral'}>مخزون {product.stock}</Badge>}
      <button
        type="button"
        onClick={() => start(() => toggleProduct(businessId, product.id, !product.isAvailable))}
        aria-pressed={product.isAvailable}
        title="اضغط للتبديل"
        className={`inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold ${product.isAvailable ? 'bg-success/10 text-success' : 'bg-sand text-muted'}`}
      >
        {product.isAvailable ? 'متوفر' : 'غير متوفر'}
      </button>
      <button type="button" className="inline-flex min-h-9 items-center rounded-full px-3 text-sm font-semibold text-gold-deep ring-1 ring-sand hover:ring-gold" onClick={() => setEditing(true)}>تعديل</button>
      <button
        type="button"
        className="inline-flex min-h-9 items-center rounded-full px-3 text-sm text-danger hover:bg-danger/10"
        onClick={() => confirm(`حذف «${product.name}»؟`) && start(() => deleteProduct(businessId, product.id))}
      >
        حذف
      </button>
      {sizes && (
        <div className="basis-full">
          <VariantsPanel businessId={businessId} product={product} />
        </div>
      )}
    </li>
  );
}
