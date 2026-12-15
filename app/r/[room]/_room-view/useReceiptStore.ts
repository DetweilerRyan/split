import { useSyncExternalStore } from 'react';

import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';

/** The room's snapshot from `store`, read again whenever the store says it has changed. */
export function useReceiptStore(store: {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => RoomSnapshot;
}): RoomSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
