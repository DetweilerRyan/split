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
const deps = { key: () => key, newId, subtle: crypto.subtle, alwaysSecure: false };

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
      await passHolder(requestWith(null), deps),
      await passHolder(requestWith(null), deps),
    ];

    expect(first.id).not.toBe(second.id);
    expect(first.setCookie).toMatch(
      new RegExp(
        `^${SECURE_HOLDER_COOKIE}=[\\w-]+\\.[\\w-]+\\.[\\w-]+; Path=/api/room-pass; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure$`,
      ),
    );
  });

  it('gives a browser that sends its cookie back the same id, and the cookie for a year more', async () => {
    const first = await passHolder(requestWith(null), deps);
    const cookie = `theme=dark; ${sentBack(first.setCookie)}; other=1`;
    const again = await passHolder(requestWith(cookie), deps);

    expect(again.id).toBe(first.id);
    expect(again.setCookie).toMatch(/Max-Age=31536000/);
  });

  it('takes the first cookie it signed, when a browser sends several', async () => {
    const first = await passHolder(requestWith(null), deps);
    const [, token = ''] = sentBack(first.setCookie).split('=');
    // One under each name, as after a move to HTTPS, and one that anyone could have set.
    const cookie = `${HOLDER_COOKIE}=a.b.c; ${SECURE_HOLDER_COOKIE}=${token}; ${HOLDER_COOKIE}=${token}`;

    expect((await passHolder(requestWith(cookie), deps)).id).toBe(first.id);
  });

  it('leaves `Secure` off for a page served over plain HTTP, which couldn’t be sent it', async () => {
    const { setCookie } = await passHolder(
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
      const { setCookie } = await passHolder(
        requestWith(null, 'http://10.0.0.7:3000/api/room-pass', more),
        { ...deps, alwaysSecure },
      );

      expect(setCookie).toMatch(new RegExp(`^${SECURE_HOLDER_COOKIE}=.*; Secure$`));
    },
  );

  it('gives a browser that keeps no cookie the id on the last pass it sends', async () => {
    const room = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666');
    const id = newId();
    const last = await signJwt(roomPassClaims(room, id, 0), key, crypto.subtle);
    const forged = await signJwt(
      roomPassClaims(room, id, 0),
      keyOf(newRoomPassKeys().privateKey),
      crypto.subtle,
    );

    expect(
      (await passHolder(requestWith(null, undefined, { [LAST_PASS_HEADER]: last }), deps)).id,
    ).toBe(id);
    expect(
      (await passHolder(requestWith(null, undefined, { [LAST_PASS_HEADER]: forged }), deps)).id,
    ).not.toBe(id);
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
        const room = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666');
        return signJwt(roomPassClaims(room, newId(), 0), key, crypto.subtle);
      },
    ],
    [
      'a token this server signed for an id that isn’t one',
      async () => signJwt({ aud: 'splitsmart-pass-holder', sub: 'everyone' }, key, crypto.subtle),
    ],
  ])('makes a new id for a browser that sends %s', async (_what, value) => {
    const holder = await passHolder(requestWith(`${HOLDER_COOKIE}=${await value()}`), deps);

    expect(holder.id).toMatch(/^urn:split:user:session:/);
    expect(holder.setCookie).toContain(`${SECURE_HOLDER_COOKIE}=`);
  });

  it('takes a cookie whose token was changed for a new browser', async () => {
    const first = await passHolder(requestWith(null), deps);
    const [name, token = ''] = sentBack(first.setCookie).split('=');
    const [head, , signature] = token.split('.');
    const claims = Buffer.from(
      JSON.stringify({ aud: 'splitsmart-pass-holder', sub: newId() }),
    ).toString('base64url');
    const changed = await passHolder(
      requestWith(`${String(name)}=${String(head)}.${claims}.${String(signature)}`),
      deps,
    );

    expect(changed.id).not.toBe(first.id);
  });

  it('fails as the key does, when the server has none', async () => {
    const withoutKey = { ...deps, key: () => keyOf('') };

    await expect(passHolder(requestWith(null), withoutKey)).rejects.toThrow(
      /ROOM_PASS_PRIVATE_KEY/,
    );
  });
});

describe('issuerForHolder', () => {
  const room = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666');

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
