// Makes a key pair for room passes: the private key the app's server signs them with, and the public
// one Convex checks them with.
// Run by you, on your own machine and never in a sandbox, when setting up a deployment or replacing
// its keys; docs/engineering/deployment.md says where each goes. The service tests make a pair too.
// Usage: node scripts/room-pass-keys.ts

import { generateKeyPairSync, randomUUID } from 'node:crypto';

export type RoomPassKeys = {
  /** `ROOM_PASS_PRIVATE_KEY`, for the app's server: a JSON Web Key. A secret. */
  readonly privateKey: string;
  /** `ROOM_PASS_PUBLIC_KEYS`, for Convex: a JSON Web Key Set, as a data URI. Not a secret. */
  readonly publicKeys: string;
};

export function newRoomPassKeys(): RoomPassKeys {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { kty, crv, x, y, d } = privateKey.export({ format: 'jwk' });
  const kid = randomUUID();
  const publicKeys = { keys: [{ kty, crv, x, y, kid, alg: 'ES256', use: 'sig' }] };
  const encoded = Buffer.from(JSON.stringify(publicKeys)).toString('base64');
  return {
    privateKey: JSON.stringify({ kty, crv, kid, x, y, d }),
    publicKeys: `data:application/json;base64,${encoded}`,
  };
}

if (import.meta.main) {
  const { privateKey, publicKeys } = newRoomPassKeys();
  console.log(`In Convex, not a secret:\nROOM_PASS_PUBLIC_KEYS=${publicKeys}\n`);
  console.log(`In Vercel, a secret, so mark it sensitive:\nROOM_PASS_PRIVATE_KEY=${privateKey}`);
}
