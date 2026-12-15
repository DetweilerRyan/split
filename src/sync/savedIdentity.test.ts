import { afterEach, describe, expect, it, vi } from 'vitest';
import { roomIdSchema } from '../domain/room/roomId';
import { fakeDevice } from './deviceStorage.testing';
import { createSavedIdentity, savedIdentityKey } from './savedIdentity';
import { personIdFor } from '../domain/receipt/roomSnapshot.testing';

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001');
const sam = personIdFor('sam');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('savedIdentityKey', () => {
  // The key holds each person's saved identity for a room, so it must never change.
  it.each([
    [
      'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
      'splitsmart-user-urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
    ],
    [
      'urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001',
      'splitsmart-user-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001',
    ],
  ])('keeps the key for %s', (id, key) => {
    expect(savedIdentityKey(roomIdSchema.parse(id))).toBe(key);
  });
});

describe('reading the saved identity', () => {
  it('reads the participant id saved for the room', () => {
    const saved = createSavedIdentity({ device: fakeDevice() });
    saved.save(roomId, sam);
    expect(saved.read(roomId)).toBe(sam);
  });

  it('reads none when nothing is saved, with no warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(createSavedIdentity({ device: fakeDevice() }).read(roomId)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(['p-sam', 'Sam', ''])(
    'reads none for a saved %j, which is no participant id, with a warning, and leaves it saved',
    (saved) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const device = fakeDevice({ [savedIdentityKey(roomId)]: saved });

      expect(createSavedIdentity({ device }).read(roomId)).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        `SplitSmart left out the identity saved for room urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001 as ${JSON.stringify(saved)}: that isn't a participant id.`,
      );
      expect(device.items.get(savedIdentityKey(roomId))).toBe(saved);
    },
  );
});

describe('saving an identity', () => {
  it("stores it under the room's key, and tells this tab's subscribers", () => {
    const device = fakeDevice();
    const saved = createSavedIdentity({ device });
    const onChange = vi.fn();
    saved.subscribe(roomId, onChange);

    saved.save(roomId, sam);

    expect(
      device.items.get('splitsmart-user-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001'),
    ).toBe(sam);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('tells no one when the identity is saved already', () => {
    const saved = createSavedIdentity({
      device: fakeDevice({
        'splitsmart-user-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001': sam,
      }),
    });
    const onChange = vi.fn();
    saved.subscribe(roomId, onChange);

    saved.save(roomId, sam);

    expect(onChange).not.toHaveBeenCalled();
  });

  it("tells only the subscribers of the saved identity's own store", () => {
    const device = fakeDevice();
    const other = vi.fn();
    createSavedIdentity({ device }).subscribe(roomId, other);

    createSavedIdentity({ device }).save(roomId, sam);

    expect(other).not.toHaveBeenCalled();
  });
});

describe('following the saved identity', () => {
  it("passes on another tab's change to the room's key, or its clearing of everything", () => {
    const device = fakeDevice();
    const onChange = vi.fn();
    createSavedIdentity({ device }).subscribe(roomId, onChange);

    device.anotherTabWrites(
      'splitsmart-user-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001',
      sam,
    );
    device.anotherTabWrites(null);

    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("ignores another tab's change to another key", () => {
    const device = fakeDevice();
    const onChange = vi.fn();
    createSavedIdentity({ device }).subscribe(roomId, onChange);

    device.anotherTabWrites(
      'splitsmart-user-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000005',
      sam,
    );

    expect(onChange).not.toHaveBeenCalled();
  });

  it('passes on nothing once stopped, from this tab or another', () => {
    const device = fakeDevice();
    const saved = createSavedIdentity({ device });
    const onChange = vi.fn();
    saved.subscribe(roomId, onChange)();

    saved.save(roomId, sam);
    device.anotherTabWrites(
      'splitsmart-user-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001',
      personIdFor('alex'),
    );

    expect(onChange).not.toHaveBeenCalled();
  });
});
