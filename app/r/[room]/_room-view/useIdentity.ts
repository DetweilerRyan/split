import { useState } from 'react';

import type { ParticipantId } from '@/domain/receipt/participantId';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';

import { useActiveIdentity } from './useActiveIdentity';

/** What `useIdentity` needs of the room: it adds and removes participants, and sets who you are. */
export type ParticipantRegistrar = {
  /** Tells the room's peers who you are, or `null` before you choose or once you're removed. */
  readonly setIdentity: (identity: Participant | null) => void;
  readonly store: {
    /** Adds a participant with this name, and returns it, or `null` when it adds nobody. */
    readonly addParticipant: (name: string) => Participant | null;
    readonly removeParticipant: (id: ParticipantId) => void;
  };
};

/** What `useIdentity` changes the room through, and where it reads and saves who you were. */
export type UseIdentityDeps = {
  readonly registrar: ParticipantRegistrar;
  /** The identity you last used in each room, kept on this device: read, followed and saved. */
  readonly savedIdentity: {
    /** The participant saved for the room, or `null` when none is. */
    readonly read: (roomId: RoomId) => ParticipantId | null;
    readonly save: (roomId: RoomId, id: ParticipantId) => void;
    /** Calls `onChange` when the room's saved identity changes. Returns a function that stops. */
    readonly subscribe: (roomId: RoomId, onChange: () => void) => () => void;
  };
};

/**
 * Who you are in the room: choosing, adding and removing a participant. Who you were is read from
 * and saved to `deps.savedIdentity`. Pass the same `registrar` and `savedIdentity` on every render,
 * since `useActiveIdentity` tells the registrar the identity again whenever either changes.
 */
export function useIdentity(
  deps: UseIdentityDeps,
  roomId: RoomId,
  participants: readonly Participant[],
) {
  const { registrar, savedIdentity } = deps;
  const [activeId, setActiveId] = useActiveIdentity(
    { announcer: registrar, savedIdentity },
    roomId,
    participants,
  );
  function choose(id: ParticipantId) {
    setActiveId(id);
  }

  // Adds a person with the name, as another person when someone already has it, and makes you
  // them (#401). The picker asks first whether you're the person with the name, and says why beside
  // its field when the name names nobody, so this adds nobody then. Returns who you are now, if
  // anyone.
  function add(name: string): Participant | undefined {
    const participant = registrar.store.addParticipant(name) ?? undefined;
    if (participant !== undefined) choose(participant.id);
    return participant;
  }

  // Who was removed on this phone, so the room's lists close up after them rather than leave a gap.
  const [removedHere, setRemovedHere] = useState<readonly ParticipantId[]>([]);
  function remove(id: ParticipantId) {
    setRemovedHere((removed) => [...removed, id]);
    registrar.store.removeParticipant(id);
    if (id === activeId) setActiveId(null);
  }

  // Who you are, or `null` before you choose or once you're removed.
  const you = participants.find((person) => person.id === activeId) ?? null;

  return { activeId, you, choose, add, remove, removedHere } as const;
}
