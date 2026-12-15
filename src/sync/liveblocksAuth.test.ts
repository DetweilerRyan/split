import { describe, expect, it, vi } from 'vitest';

import { parseSessionUserId } from '@/domain/user/sessionUserId';

import {
  type LiveblocksAuthEndpointDeps,
  LIVEBLOCKS_AUTH_PATH,
  SESSION_USER_ID_KEY,
  liveblocksAuthEndpoint,
  sessionUserId,
} from './liveblocksAuth';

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
  // one, and Liveblocks would count it as another user.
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

describe('liveblocksAuthEndpoint', () => {
  /** A token route that answers `response`, recording each request it's sent. */
  function tokenRoute(response: () => Response) {
    const requests: { readonly url: string; readonly init: unknown }[] = [];
    function fetcher(url: string, init: Parameters<LiveblocksAuthEndpointDeps['fetch']>[1]) {
      requests.push({ url, init });
      return Promise.resolve(response());
    }
    return { fetcher, requests };
  }

  it("asks the token route for the room's token, naming this device's user, and answers with it", async () => {
    const { fetcher, requests } = tokenRoute(() => Response.json({ token: 'the token' }));
    const storage = fakeStorage({ [SESSION_USER_ID_KEY]: keptId });

    const result = await liveblocksAuthEndpoint({
      fetch: fetcher,
      storage: () => storage,
      randomUUID,
    })(roomId);

    expect(result).toStrictEqual({ token: 'the token' });
    expect(requests).toStrictEqual([
      {
        url: LIVEBLOCKS_AUTH_PATH,
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ room: roomId, userId: keptId }),
        },
      },
    ]);
  });

  // Next serves app/api/liveblocks-auth/route.ts at this path, from the folder's name.
  it('asks the route the app serves at /api/liveblocks-auth', async () => {
    const { fetcher, requests } = tokenRoute(() => Response.json({ token: 'the token' }));

    await liveblocksAuthEndpoint({ fetch: fetcher, storage: () => fakeStorage(), randomUUID })(
      roomId,
    );

    expect(requests.map(({ url }) => url)).toStrictEqual(['/api/liveblocks-auth']);
  });

  it.each([400, 403, 404, 405, 413])(
    'refuses for good when the route answers %i',
    async (status) => {
      const { fetcher } = tokenRoute(() => new Response('Not a room', { status }));

      const result = await liveblocksAuthEndpoint({
        fetch: fetcher,
        storage: () => fakeStorage(),
        randomUUID,
      })(roomId);

      expect(result).toStrictEqual({ error: 'forbidden', reason: 'Not a room' });
    },
  );

  it.each([429, 500, 503])(
    'rejects, so the client tries again, when the route answers %i',
    async (status) => {
      const { fetcher } = tokenRoute(() => new Response('Try again', { status }));

      await expect(
        liveblocksAuthEndpoint({ fetch: fetcher, storage: () => fakeStorage(), randomUUID })(
          roomId,
        ),
      ).rejects.toThrow(`The token route answered "${String(status)}" with "Try again".`);
    },
  );
});
