import type { OpenShiftInput, PosCatalog, PosSaleFlag, PosSaleInput } from '@dari/contracts';

/** A queued call, replayed to the server in order once the device is online. */
export type PosQueueItem =
  | { kind: 'open'; id: string; body: OpenShiftInput }
  | { kind: 'sale'; id: string; body: PosSaleInput }
  | { kind: 'close'; id: string; shiftId: string; body: { counted: { SYP: number; USD: number }; closedAt: string; note?: string } };

export interface PosFailure {
  item: PosQueueItem;
  code: string;
  message: string;
  at: string;
}

/** A sale as the device remembers it (for reprints and returns). */
export interface LocalSale {
  body: PosSaleInput;
  receiptNo: string;
  total: number;
  subtotal: number;
  discount: number;
  change: number;
  partyName: string | null;
  lines: { productId: string; name: string; qty: number; unitPrice: number; discount: number }[];
  /** Server number and flags once synced. */
  number: number | null;
  flags: PosSaleFlag[];
  returned: Record<string, number>;
}

export interface PosShiftLocal {
  id: string;
  openedAt: string;
  opening: { SYP: number; USD: number };
}

export interface PosState {
  version: 1;
  registerId: string | null;
  catalog: PosCatalog | null;
  shift: PosShiftLocal | null;
  queue: PosQueueItem[];
  failed: PosFailure[];
  recent: LocalSale[];
  receiptSeq: number;
  lastSyncAt: string | null;
}

export const EMPTY_STATE: PosState = {
  version: 1,
  registerId: null,
  catalog: null,
  shift: null,
  queue: [],
  failed: [],
  recent: [],
  receiptSeq: 0,
  lastSyncAt: null,
};
