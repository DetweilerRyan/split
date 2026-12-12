import { useState } from 'react';
import {
  type Participant,
  type ParticipantId,
  findParticipant,
} from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import {
  type IdentityAnnouncer,
  type IdentityMemory,
  useActiveIdentity,
} from './useActiveIdentity';

/** What `useIdentity` needs of the room: it adds and removes participants, and sets who you are. */
export type ParticipantRegistrar = IdentityAnnouncer & {
  readonly store: {
    /** Adds a participant with this name, and returns it, or `null` when it adds nobody. */
    readonly addParticipant: (name: string) => Participant | null;
    readonly removeParticipant: (id: ParticipantId) => void;
  };
};

/** What `useIdentity` changes the room through, and where it reads and saves who you were. */
export type UseIdentityDeps = {
  readonly registrar: ParticipantRegistrar;
  readonly savedIdentity: IdentityMemory;
};

/**
 * Who you are in the room, and the identity picker: whether it's open, and choosing, adding and
 * removing a participant. Who you were is read from and saved to `deps.savedIdentity`. Pass the
 * same `registrar` and `savedIdentity` on every render, since `useActiveIdentity` tells the
 * registrar the identity again whenever either changes.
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
  const [pickerOpen, setPickerOpen] = useState(false);

  function openPicker() {
    setPickerOpen(true);
  }

  function closePicker() {
    setPickerOpen(false);
  }

  function choose(id: ParticipantId) {
    setActiveId(id);
    setPickerOpen(false);
  }

  // Adding a name already on the bill chooses that person instead. A name that names nobody adds
  // nobody and leaves the picker open: the picker says why beside its field before it gets here.
  function add(name: string) {
    const participant = registrar.store.addParticipant(name) ?? findParticipant(participants, name);
    if (participant !== undefined) choose(participant.id);
  }

  function remove(id: ParticipantId) {
    registrar.store.removeParticipant(id);
    if (id === activeId) setActiveId(null);
  }

  // Who you are, or `null` before you choose or once you're removed.
  const you = participants.find((person) => person.id === activeId) ?? null;

  return { activeId, you, pickerOpen, openPicker, closePicker, choose, add, remove } as const;
}
