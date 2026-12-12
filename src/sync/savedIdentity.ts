// The identity a person last used in a room, kept in the device's storage so it survives a reload.
// Storage changes without React knowing, so components read it through useSyncExternalStore with
// these functions rather than during render.

import { type ParticipantId, parseParticipantId } from '../domain/receipt/roomSnapshot';
import type { RoomId } from '../domain/room/roomId';

/** The `localStorage` key for the identity last used in a room. */
export type SavedIdentityKey = `splitsmart-user-${RoomId}`;

export function savedIdentityKey(roomId: RoomId): SavedIdentityKey {
  return `splitsmart-user-${roomId}` as const;
}

/**
 * What the saved identity needs of the device: its storage, and the changes other tabs make to
 * it. The composition root passes what `createDeviceStorage` makes.
 */
export type IdentityDevice = {
  readonly storage: () => Pick<Storage, 'getItem' | 'setItem'>;
  /** Calls `listener` when another tab changes storage, with the key it changed, `null` for all. */
  readonly subscribe: (listener: (event: { readonly key: string | null }) => void) => () => void;
};

/** What `createSavedIdentity` keeps identities on: the device, one service. */
export type SavedIdentityDeps = { readonly device: IdentityDevice };

/** Reading, saving and following the identity saved for a room on `deps.device`. */
export function createSavedIdentity(deps: SavedIdentityDeps) {
  const { device } = deps;
  // Same-tab listeners. The browser's storage event fires only in other tabs, never in the tab
  // that wrote, so a write here has to notify this tab's subscribers itself.
  const listeners = new Set<() => void>();

  return {
    /**
     * The participant id saved for this room, or `null` when none is. A saved value that isn't a
     * participant id, such as `p-`, reads as none, with a console warning naming it. It stays in
     * storage until another identity is saved over it. The owner chose that on #124.
     */
    read(roomId: RoomId): ParticipantId | null {
      const saved = device.storage().getItem(savedIdentityKey(roomId));
      if (saved === null) return null;
      const id = parseParticipantId(saved);
      if (id === null) {
        console.warn(
          `SplitSmart left out the identity saved for room ${roomId} as ${JSON.stringify(saved)}: that isn't a participant id.`,
        );
      }
      return id;
    },

    /** Saves `id` for this room, and tells this tab's subscribers, unless it's saved already. */
    save(roomId: RoomId, id: ParticipantId) {
      const key = savedIdentityKey(roomId);
      const storage = device.storage();
      if (storage.getItem(key) === id) return;
      storage.setItem(key, id);
      for (const listener of listeners) listener();
    },

    /**
     * Calls `onChange` when this tab or another saves an identity for this room. Returns a function
     * that stops listening.
     */
    subscribe(roomId: RoomId, onChange: () => void) {
      const key = savedIdentityKey(roomId);
      // event.key is null when another tab clears all of localStorage.
      function onStorage(event: { readonly key: string | null }) {
        if (event.key === key || event.key === null) onChange();
      }
      listeners.add(onChange);
      const stop = device.subscribe(onStorage);
      return () => {
        listeners.delete(onChange);
        stop();
      };
    },
  };
}

/** The identity saved for each room on this device, as `createSavedIdentity` makes it. */
export type SavedIdentity = ReturnType<typeof createSavedIdentity>;
