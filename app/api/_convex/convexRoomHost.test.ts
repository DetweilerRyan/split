import { ConvexError } from 'convex/values';
import { describe, expect, it, vi } from 'vitest';

import { createRoomId } from '@/domain/room/roomId';
import { dataServiceUrl } from '@/env';

import { RoomHostNotSetUpError, convexRoomHost } from './convexRoomHost';

const roomId = createRoomId(() => 'f47ac10b-58cc-4372-a567-0e02b2c3d479');
const url = 'https://happy-otter-123.convex.cloud';

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the platform's own types, which the rule doesn't take as readonly.
type Send = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** The data service's answer to a call it took. */
function taken(): Response {
  return Response.json({ status: 'success', value: null });
}

/** A `fetch` that answers each request with `answer`, and records what it was asked. */
function fakeFetch(answer: () => Response = taken) {
  const asked: { readonly url: string; readonly body: unknown; readonly signal: unknown }[] = [];
  const send = vi.fn<Send>(async (input, init) => {
    asked.push({
      url: input instanceof Request ? input.url : input.toString(),
      body: JSON.parse(typeof init?.body === 'string' ? init.body : 'null'),
      signal: init?.signal,
    });
    return Promise.resolve(answer());
  });
  return { send, asked };
}

function host(send: Send, readUrl: () => string = () => url, callWithinMs = 8000) {
  return convexRoomHost({ readUrl, fetch: send }, { callWithinMs });
}

describe('a room host on the data service', () => {
  it('makes the room and writes the receipt in one call to `rooms:create`, as exactly the bytes given', async () => {
    const { send, asked } = fakeFetch();
    // A view of part of a larger buffer, as an encoder may give.
    const update = new Uint8Array([9, 1, 2, 3, 9]).subarray(1, 4);

    await host(send).write(roomId, update);

    expect(asked.map(({ url: sentTo, body }) => ({ sentTo, body }))).toEqual([
      {
        sentTo: `${url}/api/mutation`,
        body: {
          path: 'rooms:create',
          format: 'convex_encoded_json',
          // The bytes 1, 2, 3 in base64, as Convex sends bytes.
          args: [{ roomId, update: { $bytes: 'AQID' } }],
        },
      },
    ]);
  });

  it('gives a call up once it has taken as long as it may', async () => {
    // A request that is answered only by its signal ending it.
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the platform's own types, which the rule doesn't take as readonly.
    async function send(_input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const reason: unknown = init.signal?.reason;
          reject(reason instanceof Error ? reason : new Error('The request was ended.'));
        });
      });
    }

    await expect(host(send, () => url, 1).write(roomId, new Uint8Array())).rejects.toMatchObject({
      message: 'The data service took too long to answer',
      cause: { name: 'TimeoutError' },
    });
  });

  it("doesn't give up a call that is answered in time", async () => {
    const { send, asked } = fakeFetch();

    await host(send).write(roomId, new Uint8Array());

    expect(asked[0]?.signal).toMatchObject({ aborted: false });
  });

  it('reads the URL on each call, so a build needs no settings', async () => {
    const { send, asked } = fakeFetch();
    const urls = [url, 'https://calm-heron-456.convex.cloud'];
    const rooms = host(send, () => urls.shift() ?? '');

    await rooms.write(roomId, new Uint8Array());
    await rooms.write(roomId, new Uint8Array());

    expect(asked.map((request) => request.url)).toEqual([
      `${url}/api/mutation`,
      'https://calm-heron-456.convex.cloud/api/mutation',
    ]);
  });

  it('rejects with the code the data service refuses the room with, in quotes', async () => {
    // As Convex answers a function that threw a `ConvexError`.
    const { send } = fakeFetch(() =>
      Response.json(
        { status: 'error', errorMessage: 'refused', errorData: 'room-exists' },
        { status: 560 },
      ),
    );
    const rooms = host(send);

    const failure = await rooms.write(roomId, new Uint8Array()).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: 'The data service refused the room: "room-exists"',
      cause: { data: 'room-exists' },
    });
    expect(failure).toHaveProperty('cause', expect.any(ConvexError));
    expect(rooms.isNotSetUp(failure)).toBe(false);
  });

  it('rejects with what a refusal carries as JSON, when that is no code', async () => {
    const { send } = fakeFetch(() =>
      Response.json(
        { status: 'error', errorMessage: 'refused', errorData: { code: 'room-exists', tries: 2 } },
        { status: 560 },
      ),
    );

    await expect(host(send).write(roomId, new Uint8Array())).rejects.toMatchObject({
      message: 'The data service refused the room: "{"code":"room-exists","tries":2}"',
    });
  });

  it('cuts a long code short, and gives its length', async () => {
    const { send } = fakeFetch(() =>
      Response.json(
        { status: 'error', errorMessage: 'refused', errorData: 'x'.repeat(200) },
        { status: 560 },
      ),
    );

    await expect(host(send).write(roomId, new Uint8Array())).rejects.toMatchObject({
      message: `The data service refused the room: "${'x'.repeat(80)}…" (200 characters)`,
    });
  });

  it("rejects without the service's response when a call fails some other way", async () => {
    const { send } = fakeFetch(
      () => new Response('<html>502 from a proxy</html>', { status: 502 }),
    );

    const failure = await host(send)
      .write(roomId, new Uint8Array())
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: 'The data service failed',
      cause: { message: '<html>502 from a proxy</html>' },
    });
  });

  it('calls nothing to create or to delete, since the write does both or neither', async () => {
    const { send } = fakeFetch();
    const rooms = host(send);

    await rooms.create(roomId);
    await rooms.delete(roomId);

    expect(send).not.toHaveBeenCalled();
  });

  it("says the server isn't set up when the URL isn't set, on the first step, naming the setting", async () => {
    const { send } = fakeFetch();
    const rooms = host(send, () => dataServiceUrl({}));

    const failure = await rooms.create(roomId).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RoomHostNotSetUpError);
    expect(failure).toMatchObject({
      message:
        "Some environment variables are malformed:\n- NEXT_PUBLIC_CONVEX_URL must be the data service's URL, such as https://<name>.convex.cloud. `npm run data-service` sets it on this machine, and the deploy step sets it on Vercel.",
    });
    expect(rooms.isNotSetUp(failure)).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it("says the server isn't set up when the URL is no address a client can be made for", async () => {
    const rooms = host(fakeFetch().send, () => 'not a url');

    const failure = await rooms.write(roomId, new Uint8Array()).catch((error: unknown) => error);

    expect(rooms.isNotSetUp(failure)).toBe(true);
  });
});
