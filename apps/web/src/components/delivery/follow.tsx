'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { clock, minutesText } from '@/lib/format';

/** «خلال ٩ دقائق», and the time on the clock once the page runs in the reader's browser. */
export function Eta({ minutes }: { minutes: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [minutes]);
  return (
    <p className="text-muted">
      يصل خلال <b className="text-lg text-navy">{minutesText(minutes)}</b>
      {now !== null && <> · نحو {clock(now + minutes * 60_000)}</>}
    </p>
  );
}

/** Hands a page of this site to someone else. */
export function ShareLink({ path, title, label }: { path: string; title: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.origin + path;
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the person closed the sheet */
    }
  };
  return (
    <Button type="button" variant="ghost" size="sm" onClick={() => void share()}>
      {copied ? 'نُسخ الرابط' : label}
    </Button>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange(stars: number): void }) {
  return (
    <div className="flex justify-center gap-1" role="radiogroup" aria-label="التقييم">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} من 5`} onClick={() => onChange(n)} className={`grid size-12 place-items-center text-3xl ${n <= value ? 'text-gold' : 'text-sand'}`}>
          ★
        </button>
      ))}
    </div>
  );
}

export function RatingCard({ title, onRate, pending }: { title: string; onRate(stars: number, comment: string): void; pending: boolean }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  return (
    <section className="card flex flex-col items-center gap-3 p-5 text-center">
      <h2 className="text-lg font-bold text-navy">{title}</h2>
      <StarPicker value={stars} onChange={setStars} />
      {stars > 0 && (
        <>
          <Input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={300} placeholder="تعليق (اختياري)" aria-label="تعليق" />
          <Button type="button" disabled={pending} onClick={() => onRate(stars, comment)}>أرسل التقييم</Button>
        </>
      )}
    </section>
  );
}
