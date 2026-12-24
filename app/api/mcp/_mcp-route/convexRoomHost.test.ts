import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { roomIdSchema } from '@/domain/room/roomId';

import {
  type ConvexRoomHostDeps,
  ServerNotSetUpError,
  convexRoomHost,
  isServerNotSetUp,
} from './convexRoomHost';

// What the host sends Convex, and what it makes of each answer, over a fake `post`. Its contract
// with the real HTTP API is in convexRoomHost.service.test.ts.

const DEPLOYMENT = 'https://happy-animal-123.convex.cloud';
const roomId = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666');
/** Bytes whose base64 holds `+` and `/`, which base64url would write as `-` and `_`. */
const update = new Uint8Array([0, 1, 127, 128, 251, 255, 254]);

type Post = ConvexRoomHostDeps['post'];

/** What Convex answers: a status and a body, as text. */
type Answer = { readonly status: number; readonly body: string };

/** Convex's answer when `rooms:create` ran. */
const RAN: Answer = { status: 200, body: '{"status":"success","value":null}' };

/** A fake Convex that gives `answer` to each request, recording what it was sent. */
function fakePost(answer: Answer) {
  return vi.fn<Post>(() =>
    Promise.resolve({ status: answer.status, text: () => Promise.resolve(answer.body) }),
  );
}

/** A fake Convex that never answers: each request rejects when its signal aborts, as `fetch` does. */
function fakeSilentPost() {
  return vi.fn<Post>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          reject(init.signal.reason as Error);
        });
      }),
  );
}

/** The host over `post`, with a pass that names its room, and a minute for each call. */
function hostOver(post: Post, changes: Partial<ConvexRoomHostDeps> = {}) {
  return convexRoomHost({
    url: () => DEPLOYMENT,
    pass: (room) => Promise.resolve(`pass-for-${room}`),
    post,
    timeoutMs: 60_000,
    ...changes,
  });
}

/** What the call rejected with, or `undefined` when it resolved. */
function rejection(call: Promise<void>): Promise<unknown> {
  return call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
}

/** The bytes `base64` holds, in standard base64, which `atob` reads and base64url isn't. */
function bytesOf(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

/**
 * The body of a call to a Convex function over HTTP, whose bytes Convex encodes as
 * `{ $bytes: <base64> }`, read here as the bytes they hold.
 */
const sentBody = z.strictObject({
  path: z.string(),
  format: z.string(),
  args: z.strictObject({
    roomId: z.string(),
    update: z.strictObject({ $bytes: z.string().transform(bytesOf) }),
  }),
});

/** The body of each request a fake Convex was sent, from its `calls`, parsed. */
function bodiesSent(calls: readonly (readonly [string, { readonly body: string }])[]) {
  return calls.map(([, init]) => sentBody.parse(JSON.parse(init.body)));
}

describe('convexRoomHost', () => {
  it("posts to the deployment's mutation address, as JSON, with a pass for the room as its bearer token", async () => {
    const post = fakePost(RAN);

    await hostOver(post).create(roomId, update);

    expect(
      post.mock.calls.map(([url, { method, headers }]) => ({ url, method, headers })),
    ).toStrictEqual([
      {
        url: 'https://happy-animal-123.convex.cloud/api/mutation',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer pass-for-${roomId}`,
        },
      },
    ]);
  });

  it('calls rooms:create with the room id and the update, its bytes as Convex encodes them', async () => {
    const post = fakePost(RAN);

    await hostOver(post).create(roomId, update);

    expect(bodiesSent(post.mock.calls)).toStrictEqual([
      { path: 'rooms:create', format: 'json', args: { roomId, update: { $bytes: update } } },
    ]);
  });

  it("sends only the update's own bytes when it is a view into a larger buffer", async () => {
    const post = fakePost(RAN);
    const larger = new Uint8Array([9, 9, ...update, 9]);

    await hostOver(post).create(roomId, larger.subarray(2, 2 + update.length));

    expect(bodiesSent(post.mock.calls).map((body) => body.args.update.$bytes)).toStrictEqual([
      update,
    ]);
  });

  it("reads the deployment's address on each call", async () => {
    const post = fakePost(RAN);
    const addresses = ['http://127.0.0.1:3210', DEPLOYMENT];
    const host = hostOver(post, { url: () => addresses.shift() ?? '' });

    await host.create(roomId, update);
    await host.create(roomId, update);

    expect(post.mock.calls.map(([url]) => url)).toStrictEqual([
      'http://127.0.0.1:3210/api/mutation',
      'https://happy-animal-123.convex.cloud/api/mutation',
    ]);
  });

  it('posts to the deployment’s root when its address ends in a slash', async () => {
    const post = fakePost(RAN);
    const host = hostOver(post, { url: () => 'https://happy-animal-123.convex.cloud/' });

    await host.create(roomId, update);

    expect(post.mock.calls.map(([url]) => url)).toStrictEqual([
      'https://happy-animal-123.convex.cloud/api/mutation',
    ]);
  });

  it('resolves when Convex answers 200 and says the function ran', async () => {
    await expect(hostOver(fakePost(RAN)).create(roomId, update)).resolves.toBeUndefined();
  });

  it.each([
    [
      'says the function failed, with a 200',
      {
        status: 200,
        body: `{"status":"error","errorMessage":"Uncaught Error: Room ${roomId} already exists"}`,
      },
      `Convex answered "200" with "Uncaught Error: Room ${roomId} already exists".`,
    ],
    [
      'says the function failed, with another status',
      { status: 500, body: '{"status":"error","errorMessage":"Your request timed out."}' },
      'Convex answered "500" with "Your request timed out.".',
    ],
    [
      'answers another status than 200',
      { status: 503, body: 'Service Unavailable' },
      'Convex answered "503" with "Service Unavailable".',
    ],
    [
      'says the function ran, with another status than 200',
      { status: 404, body: '{"status":"success"}' },
      String.raw`Convex answered "404" with "{\"status\":\"success\"}".`,
    ],
    [
      "answers a 200 whose body isn't JSON",
      { status: 200, body: '<html>Bad gateway</html>' },
      'Convex answered "200" with "<html>Bad gateway</html>".',
    ],
    [
      "answers a 200 whose JSON doesn't say whether the function ran",
      { status: 200, body: '{"status":"pending"}' },
      String.raw`Convex answered "200" with "{\"status\":\"pending\"}".`,
    ],
    ['answers a 200 with no body', { status: 200, body: '' }, 'Convex answered "200" with "".'],
  ])('rejects with what Convex said when it %s', async (_what, answer, message) => {
    const error = await rejection(hostOver(fakePost(answer)).create(roomId, update));

    expect(error).toBeInstanceOf(Error);
    expect(error).toHaveProperty('message', message);
    expect(isServerNotSetUp(error)).toBe(false);
  });

  it.each([
    [
      'answers 401',
      { status: 401, body: 'Unauthorized' },
      'Convex refused the pass this server signed: Convex answered "401" with "Unauthorized".',
    ],
    [
      'answers 403',
      { status: 403, body: '{"status":"error","errorMessage":"Forbidden"}' },
      'Convex refused the pass this server signed: Convex answered "403" with "Forbidden".',
    ],
    [
      'says the phone has no pass for the room',
      {
        status: 200,
        body: JSON.stringify({
          status: 'error',
          errorMessage: '[Request ID: 1a2b] Server Error',
          errorData: 'no-pass',
        }),
      },
      'Convex refused the pass this server signed: Convex answered "200" with "[Request ID: 1a2b] Server Error".',
    ],
  ])("rejects saying the server isn't set up when Convex %s", async (_what, answer, message) => {
    const error = await rejection(hostOver(fakePost(answer)).create(roomId, update));

    expect(error).toBeInstanceOf(ServerNotSetUpError);
    expect(error).toMatchObject({ name: 'ServerNotSetUpError', message });
    expect(isServerNotSetUp(error)).toBe(true);
  });

  it('says the room exists when Convex refuses for that, whatever text comes with it', async () => {
    const answer = {
      status: 200,
      body: JSON.stringify({
        status: 'error',
        errorMessage: '[Request ID: 1a2b] Server Error',
        errorData: 'room-exists',
      }),
    };
    const error = await rejection(hostOver(fakePost(answer)).create(roomId, update));

    expect(error).toMatchObject({ name: 'Error', message: 'The room already exists.' });
    expect(isServerNotSetUp(error)).toBe(false);
  });

  it('reads no refusal in an error’s text alone', async () => {
    const answer = {
      status: 200,
      body: JSON.stringify({ status: 'error', errorMessage: 'no-pass room-exists' }),
    };
    const error = await rejection(hostOver(fakePost(answer)).create(roomId, update));

    expect(error).toMatchObject({
      name: 'Error',
      message: 'Convex answered "200" with "no-pass room-exists".',
    });
  });

  it('rejects with the error the address gave, unchanged, asking for no pass and posting nothing', async () => {
    const post = fakePost(RAN);
    const pass = vi.fn<ConvexRoomHostDeps['pass']>(() => Promise.resolve('pass'));
    const noAddress = new ServerNotSetUpError('NEXT_PUBLIC_CONVEX_URL must be a URL.');
    const host = hostOver(post, {
      url: () => {
        throw noAddress;
      },
      pass,
    });

    expect(await rejection(host.create(roomId, update))).toBe(noAddress);
    expect(pass).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('rejects with the error the pass gave, unchanged, posting nothing', async () => {
    const post = fakePost(RAN);
    const noKey = new ServerNotSetUpError('ROOM_PASS_PRIVATE_KEY must be the private key.');
    const pass = vi.fn<ConvexRoomHostDeps['pass']>(() => Promise.reject(noKey));

    expect(await rejection(hostOver(post, { pass }).create(roomId, update))).toBe(noKey);
    expect(pass.mock.calls).toStrictEqual([[roomId]]);
    expect(post).not.toHaveBeenCalled();
  });

  it("rejects with the request's own error, unchanged, when Convex can't be reached", async () => {
    const unreachable = new TypeError('fetch failed');
    const post = vi.fn<Post>(() => Promise.reject(unreachable));

    const error = await rejection(hostOver(post).create(roomId, update));

    expect(error).toBe(unreachable);
    expect(isServerNotSetUp(error)).toBe(false);
  });

  it('gives each request a signal that times out after the time the host was given, and no sooner', async () => {
    const answering = fakePost(RAN);
    await hostOver(answering, { timeoutMs: 60_000 }).create(roomId, update);
    const slow = answering.mock.calls[0]?.[1].signal;
    const silent = fakeSilentPost();

    const error = await rejection(hostOver(silent, { timeoutMs: 20 }).create(roomId, update));

    expect(error).toMatchObject({ name: 'TimeoutError' });
    expect(silent.mock.calls[0]?.[1].signal.aborted).toBe(true);
    // The minute-long call's signal, made before the 20 ms one, is still good.
    expect(slow?.aborted).toBe(false);
  });
});

describe('isServerNotSetUp', () => {
  it("says a ServerNotSetUpError means the server isn't set up", () => {
    expect(isServerNotSetUp(new ServerNotSetUpError('no key'))).toBe(true);
  });

  it.each([
    ['another error', new Error('fetch failed')],
    ['a timeout', new DOMException('The operation was aborted due to timeout', 'TimeoutError')],
    ['text', 'ServerNotSetUpError'],
    ['nothing', undefined],
  ])("says %s doesn't", (_what, error) => {
    expect(isServerNotSetUp(error)).toBe(false);
  });
});
