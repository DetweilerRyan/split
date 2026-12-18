import { createPublicKey, verify } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { es256PrivateKeySchema, readSignedJwt, signJwt } from './signJwt';

// RFC 7515's example ES256 key, from its appendix A.3.1.
const key = es256PrivateKeySchema.parse({
  kty: 'EC',
  crv: 'P-256',
  kid: 'the-key',
  x: 'f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU',
  y: 'x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0',
  d: 'jpsQnnGQmL-YBIffH1136cspYG6-0iY7X1fCE9-E9LI',
});

function decoded(part: string | undefined): unknown {
  return JSON.parse(Buffer.from(part ?? '', 'base64url').toString());
}

describe('signJwt', () => {
  it('says the claims, under a header naming the key, and signs both', async () => {
    const claims = { sub: 'Zoë 🍟', exp: 1_800_000_000 };
    const token = await signJwt(claims, key, crypto.subtle);

    expect(token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    const [header, payload, signature] = token.split('.');
    expect(decoded(header)).toStrictEqual({ alg: 'ES256', typ: 'JWT', kid: 'the-key' });
    expect(decoded(payload)).toStrictEqual(claims);
    const { kty, crv, x, y } = key;
    const publicKey = createPublicKey({ key: { kty, crv, x, y }, format: 'jwk' });
    const signedBy = { key: publicKey, dsaEncoding: 'ieee-p1363' } as const;
    const bytes = Buffer.from(signature ?? '', 'base64url');
    expect(verify('sha256', Buffer.from(`${header}.${payload}`), signedBy, bytes)).toBe(true);
  });
});

describe('readSignedJwt', () => {
  /** A key made for this test, and used nowhere else. */
  async function anotherKey() {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
    ]);
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    return es256PrivateKeySchema.parse({ ...jwk, kid: 'another' });
  }
  function encoded(value: string): string {
    return Buffer.from(value).toString('base64url');
  }

  it('gives back what a token this key signed claims', async () => {
    const claims = { sub: 'Zoë 🍟', exp: 1_800_000_000 };
    const token = await signJwt(claims, key, crypto.subtle);

    expect(await readSignedJwt(token, key, crypto.subtle)).toEqual(claims);
  });

  it('gives null for a token another key signed, or one changed since it was signed', async () => {
    const token = await signJwt({ sub: 'a' }, key, crypto.subtle);
    const [header = '', , signature = ''] = token.split('.');
    const changed = `${header}.${encoded('{"sub":"b"}')}.${signature}`;

    expect(await readSignedJwt(token, await anotherKey(), crypto.subtle)).toBeNull();
    expect(await readSignedJwt(changed, key, crypto.subtle)).toBeNull();
  });

  it.each(['', 'a.b', 'a.b.c', 'a.b.c.d', 'a.b!.c', 'a.bcdef.c', 'a.b.cdefg'])(
    'gives null, and doesn’t throw, for text that isn’t a token: "%s"',
    async (text) => {
      expect(await readSignedJwt(text, key, crypto.subtle)).toBeNull();
    },
  );

  it('gives null for a token with a part too many, though its first three are signed', async () => {
    const token = await signJwt({ sub: 'a' }, key, crypto.subtle);

    expect(await readSignedJwt(`${token}.more`, key, crypto.subtle)).toBeNull();
  });

  it('gives null for signed claims that aren’t JSON', async () => {
    // Signed as signJwt signs, over claims no JSON reader takes.
    const signer = await crypto.subtle.importKey(
      'jwk',
      { kty: key.kty, crv: key.crv, x: key.x, y: key.y, d: key.d },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );
    const signed = `${encoded('{}')}.${encoded('not json')}`;
    const signature = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      signer,
      new TextEncoder().encode(signed),
    );
    const token = `${signed}.${Buffer.from(signature).toString('base64url')}`;

    expect(await readSignedJwt(token, key, crypto.subtle)).toBeNull();
  });
});
