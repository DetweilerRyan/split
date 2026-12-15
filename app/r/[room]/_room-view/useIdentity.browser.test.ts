import { describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { roomIdSchema } from '@/domain/room/roomId';
import { fakeDevice } from '@/sync/deviceStorage.testing';
import { personIdNumbered, storeOver } from '@/sync/receiptStore.testing';
import { createSavedIdentity } from '@/sync/savedIdentity';

import { useIdentity } from './useIdentity';
import { useReceiptStore } from './useReceiptStore';

// The ids the store gives the people it adds, in turn.
const second = personIdNumbered(2);
const third = personIdNumbered(3);

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003');

async function setup(names: readonly string[]) {
  const store = storeOver();
  names.forEach((name) => store.addParticipant(name));
  const deps = {
    registrar: { store, setIdentity: vi.fn() },
    savedIdentity: createSavedIdentity({ device: fakeDevice() }),
  };
  const hook = await renderHook(() => {
    const snapshot = useReceiptStore(store);
    return useIdentity(deps, roomId, snapshot.participants);
  });
  function current() {
    return hook.result.current;
  }
  function participantNames() {
    return store.getSnapshot().participants.map((person) => person.name);
  }
  return { act: hook.act, current, participantNames };
}

describe('useIdentity', () => {
  it("has no you while there's nobody on the bill to be", async () => {
    const hook = await setup([]);
    expect(hook.current().activeId).toBeNull();
    expect(hook.current().you).toBeNull();
  });

  it('makes you the participant you choose', async () => {
    const hook = await setup(['Alex', 'Sam']);
    await hook.act(() => hook.current().choose(second));
    expect(hook.current().activeId).toBe(second);
    expect(hook.current().you?.name).toBe('Sam');
  });

  it('adds the name you join with, and makes you that participant', async () => {
    const hook = await setup(['Alex']);
    await hook.act(() => hook.current().add('Jamie'));
    expect(hook.participantNames()).toEqual(['Alex', 'Jamie']);
    expect(hook.current().activeId).toBe(second);
  });

  it('adds another person with a name already on the bill, and makes you them', async () => {
    const hook = await setup(['Alex', 'Sam']);
    await hook.act(() => hook.current().add(' SAM '));
    expect(hook.participantNames()).toEqual(['Alex', 'Sam', 'SAM']);
    expect(hook.current().activeId).toBe(third);
    expect(hook.current().you?.number).toBe(2);
  });

  it.each(['   ', '!!!'])(
    'adds nobody, and leaves who you are, when you join as %j, which names nobody',
    async (name) => {
      const hook = await setup(['Alex']);
      const before = hook.current().activeId;
      await hook.act(() => hook.current().add(name));
      expect(hook.participantNames()).toEqual(['Alex']);
      expect(hook.current().activeId).toBe(before);
    },
  );

  it('removes a participant, leaving you nobody when it was you', async () => {
    const hook = await setup(['Alex', 'Sam']);
    await hook.act(() => hook.current().choose(second));
    await hook.act(() => hook.current().remove(second));
    expect(hook.participantNames()).toEqual(['Alex']);
    expect(hook.current().activeId).toBeNull();
  });

  it('keeps you as you are when someone else is removed', async () => {
    const hook = await setup(['Alex', 'Sam', 'Jamie']);
    await hook.act(() => hook.current().choose(third));
    await hook.act(() => hook.current().remove(second));
    expect(hook.participantNames()).toEqual(['Alex', 'Jamie']);
    expect(hook.current().activeId).toBe(third);
  });
});
