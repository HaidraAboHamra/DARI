import { type PosCatalog, type PosPaymentMethod, type PosSaleInput, type PosShift, posTender, posTotals } from '@dari/contracts';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, ApiError } from '../api';
import { newId } from './ids';
import { type Classify, drain } from './sync';
import { EMPTY_STATE, type LocalSale, type PosState } from './types';

const SYNC_EVERY_MS = 20_000;
const RECENT_KEPT = 80;
const storageKey = (businessId: string) => `dari.pos.v1.${businessId}`;

const classify: Classify = (err) => {
  if (!(err instanceof ApiError)) return { kind: 'offline', code: 'OFFLINE', message: 'لا اتصال' };
  if (err.status >= 500 || err.status === 401 || err.status === 429) return { kind: 'retry', code: err.code, message: err.message };
  return { kind: 'reject', code: err.code, message: err.message };
};

export interface CartLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  discount: number;
}

export interface Tender {
  payments: { method: PosPaymentMethod; currency: 'SYP' | 'USD'; amount: number }[];
  partyId?: string;
  partyName?: string | null;
  invoiceDiscount?: number;
  note?: string;
}

/**
 * The cashier's offline brain for one business: the catalog snapshot, the open shift,
 * a persistent queue of everything to send, and a sync loop that drains it whenever the
 * network allows. Selling never waits for the network.
 */
export function usePos(businessId: string) {
  const [state, setState] = useState<PosState | null>(null);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastClosed, setLastClosed] = useState<PosShift | null>(null);
  const ref = useRef<PosState | null>(null);
  const base = `/merchant/businesses/${businessId}/pos`;

  // Every change is written through to storage before anything else can happen.
  const commit = useCallback(
    async (update: (s: PosState) => PosState) => {
      const next = update(ref.current ?? EMPTY_STATE);
      ref.current = next;
      setState(next);
      await AsyncStorage.setItem(storageKey(businessId), JSON.stringify(next)).catch(() => undefined);
      return next;
    },
    [businessId],
  );

  useEffect(() => {
    let alive = true;
    void AsyncStorage.getItem(storageKey(businessId))
      .then((raw) => (raw ? ({ ...EMPTY_STATE, ...(JSON.parse(raw) as PosState) }) : EMPTY_STATE))
      .catch(() => EMPTY_STATE)
      .then((s) => {
        if (!alive) return;
        ref.current = s;
        setState(s);
      });
    return () => {
      alive = false;
    };
  }, [businessId]);

  const running = useRef(false);
  const sync = useCallback(async () => {
    if (running.current || !ref.current) return;
    running.current = true;
    setSyncing(true);
    try {
      const snapshot = ref.current;
      const result = await drain(snapshot, base, api, classify);
      setOnline(result.online);
      if (result.closed) setLastClosed(result.closed);
      // Sales rung up while we were sending were appended after the snapshot: keep them queued.
      const sent = new Set(snapshot.queue.map((q) => q.id));
      const synced = new Map(result.state.recent.map((r) => [r.body.id, r]));
      await commit((s) => ({
        ...s,
        queue: [...result.state.queue, ...s.queue.filter((q) => !sent.has(q.id))],
        failed: result.state.failed,
        lastSyncAt: result.state.lastSyncAt,
        recent: s.recent.map((r) => {
          const done = synced.get(r.body.id);
          return done?.number ? { ...r, number: done.number, flags: done.flags } : r;
        }),
      }));
    } finally {
      running.current = false;
      setSyncing(false);
    }
  }, [base, commit]);

  useEffect(() => {
    if (!state) return;
    const timer = setInterval(() => void sync(), SYNC_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void sync());
    void sync();
    return () => {
      clearInterval(timer);
      sub.remove();
    };
    // Start once the stored state is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state === null]);

  const refreshCatalog = useCallback(
    async (registerId?: string) => {
      const id = registerId ?? ref.current?.registerId;
      if (!id) return null;
      const catalog = await api.get<PosCatalog>(`${base}/catalog`, { registerId: id });
      setOnline(true);
      await commit((s) => ({ ...s, registerId: id, catalog }));
      return catalog;
    },
    [base, commit],
  );

  const forgetRegister = useCallback(() => commit((s) => ({ ...s, registerId: null, catalog: null })), [commit]);

  const openShift = useCallback(
    async (opening: { SYP: number; USD: number }) => {
      const s = ref.current;
      if (!s?.registerId) return;
      const id = newId();
      const openedAt = new Date().toISOString();
      await commit((x) => ({ ...x, shift: { id, openedAt, opening }, queue: [...x.queue, { kind: 'open', id, body: { id, registerId: s.registerId!, openedAt, opening } }] }));
      void sync();
    },
    [commit, sync],
  );

  /** Adopts a shift already open on the server for this register (after reinstalling, say). */
  const resumeShift = useCallback((shift: { id: string; openedAt: string }) => commit((s) => ({ ...s, shift: { id: shift.id, openedAt: shift.openedAt, opening: { SYP: 0, USD: 0 } } })), [commit]);

  const ring = useCallback(
    async (cart: CartLine[], tender: Tender, kind: 'sale' | 'return' = 'sale', returnOf?: LocalSale): Promise<LocalSale> => {
      const s = ref.current!;
      if (!s.shift || !s.registerId) throw new Error('افتح الوردية أولاً');
      const seq = s.receiptSeq + 1;
      const receiptNo = `${kind === 'return' ? 'م' : 'ف'}-${seq}`;
      const { subtotal, discount, total } = posTotals(cart, tender.invoiceDiscount ?? 0);
      const rate = s.catalog?.rate.USD ?? null;
      const { change, shortfall } = posTender(total, tender.payments, rate);
      // Whatever the customer did not pay goes on their account, stated explicitly.
      const payments = kind === 'sale' && shortfall > 0 && tender.partyId ? [...tender.payments, { method: 'credit' as const, currency: 'SYP' as const, amount: shortfall }] : tender.payments;
      const body: PosSaleInput = {
        id: newId(),
        kind,
        registerId: s.registerId,
        shiftId: s.shift.id,
        ...(returnOf && { returnOfId: returnOf.body.id }),
        receiptNo,
        soldAt: new Date().toISOString(),
        ...(tender.partyId && { partyId: tender.partyId }),
        ...(rate && { rate }),
        lines: cart.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount })),
        discount: tender.invoiceDiscount ?? 0,
        payments: payments.filter((p) => p.amount > 0),
        ...(tender.note && { note: tender.note }),
      };
      const local: LocalSale = {
        body,
        receiptNo,
        total,
        subtotal,
        discount,
        change: kind === 'sale' ? change : 0,
        partyName: tender.partyName ?? null,
        lines: cart.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount })),
        number: null,
        flags: [],
        returned: {},
      };
      await commit((x) => {
        const recent = [local, ...x.recent].slice(0, RECENT_KEPT);
        if (returnOf) {
          const original = recent.find((r) => r.body.id === returnOf.body.id);
          if (original) for (const l of cart) original.returned = { ...original.returned, [l.productId]: (original.returned[l.productId] ?? 0) + l.qty };
        }
        // Keep the offline stock picture roughly right for the cashier.
        const sign = kind === 'sale' ? -1 : 1;
        const catalog = x.catalog && {
          ...x.catalog,
          products: x.catalog.products.map((p) => {
            const sold = cart.filter((l) => l.productId === p.id).reduce((a, l) => a + l.qty, 0);
            return sold && p.qty !== null ? { ...p, qty: p.qty + sign * sold } : p;
          }),
        };
        return { ...x, catalog, receiptSeq: seq, recent, queue: [...x.queue, { kind: 'sale', id: body.id, body }] };
      });
      void sync();
      return local;
    },
    [commit, sync],
  );

  const closeShift = useCallback(
    async (counted: { SYP: number; USD: number }, note?: string) => {
      const s = ref.current;
      if (!s?.shift) return;
      const shiftId = s.shift.id;
      await commit((x) => ({ ...x, shift: null, queue: [...x.queue, { kind: 'close', id: newId(), shiftId, body: { counted, closedAt: new Date().toISOString(), ...(note && { note }) } }] }));
      await sync();
    },
    [commit, sync],
  );

  const dismissFailure = useCallback((id: string) => commit((s) => ({ ...s, failed: s.failed.filter((f) => f.item.id !== id) })), [commit]);

  return { state, online, syncing, lastClosed, clearClosed: () => setLastClosed(null), sync, refreshCatalog, forgetRegister, openShift, resumeShift, ring, closeShift, dismissFailure };
}
