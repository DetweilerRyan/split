import { describe, expect, it, vi } from 'vitest';

import { parseSessionUserId } from '@/domain/user/sessionUserId';

import {
  type RoomPassRequestDeps,
  SESSION_USER_ID_KEY,
  roomPassRequest,
  sessionUserId,
} from './roomPassRequest';

const keptId = 'urn:split:user:session:9a8b7c6d-5555-4666-9777-888899990000';
const uuid = '3f2b1c4d-1111-4222-8333-444455556666';
const madeId = `urn:split:user:session:${uuid}`;

/** A UUID source that makes `uuid` each time. */
function randomUUID() {
  return uuid;
}
const roomId = 'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666';

/** `localStorage` in memory, holding `kept`, or refusing every write when `full`. */
function fakeStorage(kept: Readonly<Record<string, string>> = {}, full = false) {
  const items = new Map(Object.entries(kept));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      items.set(key, value);
    },
  };
}

describe('sessionUserId', () => {
  // The key is kept on devices: under another, a device that already has an id would make a new
  // one, and the server would count it as another user.
  it('reads the id an earlier visit kept under splitsmart-session-user-id', () => {
    expect(
      sessionUserId({
        storage: () => fakeStorage({ 'splitsmart-session-user-id': keptId }),
        randomUUID,
      }),
    ).toBe(keptId);
  });

  it('reads the id kept on this device, making none', () => {
    const neverCalled = vi.fn(randomUUID);
    expect(
      sessionUserId({
        storage: () => fakeStorage({ [SESSION_USER_ID_KEY]: keptId }),
        randomUUID: neverCalled,
      }),
    ).toBe(keptId);
    expect(neverCalled).not.toHaveBeenCalled();
  });

  it('makes an id from the UUID source the first time, and keeps it for the next', () => {
    const storage = fakeStorage();

    const made = sessionUserId({ storage: () => storage, randomUUID });

    expect(made).toBe(madeId);
    expect(parseSessionUserId(made)).toBe(made);
    expect(storage.items.get(SESSION_USER_ID_KEY)).toBe(made);
    expect(
      sessionUserId({
        storage: () => storage,
        randomUUID: () => '9a8b7c6d-5555-4666-9777-888899990000',
      }),
    ).toBe(made);
  });

  it("replaces a kept value that isn't a session user id", () => {
    const storage = fakeStorage({ [SESSION_USER_ID_KEY]: 'anonymous' });

    const made = sessionUserId({ storage: () => storage, randomUUID });

    expect(made).toBe(madeId);
    expect(storage.items.get(SESSION_USER_ID_KEY)).toBe(made);
  });

  it("still makes an id when storage can't be reached, as when the browser blocks site data", () => {
    const made = sessionUserId({
      storage: () => {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
      randomUUID,
    });

    expect(made).toBe(madeId);
  });

  it('still makes an id when storage refuses to keep it', () => {
    const made = sessionUserId({ storage: () => fakeStorage({}, true), randomUUID });

    expect(made).toBe(madeId);
  });
});

/** What the pass route is sent. */
type RouteRequest = Parameters<RoomPassRequestDeps['fetch']>[1];

describe('roomPassRequest', () => {
  /** The pass route, answering `response`, and each request it was sent. */
  function passRoute(response: () => Response) {
    const requests: { readonly url: string; readonly init: RouteRequest }[] = [];
    function fetcher(url: string, init: RouteRequest) {
      requests.push({ url, init });
      return Promise.resolve(response());
    }
    return { fetcher, requests };
  }

  /** What asks the route `fetch` reaches for a pass to the room, from a device that kept `keptId`. */
  function askingThrough(fetch: RoomPassRequestDeps['fetch']) {
    return roomPassRequest(roomId, {
      fetch,
      storage: () => fakeStorage({ [SESSION_USER_ID_KEY]: keptId }),
      randomUUID,
    });
  }

  // Next serves app/api/room-pass/route.ts at this path, from the folder's name.
  it("asks the route at /api/room-pass for the room's pass, naming this device's user, and gives the pass it answers", async () => {
    const route = passRoute(() => Response.json({ token: 'the pass' }));
    const { signal } = new AbortController();

    const answer = await askingThrough(route.fetcher)({ last: null, signal });

    expect(answer).toStrictEqual({ status: 'issued', token: 'the pass' });
    expect(route.requests).toStrictEqual([
      {
        url: '/api/room-pass',
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ room: roomId, userId: keptId }),
          signal,
        },
      },
    ]);
  });

  it("sends the phone's last pass in the x-room-pass header once it has one", async () => {
    const route = passRoute(() => Response.json({ token: 'the next pass' }));
    const { signal } = new AbortController();

    await askingThrough(route.fetcher)({ last: 'the last pass', signal });

    expect(route.requests.map(({ init }) => init)).toStrictEqual([
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-room-pass': 'the last pass' },
        body: JSON.stringify({ room: roomId, userId: keptId }),
        signal,
      },
    ]);
  });

  it('gives each request the signal it was asked with, so one that hangs can be ended', async () => {
    const route = passRoute(() => Response.json({ token: 'the pass' }));
    const ask = askingThrough(route.fetcher);
    const first = new AbortController().signal;
    const second = new AbortController().signal;

    await ask({ last: null, signal: first });
    await ask({ last: null, signal: second });

    // By identity: two signals that haven't ended are equal by what they hold.
    expect(route.requests[0]?.init.signal).toBe(first);
    expect(route.requests[1]?.init.signal).toBe(second);
  });

  it('asks as the user the device keeps, making one the first time and keeping it for the next request', async () => {
    const route = passRoute(() => Response.json({ token: 'the pass' }));
    const storage = fakeStorage();
    const ask = roomPassRequest(roomId, {
      fetch: route.fetcher,
      storage: () => storage,
      randomUUID,
    });
    const { signal } = new AbortController();

    await ask({ last: null, signal });
    await ask({ last: null, signal });

    expect(storage.items.get(SESSION_USER_ID_KEY)).toBe(madeId);
    expect(route.requests.map(({ init }) => init)).toStrictEqual([
      expect.objectContaining({ body: JSON.stringify({ room: roomId, userId: madeId }) }),
      expect.objectContaining({ body: JSON.stringify({ room: roomId, userId: madeId }) }),
    ]);
  });

  it.each([400, 403, 404, 405, 413])(
    'gives a refusal for good, with its reason, when the route answers %i',
    async (status) => {
      const route = passRoute(() => new Response('Not a room', { status }));

      const answer = await askingThrough(route.fetcher)({
        last: null,
        signal: new AbortController().signal,
      });

      expect(answer).toStrictEqual({ status: 'refused', reason: 'Not a room' });
    },
  );

  it.each([429, 500, 503])(
    'rejects, so the keeper asks again, when the route answers %i',
    async (status) => {
      const route = passRoute(() => new Response('Try again', { status }));

      await expect(
        askingThrough(route.fetcher)({ last: null, signal: new AbortController().signal }),
      ).rejects.toThrow(`The token route answered "${String(status)}" with "Try again".`);
    },
  );

  it('rejects when the request never reaches the route, as when the phone is offline', async () => {
    const offline = new TypeError('Failed to fetch');
    const ask = roomPassRequest(roomId, {
      fetch: () => Promise.reject(offline),
      storage: () => fakeStorage(),
      randomUUID,
    });

    await expect(ask({ last: null, signal: new AbortController().signal })).rejects.toBe(offline);
  });
});
