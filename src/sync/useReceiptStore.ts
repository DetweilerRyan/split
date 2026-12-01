import { useSyncExternalStore } from 'react';
import type { RoomSnapshot } from '../domain/receipt/roomSnapshot';
import { EMPTY_SNAPSHOT, type ReceiptStore } from './receiptStore';

export function useReceiptStore(
  store: Pick<ReceiptStore, 'subscribe' | 'getSnapshot'> | null,
): RoomSnapshot {
  return useSyncExternalStore(
    store?.subscribe ?? (() => () => undefined),
    store?.getSnapshot ?? (() => EMPTY_SNAPSHOT),
    store?.getSnapshot ?? (() => EMPTY_SNAPSHOT),
  );
}
