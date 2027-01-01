import { directionsUrl, type Place } from '@dari/contracts';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/ui/button';
import { PhoneIcon, PinIcon } from '@/components/ui/icons';

/** A place on the way: who is there, how to call them, and the road to it. */
export function Stop({ title, name, place, phone = null, done, children }: { title: string; name?: string; place: Pick<Place, 'text' | 'location'>; phone?: string | null; done: boolean; children?: ReactNode }) {
  return (
    <section className={`flex flex-col gap-2 border-s-4 ps-3 ${done ? 'border-sand opacity-60' : 'border-gold'}`}>
      <p className="text-sm text-muted">{title}</p>
      {name && <p className="font-bold text-navy">{name}</p>}
      <p className={name ? 'text-sm' : 'font-bold text-navy'}>{place.text}</p>
      {!done && (
        <div className="flex flex-wrap gap-2">
          {phone && <a href={`tel:${phone}`} className={buttonClass('secondary', 'sm')}><PhoneIcon className="size-4" /> اتصال</a>}
          {place.location && <a href={directionsUrl(place.location)} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')}><PinIcon className="size-4" /> الطريق</a>}
        </div>
      )}
      {children}
    </section>
  );
}
