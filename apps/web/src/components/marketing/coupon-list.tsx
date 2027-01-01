import type { Coupon } from '@dari/contracts';
import { Badge } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { couponText, money, number } from '@/lib/format';

export function CouponList({ coupons, toggle }: { coupons: Coupon[]; toggle(id: string, isActive: boolean): Promise<void> }) {
  if (!coupons.length) return null;
  return (
    <ul className="card mb-4 divide-y divide-sand/70">
      {coupons.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-3 p-4">
          <span className="rounded-full bg-navy px-3 py-1 font-mono font-bold text-champagne" dir="ltr">{c.code}</span>
          <div className="min-w-44 flex-1">
            <p className="font-semibold text-navy">{c.title}</p>
            <p className="text-sm text-muted">{[couponText(c), c.minOrder > 0 && `للطلبات من ${money(c.minOrder)}`, c.firstOrder && 'للطلب الأول', c.perUser && `لكل زبون: ${number(c.perUser)}`].filter(Boolean).join(' · ')}</p>
          </div>
          <span className="text-sm text-muted">{c.usedCount ? `استُخدم ${number(c.usedCount)}` : 'لم يُستخدم بعد'}{c.maxUses ? `، والحد ${number(c.maxUses)}` : ''}</span>
          <Badge tone={c.isActive ? 'success' : 'neutral'}>{c.isActive ? 'فعّال' : 'متوقف'}</Badge>
          <form action={toggle.bind(null, c.id, !c.isActive)}><SubmitButton size="sm" variant="ghost">{c.isActive ? 'إيقاف' : 'تفعيل'}</SubmitButton></form>
        </li>
      ))}
    </ul>
  );
}
