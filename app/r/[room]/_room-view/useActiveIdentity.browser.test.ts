import { describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { type ParticipantId, participantIdSchema } from '@/domain/receipt/roomSnapshot';
import { fakeDevice } from '@/sync/deviceStorage.testing';
import { createSavedIdentity } from '@/sync/savedIdentity';
import { roomIdSchema } from '@/domain/room/roomId';
import { type IdentityAnnouncer, useActiveIdentity } from './useActiveIdentity';

type Identity = Parameters<IdentityAnnouncer['setIdentity']>[0];
type Person = { readonly id: ParticipantId; readonly name: string; readonly colorIdx: number };

const alex = { id: participantIdSchema.parse('p-alex'), name: 'Alex', colorIdx: 0 } as const;
const sam = { id: participantIdSchema.parse('p-sam'), name: 'Sam', colorIdx: 1 } as const;
const roomId = roomIdSchema.parse('split-r1');
const storageKey = 'splitsmart-user-split-r1';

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

  it('falls back to the first participant when nothing is saved', async () => {
    const hook = await setup([alex, sam]);
    expect(hook.current()).toBe('p-alex');
    expect(hook.identities.at(-1)).toEqual({ id: 'p-alex', name: 'Alex', colorIdx: 0 });
    expect(hook.saved()).toBe('p-alex');
  });

  it('restores the participant saved for the room', async () => {
    const hook = await setup([alex, sam], fakeDevice({ [storageKey]: 'p-sam' }));
    expect(hook.current()).toBe('p-sam');
  });

  it('ignores a saved id that is not a participant', async () => {
    const hook = await setup([alex, sam], fakeDevice({ [storageKey]: 'p-gone' }));
    expect(hook.current()).toBe('p-alex');
  });

  it('ignores a saved id that is no participant id, such as p-, with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const hook = await setup([alex, sam], fakeDevice({ [storageKey]: 'p-' }));
    expect(hook.current()).toBe('p-alex');
    expect(warn).toHaveBeenCalledWith(
      `SplitSmart left out the identity saved for room split-r1 as "p-": that isn't a participant id.`,
    );
    warn.mockRestore();
  });

  it('uses and saves the participant chosen', async () => {
    const hook = await setup([alex, sam]);
    await hook.choose('p-sam');
    expect(hook.current()).toBe('p-sam');
    expect(hook.identities.at(-1)).toEqual({ id: 'p-sam', name: 'Sam', colorIdx: 1 });
    expect(hook.saved()).toBe('p-sam');
  });

  it('falls back to the saved participant when the choice is cleared', async () => {
    const hook = await setup([alex, sam]);
    await hook.choose('p-sam');
    await hook.choose(null);
    expect(hook.current()).toBe('p-sam');
  });

  it('falls back to the first participant when the chosen one leaves', async () => {
    const hook = await setup([alex, sam]);
    await hook.choose('p-sam');
    await hook.rerender([alex]);
    expect(hook.current()).toBe('p-alex');
    expect(hook.identities.at(-1)).toEqual({ id: 'p-alex', name: 'Alex', colorIdx: 0 });
  });

  it('follows the participant another tab saves for the room, while none is chosen here', async () => {
    const hook = await setup([alex, sam]);
    await hook.saveInAnotherTab('p-sam');
    expect(hook.current()).toBe('p-sam');
  });

  it('keeps the participant chosen here when another tab saves a different one', async () => {
    const hook = await setup([alex, sam]);
    await hook.choose('p-alex');
    await hook.saveInAnotherTab('p-sam');
    expect(hook.current()).toBe('p-alex');
  });

  it('has the fallback identity on the first render, with no empty render first', async () => {
    const hook = await setup([alex, sam]);
    expect(hook.renders[0]).toBe('p-alex');
    expect(hook.renders).not.toContain(null);
  });
});
