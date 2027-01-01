'use client';

import { type LoyaltyOverview, POINT_KIND_LABEL, pointsValue } from '@dari/contracts';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { joinPlus, redeemPoints, setPlusRenewal } from '@/actions/loyalty';
import { Button } from '@/components/ui/button';
import { CheckIcon } from '@/components/ui/icons';
import { EmptyState, FormError, SectionHeader } from '@/components/ui/primitives';
import { dayName, money, number, timeAgo } from '@/lib/format';
import type { Outcome } from '@/lib/outcome';
import { requestKey } from '@/lib/request-key';

export function Rewards({ initial }: { initial: LoyaltyOverview }) {
  const [o, setOverview] = useState(initial);
  const [renew, setRenew] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { points, plus } = o.settings;
  const run = (work: () => Promise<Outcome<LoyaltyOverview>>) =>
    start(async () => {
      const out = await work();
      setError(out.error ?? null);
      if (out.data) setOverview(out.data);
    });

  if (!points.enabled && !plus.enabled && !o.plus.until && !o.history.length) {
    return <EmptyState title="النقاط والاشتراك لم يبدآ بعد" hint="نعلمك هنا عند انطلاقهما." />;
  }
  const benefits = [
    `توصيل مجاني ${plus.freeFrom > 0 ? `للطلبات من ${money(plus.freeFrom)}` : 'لكل طلب'}`,
    `نغطي حتى ${money(plus.maxPerOrder)} من كل توصيلة`,
    ...(points.enabled && plus.pointsTimes > 1 ? [`نقاطك مضروبة في ${number(plus.pointsTimes)}`] : []),
  ];
  return (
    <div className="flex flex-col gap-5">
      <FormError message={error} />

      {(points.enabled || o.points > 0) && (
        <section className="card flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-muted">نقاطك</p>
              <p className="font-display text-4xl font-bold text-navy">{number(o.points)}</p>
            </div>
            <p className="text-sm text-muted">تساوي <b className="text-navy">{money(o.value)}</b></p>
          </div>
          {points.enabled && (
            <>
              <p className="text-sm text-muted">نقطة عن كل {money(points.earnEvery)} في طلباتك وتوصيلاتك ومشاويرك بعد اكتمالها.</p>
              {o.points >= points.minRedeem ? (
                <Button type="button" disabled={pending} onClick={() => confirm(`تحويل ${number(o.points)} نقطة إلى ${money(pointsValue(o.points, o.settings))} في محفظتك؟`) && run(() => redeemPoints(o.points, requestKey()))}>
                  حوّلها إلى رصيد في المحفظة
                </Button>
              ) : (
                <p className="rounded-2xl bg-ivory px-4 py-3 text-sm">تحوّلها إلى رصيد عند {number(points.minRedeem)} نقطة. بقي {number(points.minRedeem - o.points)}.</p>
              )}
            </>
          )}
        </section>
      )}

      {(plus.enabled || o.plus.until) && (
        <section className="night-panel flex flex-col gap-4 rounded-[var(--radius-card)] bg-navy p-5 text-ivory">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold text-champagne">داري بلس</h2>
            {o.plus.until && <span className="rounded-full border border-champagne/60 px-3 py-0.5 text-sm font-semibold text-champagne">مشترك</span>}
          </div>
          <ul className="flex flex-col gap-2">
            {benefits.map((b) => <li key={b} className="flex items-center gap-2"><CheckIcon className="size-5 shrink-0 text-champagne" /> {b}</li>)}
          </ul>
          {o.plus.until ? (
            <>
              <p className="text-sm text-ivory/80">مستمر حتى {dayName(o.plus.until)}.{o.plus.saved > 0 && ` وفّرت حتى الآن ${money(o.plus.saved)}.`}</p>
              <label className="flex min-h-11 items-center gap-3 font-semibold">
                <input type="checkbox" checked={o.plus.autoRenew} disabled={pending} onChange={(e) => run(() => setPlusRenewal(e.target.checked))} className="size-5 accent-[#C9A24B]" /> يتجدد تلقائياً من محفظتي
              </label>
            </>
          ) : (
            <>
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" checked={renew} onChange={(e) => setRenew(e.target.checked)} className="size-5 accent-[#C9A24B]" /> جدّده تلقائياً من محفظتي
              </label>
              {o.walletBalance < plus.price ? (
                <p className="text-sm text-ivory/80">رصيدك {money(o.walletBalance)}. <Link href="/wallet" className="font-semibold text-champagne underline">اشحن محفظتك</Link> لتشترك.</p>
              ) : null}
              <Button type="button" size="lg" disabled={pending || o.walletBalance < plus.price} onClick={() => confirm(`الاشتراك بـ ${money(plus.price)} من محفظتك؟`) && run(() => joinPlus(renew, requestKey()))}>
                اشترك: {money(plus.price)} لـ {number(plus.days)} يوماً
              </Button>
            </>
          )}
        </section>
      )}

      {o.history.length > 0 && (
        <section>
          <SectionHeader title="حركة النقاط" />
          <ul className="card divide-y divide-sand/70">
            {o.history.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                <span>
                  <span className="block font-semibold text-navy">{POINT_KIND_LABEL[e.kind]} {e.memo && <bdi className="font-normal text-muted">{e.memo}</bdi>}</span>
                  <span className="text-muted" suppressHydrationWarning>{timeAgo(e.createdAt)}</span>
                </span>
                <b dir="ltr" className={e.points > 0 ? 'text-success' : 'text-navy'}>{e.points > 0 ? '+' : '−'}{number(Math.abs(e.points))}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
