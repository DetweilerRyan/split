import { describe, expect, it } from 'vitest';
import { parseSessionUserId } from '../domain/user/sessionUserId';
import {
  LIVEBLOCKS_AUTH_PATH,
  SESSION_USER_ID_KEY,
  liveblocksAuthEndpoint,
  sessionUserId,
} from './liveblocksAuth';

const keptId = 'urn:split:user:session:9a8b7c6d-5555-4666-9777-888899990000';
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
  it('reads the id kept on this device', () => {
    expect(sessionUserId(() => fakeStorage({ [SESSION_USER_ID_KEY]: keptId }))).toBe(keptId);
  });

  it('makes an id the first time, and keeps it for the next', () => {
    const storage = fakeStorage();

    const made = sessionUserId(() => storage);

    expect(parseSessionUserId(made)).toBe(made);
    expect(storage.items.get(SESSION_USER_ID_KEY)).toBe(made);
    expect(sessionUserId(() => storage)).toBe(made);
  });

  it('makes a different id on each device', () => {
    expect(sessionUserId(() => fakeStorage())).not.toBe(sessionUserId(() => fakeStorage()));
  });

  it("replaces a kept value that isn't a session user id", () => {
    const storage = fakeStorage({ [SESSION_USER_ID_KEY]: 'anonymous' });

    const made = sessionUserId(() => storage);

    expect(parseSessionUserId(made)).toBe(made);
    expect(storage.items.get(SESSION_USER_ID_KEY)).toBe(made);
  });

  it("still makes an id when storage can't be reached, as when the browser blocks site data", () => {
    const made = sessionUserId(() => {
      throw new DOMException('Access is denied for this document.', 'SecurityError');
    });

    expect(parseSessionUserId(made)).toBe(made);
  });

  it('still makes an id when storage refuses to keep it', () => {
    const made = sessionUserId(() => fakeStorage({}, true));

    expect(parseSessionUserId(made)).toBe(made);
  });
});

describe('liveblocksAuthEndpoint', () => {
  /** A token route that answers `response`, recording each request it's sent. */
  function tokenRoute(response: () => Response) {
    const requests: { readonly url: string; readonly init: RequestInit | undefined }[] = [];
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a fake of fetch takes fetch's own parameter types, which the DOM declares mutable.
    function fetcher(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      requests.push({ url: input instanceof Request ? input.url : input.toString(), init });
      return Promise.resolve(response());
    }
    return { fetcher, requests };
  }

  it("asks the token route for the room's token, naming this device's user, and answers with it", async () => {
    const { fetcher, requests } = tokenRoute(() => Response.json({ token: 'the token' }));
    const storage = fakeStorage({ [SESSION_USER_ID_KEY]: keptId });

    const result = await liveblocksAuthEndpoint(fetcher, () => storage)(roomId);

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

  it.each([400, 403, 404, 405, 413])(
    'refuses for good when the route answers %i',
    async (status) => {
      const { fetcher } = tokenRoute(() => new Response('Not a room', { status }));

      const result = await liveblocksAuthEndpoint(fetcher, () => fakeStorage())(roomId);

      expect(result).toStrictEqual({ error: 'forbidden', reason: 'Not a room' });
    },
  );

  it.each([429, 500, 503])(
    'rejects, so the client tries again, when the route answers %i',
    async (status) => {
      const { fetcher } = tokenRoute(() => new Response('Try again', { status }));

      await expect(liveblocksAuthEndpoint(fetcher, () => fakeStorage())(roomId)).rejects.toThrow(
        `The token route answered ${String(status)}: Try again`,
      );
    },
  );
});
