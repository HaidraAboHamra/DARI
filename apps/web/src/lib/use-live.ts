'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIVE_EVENT, type LiveEvent } from '@/components/shell/live-updates';

/**
 * Server data that keeps itself fresh: asked again while the page is in front of someone (`every` says
 * how often, null to stop), and at once when an event about it arrives. A new render of the page brings its own copy.
 */
export function useLive<T>(initial: T, url: string, every: (data: T) => number | null, when?: (e: LiveEvent) => boolean) {
  const [state, setState] = useState({ from: initial, data: initial });
  if (state.from !== initial) setState({ from: initial, data: initial });
  const set = useCallback((data: T) => setState((s) => ({ ...s, data })), []);
  const reload = useCallback(async () => {
    const res = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (res?.ok) set((await res.json()) as T);
  }, [url, set]);

  const match = useRef(when);
  useEffect(() => {
    match.current = when;
  });
  const pace = every(state.data);
  useEffect(() => {
    if (pace === null) return;
    const look = () => void (document.visibilityState === 'visible' && reload());
    const timer = setInterval(look, pace);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [pace, reload]);
  useEffect(() => {
    const hear = (e: Event) => void (match.current?.((e as CustomEvent<LiveEvent>).detail) && reload());
    window.addEventListener(LIVE_EVENT, hear);
    return () => window.removeEventListener(LIVE_EVENT, hear);
  }, [reload]);

  return { data: state.data, set, reload };
}
