import { createPublicKey, verify } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { es256PrivateKeySchema, signJwt } from './signJwt';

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
