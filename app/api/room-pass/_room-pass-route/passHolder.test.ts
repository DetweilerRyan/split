import { describe, expect, it } from 'vitest';

import { roomIdSchema } from '@/domain/room/roomId';
import { roomPassClaims } from '@/domain/room/roomPass';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import { roomPassKey } from '@/env';
import { signJwt } from '@/utils/signJwt';

import { newRoomPassKeys } from '../../../../scripts/room-pass-keys';
import { HOLDER_COOKIE, issuerForHolder, passHolder } from './passHolder';

function newId() {
  return createSessionUserId(() => crypto.randomUUID());
}

function keyOf(privateKey: string) {
  return roomPassKey({ ROOM_PASS_PRIVATE_KEY: privateKey });
}

const key = keyOf(newRoomPassKeys().privateKey);
const deps = { key: () => key, newId, subtle: crypto.subtle };

function requestWith(cookie: string | null, url = 'https://split.example/api/room-pass') {
  return { url, headers: new Headers(cookie === null ? {} : { cookie }) };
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
        `^${HOLDER_COOKIE}=[\\w-]+\\.[\\w-]+\\.[\\w-]+; Path=/api/room-pass; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure$`,
      ),
    );
  });

  it('gives a browser that sends its cookie back the same id, and no new cookie', async () => {
    const first = await passHolder(requestWith(null), deps);
    const cookie = `theme=dark; ${sentBack(first.setCookie)}; other=1`;

    expect(await passHolder(requestWith(cookie), deps)).toEqual({ id: first.id, setCookie: null });
  });

  it('leaves `Secure` off for a page served over plain HTTP, which couldn’t be sent it', async () => {
    const { setCookie } = await passHolder(
      requestWith(null, 'http://localhost:3000/api/room-pass'),
      deps,
    );

    expect(setCookie).toMatch(/; SameSite=Lax$/);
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

    expect(holder.setCookie).not.toBeNull();
    expect(holder.id).toMatch(/^urn:split:user:session:/);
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
    expect(changed.setCookie).not.toBeNull();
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
    expect(first.setCookie()).toContain(`${HOLDER_COOKIE}=`);
    expect(await again.issue(room)).toBe(pass);
    expect(again.setCookie()).toBeNull();
  });

  it('gives no cookie when no pass was issued, and fails as the issuer did', async () => {
    const failing = { issue: async () => Promise.reject(new Error('no key')) };
    const toHolder = issuerForHolder(requestWith(null), deps, failing);

    await expect(toHolder.issue(room)).rejects.toThrow('no key');
    expect(toHolder.setCookie()).toBeNull();
  });
});
