'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIVE_EVENT, type LiveEvent } from '@/components/shell/live-updates';

/**
 * Server data that keeps itself fresh: asked again while the page is in front of someone (`every` says
 * how often, null to stop), and at once when an event about it arrives. A new render of the page brings its own copy.
 * What the person did here (`set`) is never covered by something read before it: then the server is asked once more.
 */
export function useLive<T>(initial: T, url: string, every: (data: T) => number | null, when?: (e: LiveEvent) => boolean) {
  const [state, setState] = useState({ from: initial, data: initial, acted: false, doubts: 0 });
  if (state.from !== initial) setState({ from: initial, data: state.acted ? state.data : initial, acted: false, doubts: state.doubts + Number(state.acted) });
  const turn = useRef({ asked: 0, shown: 0, acts: 0 });
  const set = useCallback((data: T) => {
    turn.current.acts++;
    setState((s) => ({ ...s, data, acted: true }));
  }, []);
  const reload = useCallback(async () => {
    const mine = ++turn.current.asked;
    for (;;) {
      const { acts } = turn.current;
      const res = await fetch(url, { cache: 'no-store' }).catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as T;
      if (acts !== turn.current.acts) continue;
      if (mine > turn.current.shown) {
        turn.current.shown = mine;
        setState((s) => ({ ...s, data }));
      }
      return;
    }
  }, [url]);
  useEffect(() => {
    if (state.doubts) void reload();
  }, [state.doubts, reload]);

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
