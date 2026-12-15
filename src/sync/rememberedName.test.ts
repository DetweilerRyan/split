import { describe, expect, it, vi } from 'vitest';

import { roomIdSchema } from '@/domain/room/roomId';

import { fakeDevice } from './deviceStorage.testing';
import { REMEMBERED_NAME_KEY, createRememberedName } from './rememberedName';
import { savedIdentityKey } from './savedIdentity';

describe('REMEMBERED_NAME_KEY', () => {
  // The key holds the name each phone remembers, so it must never change.
  it('keeps its key, one for the phone, apart from any room', () => {
    expect(REMEMBERED_NAME_KEY).toBe('splitsmart-remembered-name');
    expect(REMEMBERED_NAME_KEY).not.toBe(
      savedIdentityKey(roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001')),
    );
  });
});

describe('the name this phone remembers', () => {
  it('reads none when nothing is remembered', () => {
    expect(createRememberedName({ device: fakeDevice() }).read()).toBeNull();
  });

  it('reads the name saved, as stored', () => {
    const remembered = createRememberedName({ device: fakeDevice() });
    remembered.save('Big Mac Mia');
    expect(remembered.read()).toBe('Big Mac Mia');
  });

  it('reads a name another tab stored', () => {
    const device = fakeDevice({ [REMEMBERED_NAME_KEY]: 'Mia M.' });
    expect(createRememberedName({ device }).read()).toBe('Mia M.');
  });

  it.each(['', '   ', '!!'])(
    'reads %j stored as no name, since nobody can join with it',
    (stored) => {
      const device = fakeDevice({ [REMEMBERED_NAME_KEY]: stored });
      expect(createRememberedName({ device }).read()).toBeNull();
    },
  );

  it('keeps only the newest name saved', () => {
    const device = fakeDevice();
    const remembered = createRememberedName({ device });
    remembered.save('Big Mac Mia');
    remembered.save('Mia M.');
    expect(remembered.read()).toBe('Mia M.');
    expect([...device.items]).toStrictEqual([[REMEMBERED_NAME_KEY, 'Mia M.']]);
  });

  it("forgets the name, leaving each room's saved identity", () => {
    const roomKey = savedIdentityKey(
      roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001'),
    );
    const device = fakeDevice({ [REMEMBERED_NAME_KEY]: 'Big Mac Mia', [roomKey]: 'p-mia' });
    const remembered = createRememberedName({ device });
    remembered.forget();
    expect(remembered.read()).toBeNull();
    expect([...device.items]).toStrictEqual([[roomKey, 'p-mia']]);
  });
});

describe('following the name this phone remembers', () => {
  it("tells this tab's subscribers when a name is saved or forgotten", () => {
    const remembered = createRememberedName({ device: fakeDevice() });
    const onChange = vi.fn();
    remembered.subscribe(onChange);
    remembered.save('Big Mac Mia');
    remembered.forget();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('tells nobody when nothing changes', () => {
    const device = fakeDevice({ [REMEMBERED_NAME_KEY]: 'Big Mac Mia' });
    const remembered = createRememberedName({ device });
    const onChange = vi.fn();
    remembered.subscribe(onChange);
    remembered.save('Big Mac Mia');
    expect(onChange).not.toHaveBeenCalled();
    remembered.forget();
    remembered.forget();
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('follows another tab saving a name, or clearing everything', () => {
    const device = fakeDevice();
    const onChange = vi.fn();
    createRememberedName({ device }).subscribe(onChange);
    device.anotherTabWrites(REMEMBERED_NAME_KEY, 'Mia M.');
    device.anotherTabWrites(null);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("ignores another tab's write to a room's saved identity", () => {
    const device = fakeDevice();
    const onChange = vi.fn();
    createRememberedName({ device }).subscribe(onChange);
    device.anotherTabWrites(
      savedIdentityKey(roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001')),
      'p-mia',
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stops following once stopped', () => {
    const device = fakeDevice();
    const remembered = createRememberedName({ device });
    const onChange = vi.fn();
    remembered.subscribe(onChange)();
    remembered.save('Big Mac Mia');
    device.anotherTabWrites(REMEMBERED_NAME_KEY, 'Mia M.');
    expect(onChange).not.toHaveBeenCalled();
  });
});
