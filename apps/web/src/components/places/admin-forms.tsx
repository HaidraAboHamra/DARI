'use client';

import type { AdminSuggestion, DutyDay, DutyTable, MapLayerInfo } from '@dari/contracts';
import { useState } from 'react';
import { approveSuggestion, rejectSuggestion, removePlace, saveDuty, savePlace } from '@/actions/places';
import { Button } from '@/components/ui/button';
import { Field, FormError, Select, Textarea } from '@/components/ui/primitives';
import type { EditablePlace } from '@/lib/place-form';
import { PlaceFields } from './place-fields';
import { useKeptForm } from './use-kept-form';

function Check({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-navy">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-5 accent-gold" />
      {label}
    </label>
  );
}

function Done({ message }: { message?: string | null }) {
  return message ? (
    <p role="status" className="rounded-2xl bg-success/10 px-4 py-3 text-sm font-medium text-success">
      {message}
    </p>
  ) : null;
}

/** Destructive things take two presses; nothing here pops a browser dialog. */
function ConfirmButton({ label, question, pending, ...props }: { label: string; question: string; pending: boolean; name?: string; value?: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button type="button" variant="danger" onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-danger/5 p-3">
      <p className="w-full text-sm font-semibold text-danger">{question}</p>
      <Button type="submit" variant="danger" disabled={pending} formNoValidate {...props}>
        نعم، {label}
      </Button>
      <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
        تراجع
      </Button>
    </div>
  );
}

/** Add a place, or edit one. */
export function PlaceForm({ place, layers }: { place: EditablePlace; layers: MapLayerInfo[] }) {
  const save = useKeptForm(savePlace.bind(null, place.id ?? null));
  const remove = useKeptForm(removePlace.bind(null, place.id ?? ''));
  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={save.onSubmit} className="card flex flex-col gap-5 p-5">
        <PlaceFields place={place} layers={layers} errors={save.state.fieldErrors} />
        <div className="flex flex-col">
          <Check name="published" label="ظاهر للناس على الخريطة" defaultChecked={place.status !== 'draft'} />
          <Check name="verified" label="تحققتُ من المعلومات اليوم" />
        </div>
        <FormError message={save.state.error} />
        <Done message={save.state.ok ? save.state.message : null} />
        <Button type="submit" size="lg" disabled={save.pending}>
          {save.pending ? 'نحفظ…' : 'احفظ المكان'}
        </Button>
      </form>
      {place.id && (
        <form onSubmit={remove.onSubmit} className="flex flex-col items-start gap-2">
          <FormError message={remove.state.error} />
          <ConfirmButton label="احذف المكان من الخريطة" question={`سيختفي «${place.name}» من الخريطة ومن هواتف الناس.`} pending={remove.pending} />
        </form>
      )}
    </div>
  );
}

/** Accept (after fixing anything), or refuse with a reason that reaches the sender. */
export function ReviewForms({ suggestion: s, place, layers }: { suggestion: AdminSuggestion; place: EditablePlace; layers: MapLayerInfo[] }) {
  const approve = useKeptForm(approveSuggestion.bind(null, s.id));
  const reject = useKeptForm(rejectSuggestion.bind(null, s.id));
  const busy = approve.pending || reject.pending;
  const orphan = s.kind === 'correction' && !s.place;
  return (
    <div className="flex flex-col gap-4">
      {!orphan && (
        <form onSubmit={approve.onSubmit} className="card flex flex-col gap-5 p-5">
          <h2 className="text-lg font-bold text-navy">{s.gone ? 'أو عدّل المكان بدل حذفه' : 'عدّل ما يلزم ثم اقبل'}</h2>
          {s.gone && <ConfirmButton name="intent" value="remove" label="احذف المكان من الخريطة" question={`سيختفي «${s.title}» من الخريطة، ويصل شكر لصاحب الاقتراح.`} pending={busy} />}
          <PlaceFields place={place} layers={layers} errors={approve.state.fieldErrors} prefix="place." />
          <div className="flex flex-col">
            <Check name="published" label="ظاهر للناس على الخريطة" defaultChecked={place.status !== 'draft'} />
            <Check name="verified" label="تحققتُ من المعلومات اليوم" />
          </div>
          <FormError message={approve.state.error} />
          <Button type="submit" size="lg" disabled={busy}>
            {approve.pending ? 'نحفظ…' : 'اقبل واحفظ'}
          </Button>
        </form>
      )}
      <form onSubmit={reject.onSubmit} className="card flex flex-col gap-4 p-5">
        <h2 className="text-lg font-bold text-navy">رفض الاقتراح</h2>
        <Field label="السبب" hint="يصل لصاحب الاقتراح كما تكتبه." error={reject.state.fieldErrors?.reason}>
          <Textarea name="reason" required minLength={3} maxLength={300} />
        </Field>
        <FormError message={reject.state.error} />
        <Button type="submit" variant="danger" disabled={busy}>
          {reject.pending ? 'نرسل…' : 'ارفض'}
        </Button>
      </form>
    </div>
  );
}

const timeInput = 'h-11 min-w-[7.2rem] flex-1 rounded-2xl border border-sand bg-white px-2 text-center text-sm text-ink focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30';

/** The duty list of one day. */
export function DutyDayForm({ day, title, pharmacies }: { day: DutyDay; title: string; pharmacies: DutyTable['pharmacies'] }) {
  const { state, pending, onSubmit } = useKeptForm(saveDuty.bind(null, day.date));
  const [shifts, setShifts] = useState(() => day.shifts.map(({ placeId, from, to }) => ({ placeId, from: from ?? '', to: to ?? '' })));
  const [dirty, setDirty] = useState(false);
  const change = (next: typeof shifts) => {
    setShifts(next);
    setDirty(true);
  };
  const edit = (i: number, part: Partial<(typeof shifts)[number]>) => change(shifts.map((s, j) => (i === j ? { ...s, ...part } : s)));
  const free = pharmacies.filter((p) => !shifts.some((s) => s.placeId === p.id));

  return (
    <form
      onSubmit={(e) => {
        onSubmit(e);
        setDirty(false);
      }}
      className="card flex flex-col gap-3 p-4"
      aria-label={`مناوبة ${title}`}
    >
      <input type="hidden" name="shifts" value={JSON.stringify(shifts.map((s) => ({ placeId: s.placeId, from: s.from || null, to: s.to || null })))} />
      <h3 className="font-bold text-navy">{title}</h3>
      {!shifts.length && <p className="text-sm text-muted">لا مناوبة مسجّلة.</p>}
      {shifts.map((s, i) => (
        <div key={s.placeId} className="flex flex-col gap-2 border-t border-sand/70 pt-3">
          <div className="flex items-center gap-2">
            <Select aria-label="الصيدلية" value={s.placeId} onChange={(e) => edit(i, { placeId: e.target.value })}>
              {pharmacies
                .filter((p) => p.id === s.placeId || free.includes(p))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.addressHint ? `${p.name} · ${p.addressHint}` : p.name}
                  </option>
                ))}
            </Select>
            <button type="button" onClick={() => change(shifts.filter((_, j) => j !== i))} className="grid size-11 shrink-0 place-items-center rounded-full text-danger" aria-label="احذف هذه المناوبة">
              ✕
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input type="time" aria-label="من" value={s.from} onChange={(e) => edit(i, { from: e.target.value })} className={timeInput} />
            <span className="text-sm text-muted">حتى</span>
            <input type="time" aria-label="حتى" value={s.to} onChange={(e) => edit(i, { to: e.target.value })} className={timeInput} />
          </div>
          <p className="text-xs text-muted">{!s.from && !s.to ? 'بلا ساعات: تظهر «مناوبة اليوم» فقط.' : s.from && s.to && s.to <= s.from ? 'تنتهي صباح اليوم التالي.' : ''}</p>
        </div>
      ))}
      <FormError message={state.error} />
      {!dirty && <Done message={state.ok ? state.message : null} />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={!free.length} onClick={() => change([...shifts, { placeId: free[0]!.id, from: '', to: '' }])}>
          + صيدلية
        </Button>
        {(dirty || pending || state.error) && (
          <Button type="submit" disabled={pending}>
            {pending ? 'نحفظ…' : 'احفظ اليوم'}
          </Button>
        )}
      </div>
    </form>
  );
}
