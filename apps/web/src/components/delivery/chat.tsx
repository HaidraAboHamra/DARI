'use client';

import type { ChatMessage } from '@dari/contracts';
import { useEffect, useRef, useState } from 'react';
import { sayInDelivery } from '@/actions/deliveries';
import { sayInRide } from '@/actions/rides';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { clock } from '@/lib/format';
import type { Outcome } from '@/lib/outcome';
import { uploadImage } from '@/lib/upload';
import { useLive } from '@/lib/use-live';

const POLL_MS = 15_000;
const NONE: ChatMessage[] = [];

export const DeliveryChat = ({ taskId, quick }: { taskId: string; quick: readonly string[] }) => (
  <Chat url={`/api/deliveries/${taskId}/messages`} event="delivery.message" quick={quick} say={(body, photo) => sayInDelivery(taskId, body, photo)} />
);
export const RideChat = ({ rideId, quick }: { rideId: string; quick: readonly string[] }) => (
  <Chat url={`/api/rides/${rideId}/messages`} event="ride.message" quick={quick} say={(body, photo) => sayInRide(rideId, body, photo)} />
);

interface Props {
  url: string;
  /** What the server calls a new message here. */
  event: string;
  quick: readonly string[];
  say(body: string, photoUrl?: string): Promise<Outcome<ChatMessage[]>>;
}

/** The conversation between two people who are about to meet. */
function Chat({ url, event, quick, say }: Props) {
  const { data: messages, set, reload } = useLive(NONE, url, () => POLL_MS, (e) => e.type === event);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  const send = async (body: string, photo?: File) => {
    setBusy(true);
    setError(null);
    try {
      const out = await say(body, photo && (await uploadImage(photo)));
      if (out.error !== undefined) setError(out.error);
      else {
        set(out.data);
        setText('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر الإرسال');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {messages.length > 0 && (
        <ul ref={list} className="flex max-h-72 flex-col gap-2 overflow-y-auto" aria-live="polite">
          {messages.map((m) => (
            <li key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.mine ? 'self-start bg-champagne/50' : 'self-end bg-sand/60'}`}>
              {m.photoUrl && (
                <a href={m.photoUrl} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.photoUrl} alt="صورة في المحادثة" className="mb-1 max-h-48 rounded-xl" />
                </a>
              )}
              {m.body && <p className="break-words whitespace-pre-wrap text-ink">{m.body}</p>}
              <p className="text-xs text-muted">{m.mine ? 'أنت' : m.sender} · {clock(m.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
        {quick.map((q) => (
          <button key={q} type="button" disabled={busy} onClick={() => void send(q)} className="h-10 shrink-0 rounded-full border border-sand bg-white px-4 text-sm text-navy disabled:opacity-50">
            {q}
          </button>
        ))}
      </div>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void send(text.trim());
        }}
      >
        <label className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-sand bg-white text-lg ${busy ? 'opacity-50' : ''}`}>
          <span aria-hidden="true">📷</span>
          <span className="sr-only">أرسل صورة</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const [photo] = e.target.files ?? [];
              e.target.value = '';
              if (photo) void send(text.trim(), photo);
            }}
          />
        </label>
        <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="اكتب رسالة" aria-label="رسالتك" className="flex-1 !py-2.5" />
        <Button type="submit" disabled={busy || !text.trim()}>إرسال</Button>
      </form>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
