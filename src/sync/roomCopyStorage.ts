import type { RoomId } from '@/domain/room/roomId';

import type { RoomCopyStorage } from './roomCopyStore';

const STORE = 'copies';

function openDatabase(indexedDB: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(name, 1);
    opening.addEventListener('upgradeneeded', () => opening.result.createObjectStore(STORE));
    opening.addEventListener('success', () => resolve(opening.result));
    opening.addEventListener('error', () =>
      reject(new Error(`IndexedDB couldn't open "${name}".`, { cause: opening.error })),
    );
  });
}

/** This device's copy of each room, kept in the IndexedDB database called `name`. */
export function createRoomCopyStorage(indexedDB: IDBFactory, name: string): RoomCopyStorage {
  return {
    async update(roomId: RoomId, change) {
      const database = await openDatabase(indexedDB, name);
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction(STORE, 'readwrite');
          transaction.addEventListener('complete', () => resolve());
          // An error in a listener aborts the transaction too, so a failed `change` writes nothing.
          transaction.addEventListener('abort', () =>
            reject(
              new Error(`IndexedDB couldn't store "${roomId}".`, { cause: transaction.error }),
            ),
          );
          const copies = transaction.objectStore(STORE);
          const stored: IDBRequest<unknown> = copies.get(roomId);
          stored.addEventListener('success', () => {
            const next = change(stored.result);
            if (next !== null) copies.put(next, roomId);
          });
        });
      } finally {
        database.close();
      }
    },
  };
}
