import type { BusinessDetail } from '@dari/contracts';
import Link from 'next/link';
import { number } from '@/lib/format';

interface Step {
  done: boolean;
  title: string;
  hint: string;
  href: string;
}

/**
 * "Start here" for a new shop: the five things that make a listing sell, in order,
 * each one a tap away. Disappears once everything is done.
 */
export function GettingStarted({ business, products, orders }: { business: BusinessDetail; products: number; orders: number }) {
  const base = `/merchant/${business.id}`;
  const steps: Step[] = [
    { done: !!business.logoUrl && !!business.coverUrl, title: 'أضف الشعار وصورة الغلاف', hint: 'الزبون يختار بعينه أولاً.', href: '#settings' },
    { done: !!business.description && !!business.phone, title: 'اكتب وصفاً قصيراً ورقم هاتف', hint: 'جملة واحدة عمّا تقدمه تكفي.', href: '#settings' },
    { done: !!business.location, title: 'حدّد موقعك على الخريطة', hint: 'ليظهر نشاطك في «قريب مني» وتُحسب أجرة التوصيل.', href: '#settings' },
    { done: products >= 3, title: 'أضف ٣ منتجات على الأقل', hint: products ? `لديك ${number(products)} الآن.` : 'بالاسم والسعر والصورة.', href: `${base}/products` },
    { done: orders > 0, title: 'استقبل أول طلب', hint: 'شارك رابط صفحتك العامة على واتساب وفيسبوك.', href: `/b/${business.slug}` },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (left === 0) return null;
  const doneCount = steps.length - left;

  return (
    <section aria-labelledby="start-here" className="card flex flex-col gap-4 border-s-4 border-gold p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="start-here" className="font-display text-xl font-bold text-navy">ابدأ من هنا</h2>
          <p className="text-sm text-muted">بقيت {number(left)} خطوات ليصبح نشاطك جاهزاً للبيع.</p>
        </div>
        <span className="text-sm font-semibold text-navy">{number(doneCount)} / {number(steps.length)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-sand" aria-hidden="true">
        <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="flex flex-col gap-1">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Link href={s.href} className={`flex min-h-12 items-center gap-3 rounded-xl px-2 py-2 hover:bg-sand/40 ${s.done ? 'opacity-60' : ''}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${s.done ? 'bg-success text-white' : 'bg-navy text-ivory'}`} aria-hidden="true">
                {s.done ? '✓' : number(i + 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block font-semibold text-navy ${s.done ? 'line-through' : ''}`}>{s.title}</span>
                {!s.done && <span className="block text-sm text-muted">{s.hint}</span>}
              </span>
              {!s.done && <span aria-hidden="true" className="text-gold-deep">‹</span>}
              <span className="sr-only">{s.done ? '(تم)' : '(لم يتم بعد)'}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
