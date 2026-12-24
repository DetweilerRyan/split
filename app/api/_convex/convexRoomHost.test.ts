import { describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';

import { createRoomId } from '@/domain/room/roomId';
import { convexUrl } from '@/env';

import { api } from '../../../convex/_generated/api';
import { convexRoomHost, onFirstUse } from './convexRoomHost';

const roomId = createRoomId(() => 'f47ac10b-58cc-4372-a567-0e02b2c3d479');

/** A Convex client that records the mutations it's asked for. */
function fakeClient() {
  const mutation = vi.fn<(reference: unknown, args: unknown) => Promise<null>>(async () =>
    Promise.resolve(null),
  );
  return { client: { mutation }, mutation };
}

describe('a room host on Convex', () => {
  it('makes the room and writes the receipt in one call, as exactly the bytes given', async () => {
    const { client, mutation } = fakeClient();
    // A view of part of a larger buffer, as an encoder may give.
    const update = new Uint8Array([9, 1, 2, 3, 9]).subarray(1, 4);

    await convexRoomHost(() => client).write(roomId, update);

    expect(mutation).toHaveBeenCalledExactlyOnceWith(api.rooms.create, {
      roomId,
      update: new Uint8Array([1, 2, 3]).buffer,
    });
  });

  it('rejects as Convex does when it refuses the room', async () => {
    const refusal = new Error('room-exists');
    const host = convexRoomHost(() => ({ mutation: async () => Promise.reject(refusal) }));

    await expect(host.write(roomId, new Uint8Array())).rejects.toBe(refusal);
  });

  it('calls nothing to create or to delete, since the write does both or neither', async () => {
    const { client, mutation } = fakeClient();
    const host = convexRoomHost(() => client);

    await host.create(roomId);
    await host.delete(roomId);

    expect(mutation).not.toHaveBeenCalled();
  });

  it("says the server isn't set up when the deployment's URL isn't set, on the first step", async () => {
    const host = convexRoomHost(() => {
      convexUrl({});
      return fakeClient().client;
    });

    const failure = await host.create(roomId).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ZodError);
    expect(host.isNotSetUp(failure)).toBe(true);
    expect(host.isNotSetUp(new Error('Convex is down'))).toBe(false);
  });
});

describe('a value made on first use', () => {
  it('is made once, on the first call, and kept', () => {
    const make = vi.fn<() => object>(() => ({}));
    const get = onFirstUse(make);
    expect(make).not.toHaveBeenCalled();

    expect(get()).toBe(get());
    expect(make).toHaveBeenCalledOnce();
  });

  it('tries again after a first call that throws', () => {
    const make = vi
      .fn<() => string>()
      .mockImplementationOnce(() => {
        throw new Error('not set');
      })
      .mockReturnValue('made');
    const get = onFirstUse(make);

    expect(get).toThrow('not set');
    expect(get()).toBe('made');
  });
});
