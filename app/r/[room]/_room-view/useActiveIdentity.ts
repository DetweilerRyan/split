import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import type { ParticipantId } from '@/domain/receipt/participantId';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';

/** The identity you last used in each room, kept on this device: read, followed and saved. */
export type IdentityMemory = {
  /** The participant saved for the room, or `null` when none is. */
  readonly read: (roomId: RoomId) => ParticipantId | null;
  readonly save: (roomId: RoomId, id: ParticipantId) => void;
  /** Calls `onChange` when the room's saved identity changes. Returns a function that stops. */
  readonly subscribe: (roomId: RoomId, onChange: () => void) => () => void;
};

/** Tells the room's peers who you are, or `null` before you choose or once you're removed. */
export type IdentityAnnouncer = {
  readonly setIdentity: (identity: Participant | null) => void;
};

/** What `useActiveIdentity` tells who you are, and where it reads and saves who you were. */
export type UseActiveIdentityDeps = {
  readonly announcer: IdentityAnnouncer;
  readonly savedIdentity: IdentityMemory;
};

/**
 * Who you are in the room: the participant chosen, else the one `deps.savedIdentity` holds for
 * the room, else nobody, until you say who you are on the joining screen. It tells
 * `deps.announcer` whenever that changes, and saves it.
 */
export function useActiveIdentity(
  deps: UseActiveIdentityDeps,
  roomId: RoomId,
  participants: readonly Participant[],
) {
  const { announcer, savedIdentity } = deps;
  const [chosenId, setActiveId] = useState<ParticipantId | null>(null);

  // The identity saved for this room lives in the device's storage, which changes without React
  // knowing (another tab can save one), so it is read as an external store rather than during
  // render. There is no saved identity on the server.
  const subscribe = useCallback(
    (onChange: () => void) => savedIdentity.subscribe(roomId, onChange),
    [roomId, savedIdentity],
  );
  const savedId = useSyncExternalStore(
    subscribe,
    () => savedIdentity.read(roomId),
    () => null,
  );

  // The active identity is the one chosen, else the one saved for this room, else none. It is
  // worked out during render from React's own values, so a saved identity shows on the first render.
  function isParticipant(id: ParticipantId | null) {
    return id !== null && participants.some((person) => person.id === id);
  }
  let activeId: ParticipantId | null = null;
  if (isParticipant(chosenId)) activeId = chosenId;
  else if (isParticipant(savedId)) activeId = savedId;

  useEffect(() => {
    const identity = participants.find((person) => person.id === activeId);
    announcer.setIdentity(
      identity !== undefined
        ? {
            id: identity.id,
            name: identity.name,
            number: identity.number,
            colorIdx: identity.colorIdx,
          }
        : null,
    );
    if (identity !== undefined) savedIdentity.save(roomId, identity.id);
  }, [activeId, announcer, roomId, participants, savedIdentity]);

  return [activeId, setActiveId] as const;
}
