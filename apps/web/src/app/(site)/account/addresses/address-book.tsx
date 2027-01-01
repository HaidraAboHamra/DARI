'use client';

import { draftOf, EMPTY_PLACE, hasText, MAX_SAVED_ADDRESSES, placeOf, type SavedAddress } from '@dari/contracts';
import { useState, useTransition } from 'react';
import { removeAddress, saveAddress } from '@/actions/addresses';
import { PlaceField } from '@/components/delivery/place-field';
import { Button } from '@/components/ui/button';
import { Badge, Field, FormError, Input } from '@/components/ui/primitives';
import type { Outcome } from '@/lib/outcome';

function AddressForm({ address, busy, error, onSave, onClose }: { address: SavedAddress | null; busy: boolean; error: string | null; onSave(input: Omit<SavedAddress, 'id'>): void; onClose?(): void }) {
  const [label, setLabel] = useState(address?.label ?? '');
  const [draft, setDraft] = useState(address ? draftOf(address.place) : EMPTY_PLACE);
  const [isDefault, setDefault] = useState(address?.isDefault ?? false);
  return (
    <form
      className="card flex flex-col gap-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ label: label.trim(), place: placeOf(draft), isDefault });
      }}
    >
      <Field label="اسم العنوان"><Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="البيت، العمل…" /></Field>
      <PlaceField label="العنوان" placeholder="الحي، الشارع، أقرب معلم" value={draft} onChange={setDraft} phoneLabel="هاتف هذا المكان (اختياري)" />
      {!address?.isDefault && (
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-navy">
          <input type="checkbox" checked={isDefault} onChange={(e) => setDefault(e.target.checked)} className="size-5 accent-[#C9A24B]" /> اجعله العنوان الأساسي
        </label>
      )}
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !label.trim() || !hasText(draft)}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</Button>
        {onClose && <Button type="button" variant="ghost" onClick={onClose}>إلغاء</Button>}
      </div>
    </form>
  );
}

export function AddressBook({ initial }: { initial: SavedAddress[] }) {
  const [list, setList] = useState(initial);
  /** Which address the form is open on: one of the list, a new one, or none. */
  const [editing, setEditing] = useState<string | 'new' | null>(initial.length ? null : 'new');
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const run = (work: () => Promise<Outcome<SavedAddress[]>>) =>
    start(async () => {
      const out = await work();
      setError(out.error ?? null);
      if (!out.data) return;
      setList(out.data);
      setEditing(out.data.length ? null : 'new');
    });
  const form = (address: SavedAddress | null) => (
    <AddressForm address={address} busy={busy} error={error} onSave={(input) => run(() => saveAddress(address?.id ?? null, input))} onClose={list.length ? () => setEditing(null) : undefined} />
  );

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {list.map((a) => (
          <li key={a.id}>
            {editing === a.id ? (
              form(a)
            ) : (
              <div className="card flex flex-wrap items-center gap-x-3 gap-y-1 p-4">
                <div className="min-w-56 flex-1">
                  <p className="font-bold text-navy">{a.label} {a.isDefault && <Badge tone="gold">الأساسي</Badge>}</p>
                  <p className="text-sm text-muted">{a.place.text}</p>
                  {a.place.location && <p className="text-sm text-success">محدّد على الخريطة ✓</p>}
                </div>
                <div className="-mx-4 flex sm:mx-0">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(a.id)}>تعديل</Button>
                  <Button type="button" variant="ghost" size="sm" className="!text-danger" disabled={busy} onClick={() => confirm(`حذف «${a.label}»؟`) && run(() => removeAddress(a.id))}>حذف</Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {editing === 'new' ? form(null) : list.length < MAX_SAVED_ADDRESSES && <Button type="button" variant="secondary" onClick={() => setEditing('new')}>إضافة عنوان</Button>}
      {editing === null && <FormError message={error} />}
    </div>
  );
}
