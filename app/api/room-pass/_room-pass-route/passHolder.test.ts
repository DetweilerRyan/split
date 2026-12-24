import { describe, expect, it } from 'vitest';

import { roomIdSchema } from '@/domain/room/roomId';
import { LAST_PASS_HEADER, roomPassClaims } from '@/domain/room/roomPass';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import { roomPassKey } from '@/env';
import { signJwt } from '@/utils/signJwt';

import { newRoomPassKeys } from '../../../../scripts/room-pass-keys';
import {
  HOLDER_COOKIE,
  SECURE_HOLDER_COOKIE,
  isCrossSite,
  issuerForHolder,
  passHolder,
} from './passHolder';

function newId() {
  return createSessionUserId(() => crypto.randomUUID());
}

function keyOf(privateKey: string) {
  return roomPassKey({ ROOM_PASS_PRIVATE_KEY: privateKey });
}

const key = keyOf(newRoomPassKeys().privateKey);
const NOW = 1_800_000_000_000;
const deps = { key: () => key, newId, subtle: crypto.subtle, alwaysSecure: false, now: () => NOW };
const room = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666');
const otherRoom = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-000000000000');

/** The holder of a request for a pass to the room. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a request's `Headers` and Web Crypto are the platform's types, which aren't readonly.
function holderOf(request: ReturnType<typeof requestWith>, given: typeof deps = deps) {
  return passHolder(request, given, room);
}

function requestWith(
  cookie: string | null,
  url = 'https://split.example/api/room-pass',
  more: Readonly<Record<string, string>> = {},
) {
  return { url, headers: new Headers({ ...(cookie === null ? {} : { cookie }), ...more }) };
}

/** The cookie a browser would send back after being given `setCookie`. */
function sentBack(setCookie: string | null): string {
  return setCookie?.split(';')[0] ?? '';
}

describe('passHolder', () => {
  it('makes a browser with no cookie a new id, and a cookie only this route is sent', async () => {
    const [first, second] = [
      await holderOf(requestWith(null), deps),
      await holderOf(requestWith(null), deps),
    ];

    expect(first.id).not.toBe(second.id);
    expect(first.setCookie).toMatch(
      new RegExp(
        `^${SECURE_HOLDER_COOKIE}=[\\w-]+\\.[\\w-]+\\.[\\w-]+; Path=/api/room-pass; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure$`,
      ),
    );
  });

  it('gives a browser that sends its cookie back the same id, and the cookie for a year more', async () => {
    const first = await holderOf(requestWith(null), deps);
    const cookie = `theme=dark; ${sentBack(first.setCookie)}; other=1`;
    const again = await holderOf(requestWith(cookie), deps);

    expect(again.id).toBe(first.id);
    expect(again.setCookie).toMatch(/Max-Age=31536000/);
  });

  it('takes the first cookie it signed, when a browser sends several', async () => {
    const first = await holderOf(requestWith(null));
    const [, token = ''] = sentBack(first.setCookie).split('=');
    const cookie = `${SECURE_HOLDER_COOKIE}=a.b.c; ${SECURE_HOLDER_COOKIE}=${token}`;

    expect((await holderOf(requestWith(cookie))).id).toBe(first.id);
  });

  it('reads only the `__Secure-` cookie over HTTPS, since anyone on the network can set the plain one', async () => {
    const [victim, attacker] = [
      await holderOf(requestWith(null)),
      await holderOf(requestWith(null)),
    ];
    const [, planted = ''] = sentBack(attacker.setCookie).split('=');
    const cookie = `${HOLDER_COOKIE}=${planted}; ${sentBack(victim.setCookie)}`;

    expect((await holderOf(requestWith(cookie))).id).toBe(victim.id);
    expect((await holderOf(requestWith(`${HOLDER_COOKIE}=${planted}`))).id).not.toBe(attacker.id);
  });

  it('gives a browser over plain HTTP, as in development, the same id for its plain cookie', async () => {
    const local = 'http://localhost:3000/api/room-pass';
    const first = await holderOf(requestWith(null, local));

    expect(sentBack(first.setCookie)).toMatch(new RegExp(`^${HOLDER_COOKIE}=`));
    expect((await holderOf(requestWith(sentBack(first.setCookie), local))).id).toBe(first.id);
  });

  it('leaves `Secure` off for a page served over plain HTTP, which couldn’t be sent it', async () => {
    const { setCookie } = await holderOf(
      requestWith(null, 'http://localhost:3000/api/room-pass'),
      deps,
    );

    expect(setCookie).toMatch(new RegExp(`^${HOLDER_COOKIE}=.*; SameSite=Lax$`));
  });

  it.each([
    ['a proxy says the browser used HTTPS', { 'x-forwarded-proto': 'https, http' }, false],
    ['every page is served over HTTPS', {}, true],
  ])(
    'keeps `Secure` on a request passed on over plain HTTP, when %s',
    async (_what, more, alwaysSecure) => {
      const { setCookie } = await holderOf(
        requestWith(null, 'http://10.0.0.7:3000/api/room-pass', more),
        { ...deps, alwaysSecure },
      );

      expect(setCookie).toMatch(new RegExp(`^${SECURE_HOLDER_COOKIE}=.*; Secure$`));
    },
  );

  describe('for a browser that keeps no cookie', () => {
    const id = newId();
    const seconds = Math.floor(NOW / 1000);
    function withLast(last: string) {
      return holderOf(requestWith(null, undefined, { [LAST_PASS_HEADER]: last }));
    }
    function passOf(claims: object, signedWith = key) {
      return signJwt({ ...roomPassClaims(room, id, NOW), ...claims }, signedWith, crypto.subtle);
    }

    it('gives the id on the last pass it sends for the room, though it ended within the day', async () => {
      expect((await withLast(await passOf({}))).id).toBe(id);
      // As a phone sends that slept past its pass.
      expect((await withLast(await passOf({ exp: seconds - 23 * 3600 }))).id).toBe(id);
    });

    it('gives no cookie for an id it took from a pass, which would count for every room, for a year', async () => {
      expect((await withLast(await passOf({}))).setCookie).toBeNull();
    });

    it('goes by its cookie over the last pass it sends, and keeps the cookie', async () => {
      const first = await holderOf(requestWith(null));
      const both = await holderOf(
        requestWith(sentBack(first.setCookie), undefined, { [LAST_PASS_HEADER]: await passOf({}) }),
      );

      expect(both.id).toBe(first.id);
      expect(both.setCookie).toContain(`${SECURE_HOLDER_COOKIE}=`);
    });

    it.each<readonly [string, () => Promise<string>]>([
      ['another key signed', async () => passOf({}, keyOf(newRoomPassKeys().privateKey))],
      ['ended over a day ago', async () => passOf({ exp: seconds - 25 * 3600 })],
      ['is for another room', async () => passOf({ room: otherRoom })],
      ['is for another service', async () => passOf({ aud: 'another-service' })],
      [
        'is the cookie’s token, which is for something else',
        async () => signJwt({ aud: 'splitsmart-pass-holder', sub: id }, key, crypto.subtle),
      ],
    ])('makes a new id when the pass it sends %s', async (_what, last) => {
      expect((await withLast(await last())).id).not.toBe(id);
    });
  });

  it.each<readonly [string, () => Promise<string>]>([
    ['an id it picked, unsigned', async () => Promise.resolve(newId())],
    ['text that isn’t a token', async () => Promise.resolve('a.b.c')],
    ['nothing', async () => Promise.resolve('')],
    [
      'a token another key signed',
      async () =>
        signJwt(
          { aud: 'splitsmart-pass-holder', sub: newId() },
          keyOf(newRoomPassKeys().privateKey),
          crypto.subtle,
        ),
    ],
    [
      'a room pass this server signed, which is for something else',
      async () => {
        return signJwt(roomPassClaims(room, newId(), 0), key, crypto.subtle);
      },
    ],
    [
      'a token this server signed for an id that isn’t one',
      async () => signJwt({ aud: 'splitsmart-pass-holder', sub: 'everyone' }, key, crypto.subtle),
    ],
  ])('makes a new id for a browser that sends %s', async (_what, value) => {
    const holder = await holderOf(requestWith(`${HOLDER_COOKIE}=${await value()}`), deps);

    expect(holder.id).toMatch(/^urn:split:user:session:/);
    expect(holder.setCookie).toContain(`${SECURE_HOLDER_COOKIE}=`);
  });

  it('takes a cookie whose token was changed for a new browser', async () => {
    const first = await holderOf(requestWith(null), deps);
    const [name, token = ''] = sentBack(first.setCookie).split('=');
    const [head, , signature] = token.split('.');
    const claims = Buffer.from(
      JSON.stringify({ aud: 'splitsmart-pass-holder', sub: newId() }),
    ).toString('base64url');
    const changed = await holderOf(
      requestWith(`${String(name)}=${String(head)}.${claims}.${String(signature)}`),
      deps,
    );

    expect(changed.id).not.toBe(first.id);
  });

  it('fails as the key does, when the server has none', async () => {
    const withoutKey = { ...deps, key: () => keyOf('') };

    await expect(holderOf(requestWith(null), withoutKey)).rejects.toThrow(/ROOM_PASS_PRIVATE_KEY/);
  });
});

describe('issuerForHolder', () => {
  it('issues a pass to the browser’s own id, and gives a new browser its cookie', async () => {
    const issued: string[] = [];
    const issuer = {
      issue: async (_room: string, id: string) => {
        issued.push(id);
        return Promise.resolve(`pass for ${id}`);
      },
    };
    const first = issuerForHolder(requestWith(null), deps, issuer);
    expect(first.setCookie()).toBeNull();
    const pass = await first.issue(room);
    const again = issuerForHolder(requestWith(sentBack(first.setCookie())), deps, issuer);

    expect(pass).toBe(`pass for ${String(issued[0])}`);
    expect(first.setCookie()).toContain(`${SECURE_HOLDER_COOKIE}=`);
    expect(await again.issue(room)).toBe(pass);
    expect(again.setCookie()).toContain(`${SECURE_HOLDER_COOKIE}=`);
  });

  it('gives no cookie when no pass was issued, and fails as the issuer did', async () => {
    const failing = { issue: async () => Promise.reject(new Error('no key')) };
    const toHolder = issuerForHolder(requestWith(null), deps, failing);

    await expect(toHolder.issue(room)).rejects.toThrow('no key');
    expect(toHolder.setCookie()).toBeNull();
  });
});

describe('isCrossSite', () => {
  it.each([
    ['cross-site', true],
    ['same-origin', false],
    ['same-site', false],
    ['none', false],
  ])('says whether a request the browser calls %s came from another site', (site, expected) => {
    expect(isCrossSite({ headers: new Headers({ 'sec-fetch-site': site }) })).toBe(expected);
  });

  it('lets through a request that doesn’t say, as an older browser’s', () => {
    expect(isCrossSite({ headers: new Headers() })).toBe(false);
  });
});
