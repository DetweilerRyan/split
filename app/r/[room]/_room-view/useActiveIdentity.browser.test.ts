import { describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { participantIdSchema } from '@/domain/receipt/participantId';
import { type Participant } from '@/domain/receipt/roomSnapshot';
import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { roomIdSchema } from '@/domain/room/roomId';
import { fakeDevice } from '@/sync/deviceStorage.testing';
import { createSavedIdentity } from '@/sync/savedIdentity';

import { type IdentityAnnouncer, useActiveIdentity } from './useActiveIdentity';

type Identity = Parameters<IdentityAnnouncer['setIdentity']>[0];
type Person = Participant;

const alex = { id: personIdFor('alex'), name: 'Alex', number: null, colorIdx: 0 } as const;
const sam = { id: personIdFor('sam'), name: 'Sam', number: null, colorIdx: 1 } as const;
const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003');
const storageKey = 'splitsmart-user-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003';

/** The hook over `participants`, with the identities saved on `device`. */
async function setup(participants: readonly Person[], device = fakeDevice()) {
  const savedIdentity = createSavedIdentity({ device });
  const identities: Identity[] = [];
  const announcer = {
    setIdentity: (identity: Identity) => {
      identities.push(identity);
    },
  };
  const deps = { announcer, savedIdentity };
  const renders: (string | null)[] = [];
  const hook = await renderHook(
    (people: readonly Person[] = participants) => {
      const value = useActiveIdentity(deps, roomId, people);
      renders.push(value[0]);
      return value;
    },
    { initialProps: participants },
  );
  function choose(id: string | null) {
    return hook.act(() =>
      hook.result.current[1](id === null ? null : participantIdSchema.parse(id)),
    );
  }
  // Another tab's write: the browser updates localStorage and fires a storage event in every
  // other tab with the same origin, never in the tab that wrote.
  function saveInAnotherTab(id: string) {
    return hook.act(() => device.anotherTabWrites(storageKey, id));
  }
  function current() {
    return hook.result.current[0];
  }
  return {
    identities,
    renders,
    choose,
    saveInAnotherTab,
    current,
    rerender: hook.rerender,
    saved: () => device.items.get(storageKey),
  };
}

describe('useActiveIdentity', () => {
  it('has no identity while the room has no participants', async () => {
    const hook = await setup([]);
    expect(hook.current()).toBeNull();
    expect(hook.identities.at(-1)).toBeNull();
  });

  it('has no identity, and tells the others nobody, when nothing is saved', async () => {
    const hook = await setup([alex, sam]);
    expect(hook.current()).toBeNull();
    expect(hook.identities.at(-1)).toBeNull();
    expect(hook.saved()).toBeUndefined();
  });

  it('restores the participant saved for the room', async () => {
    const hook = await setup([alex, sam], fakeDevice({ [storageKey]: sam.id }));
    expect(hook.current()).toBe(sam.id);
  });

  it('ignores a saved id that is not a participant', async () => {
    const hook = await setup([alex, sam], fakeDevice({ [storageKey]: personIdFor('gone') }));
    expect(hook.current()).toBeNull();
  });

  it('ignores a saved id that is no participant id, such as p-, with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const hook = await setup([alex, sam], fakeDevice({ [storageKey]: 'p-' }));
    expect(hook.current()).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      `SplitSmart left out the identity saved for room urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003 as "p-": that isn't a participant id.`,
    );
    warn.mockRestore();
  });

  it('uses and saves the participant chosen', async () => {
    const hook = await setup([alex, sam]);
    await hook.choose(sam.id);
    expect(hook.current()).toBe(sam.id);
    expect(hook.identities.at(-1)).toEqual(sam);
    expect(hook.saved()).toBe(sam.id);
  });

  it('falls back to the saved participant when the choice is cleared', async () => {
    const hook = await setup([alex, sam]);
    await hook.choose(sam.id);
    await hook.choose(null);
    expect(hook.current()).toBe(sam.id);
  });

  it('has no identity once the chosen one leaves, and tells the others nobody', async () => {
    const hook = await setup([alex, sam]);
    await hook.choose(sam.id);
    await hook.rerender([alex]);
    expect(hook.current()).toBeNull();
    expect(hook.identities.at(-1)).toBeNull();
  });

  it('follows the participant another tab saves for the room, while none is chosen here', async () => {
    const hook = await setup([alex, sam]);
    await hook.saveInAnotherTab(sam.id);
    expect(hook.current()).toBe(sam.id);
  });

  it('keeps the participant chosen here when another tab saves a different one', async () => {
    const hook = await setup([alex, sam]);
    await hook.choose(alex.id);
    await hook.saveInAnotherTab(sam.id);
    expect(hook.current()).toBe(alex.id);
  });

  it('has the saved identity on the first render, with no empty render first', async () => {
    const hook = await setup([alex, sam], fakeDevice({ [storageKey]: sam.id }));
    expect(hook.renders[0]).toBe(sam.id);
    expect(hook.renders).not.toContain(null);
  });
});
