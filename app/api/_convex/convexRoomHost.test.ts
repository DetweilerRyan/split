import { describe, expect, it, vi } from 'vitest';

import { createRoomId } from '@/domain/room/roomId';
import { dataServiceUrl } from '@/env';

import { api } from '../../../convex/_generated/api';
import { ConvexNotSetUpError, convexRoomHost } from './convexRoomHost';

const roomId = createRoomId(() => 'f47ac10b-58cc-4372-a567-0e02b2c3d479');
const url = 'https://happy-otter-123.convex.cloud';

type Sent = { readonly roomId: string; readonly update: ArrayBuffer };

/** Convex clients that record where each was made for, and the mutations each is asked for. */
function fakeClients() {
  const madeFor: string[] = [];
  const mutation = vi.fn<(reference: unknown, args: Sent) => Promise<null>>(async () =>
    Promise.resolve(null),
  );
  function clientAt(at: string) {
    madeFor.push(at);
    return { mutation };
  }
  return { clientAt, madeFor, mutation };
}

describe('a room host on Convex', () => {
  it('makes the room and writes the receipt in one call, as exactly the bytes given', async () => {
    const { clientAt, mutation } = fakeClients();
    // A view of part of a larger buffer, as an encoder may give.
    const update = new Uint8Array([9, 1, 2, 3, 9]).subarray(1, 4);

    await convexRoomHost(() => url, clientAt).write(roomId, update);

    expect(mutation).toHaveBeenCalledOnce();
    const [reference, sent] = mutation.mock.calls[0] ?? [];
    expect(reference).toEqual(api.rooms.create);
    expect(sent?.roomId).toBe(roomId);
    // Compared as bytes: two `ArrayBuffer`s are equal to `toEqual` whatever they hold.
    expect([...new Uint8Array(sent?.update ?? new ArrayBuffer(0))]).toEqual([1, 2, 3]);
  });

  it('makes a client for each call, at the URL read then, so no call waits for another', async () => {
    const { clientAt, madeFor } = fakeClients();
    const urls = [url, 'https://calm-heron-456.convex.cloud'];
    const host = convexRoomHost(() => urls.shift() ?? '', clientAt);

    await host.write(roomId, new Uint8Array());
    await host.write(roomId, new Uint8Array());

    expect(madeFor).toEqual([url, 'https://calm-heron-456.convex.cloud']);
  });

  it('rejects as Convex does when it refuses the room', async () => {
    const refusal = new Error('room-exists');
    const host = convexRoomHost(
      () => url,
      () => ({ mutation: async () => Promise.reject(refusal) }),
    );

    await expect(host.write(roomId, new Uint8Array())).rejects.toBe(refusal);
    expect(host.isNotSetUp(refusal)).toBe(false);
  });

  it('calls nothing to create or to delete, since the write does both or neither', async () => {
    const { clientAt, mutation } = fakeClients();
    const host = convexRoomHost(() => url, clientAt);

    await host.create(roomId);
    await host.delete(roomId);

    expect(mutation).not.toHaveBeenCalled();
  });

  it("says the server isn't set up when the deployment's URL isn't set, on the first step, naming the setting", async () => {
    const { clientAt, madeFor } = fakeClients();
    const host = convexRoomHost(() => dataServiceUrl({}), clientAt);

    const failure = await host.create(roomId).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ConvexNotSetUpError);
    expect(failure).toMatchObject({
      message:
        "Some environment variables are malformed:\n- NEXT_PUBLIC_CONVEX_URL must be the data service's URL, such as https://<name>.convex.cloud, which `npm run data-service` sets on this machine.",
    });
    expect(host.isNotSetUp(failure)).toBe(true);
    expect(madeFor).toEqual([]);
  });

  it("says the server isn't set up when no client can be made for the URL", async () => {
    const host = convexRoomHost(
      () => url,
      () => {
        throw new Error('Provided address was not an absolute URL.');
      },
    );

    const failure = await host.write(roomId, new Uint8Array()).catch((error: unknown) => error);

    expect(host.isNotSetUp(failure)).toBe(true);
  });
});
