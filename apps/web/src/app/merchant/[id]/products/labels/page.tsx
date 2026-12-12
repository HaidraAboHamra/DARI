import { colorHex, type Product, variantLabel } from '@dari/contracts';
import { notFound } from 'next/navigation';
import { Ean13 } from '@/components/merchant/barcode';
import { BackLink } from '@/components/ui/back-link';
import { PrintButton } from '@/components/ui/print-button';
import { api } from '@/lib/api';
import { money } from '@/lib/format';

export const metadata = { title: 'ملصقات الباركود' };

/** Shelf / hang-tag labels for every size and colour of a product: name, size, price, EAN-13. */
export default async function LabelsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ product?: string }> }) {
  const { id } = await params;
  const { product: productId } = await searchParams;
  const product = (await api<Product[]>(`/merchant/businesses/${id}/products`)).find((p) => p.id === productId);
  if (!product) notFound();
  const labels = product.variants.filter((v) => v.barcode);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <BackLink href={`/merchant/${id}/products`}>المنتجات</BackLink>
        <h2 className="flex-1 font-display text-xl font-bold text-navy">ملصقات «{product.name}»</h2>
        <PrintButton label="اطبع الملصقات" />
      </div>
      <p className="text-sm text-muted print:hidden">ملصق لكل مقاس ولون. الكاشير يقرأ الباركود فيضيف المقاس الصحيح مباشرة.</p>
      {labels.length === 0 ? (
        <p className="card p-6 text-center text-muted">لا باركود لخيارات هذا المنتج بعد.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-4 print:gap-2">
          {labels.map((v) => (
            <li key={v.id} className="flex break-inside-avoid flex-col gap-1 rounded-xl border border-dashed border-navy/30 bg-white p-3 text-navy print:rounded-none">
              <span className="truncate text-sm font-bold">{product.name}</span>
              <span className="flex items-center gap-1.5 text-sm">
                <i className="size-3 rounded-full ring-1 ring-black/20" style={{ background: colorHex(v.color) ?? '#fff' }} aria-hidden="true" />
                {variantLabel(v)}
              </span>
              <span className="font-display text-lg font-bold">{money(v.price)}</span>
              <Ean13 code={v.barcode!} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
