import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { newRoomPassKeys } from './room-pass-keys.ts';

const jwk = z.looseObject({ kty: z.string(), kid: z.string() });

describe('newRoomPassKeys', () => {
  it('makes a public key that checks what its private key signs, under one name', () => {
    const { privateKey, publicKeys } = newRoomPassKeys();
    const secret = jwk.parse(JSON.parse(privateKey));
    const [prefix, encoded] = publicKeys.split(',');
    expect(prefix).toBe('data:application/json;base64');
    const { keys } = z
      .object({ keys: z.array(jwk).length(1) })
      .parse(JSON.parse(Buffer.from(encoded ?? '', 'base64').toString()));
    const [shared] = keys;

    expect(shared).toMatchObject({ kid: secret.kid, alg: 'ES256' });
    const text = Buffer.from('a pass');
    const signature = sign('sha256', text, createPrivateKey({ key: secret, format: 'jwk' }));
    const publicKey = createPublicKey({ key: shared!, format: 'jwk' });
    expect(verify('sha256', text, publicKey, signature)).toBe(true);
  });

  it('keeps the secret part out of the public keys', () => {
    const { publicKeys } = newRoomPassKeys();
    const text = Buffer.from(publicKeys.split(',')[1] ?? '', 'base64').toString();
    expect(JSON.parse(text)).not.toHaveProperty('keys.0.d');
  });

  it('makes a new pair each time', () => {
    expect(newRoomPassKeys().privateKey).not.toBe(newRoomPassKeys().privateKey);
  });
});
