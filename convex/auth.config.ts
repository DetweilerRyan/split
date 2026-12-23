import type { AuthConfig } from 'convex/server';

import { ROOM_PASS_AUDIENCE, ROOM_PASS_ISSUER } from '@/domain/room/roomPass';

// Convex checks each pass's signature, issuer, audience and expiry by this before a function sees
// it. rooms.ts checks which room the pass opens.

// oxlint-disable-next-line no-restricted-globals -- An environment variable, which Convex's runtime has, read where Convex's own setup reads it.
const { ROOM_PASS_PUBLIC_KEYS: jwks } = process.env;
if (jwks === undefined) throw new Error('ROOM_PASS_PUBLIC_KEYS is not set on this deployment.');

export default {
  providers: [
    {
      type: 'customJwt',
      issuer: ROOM_PASS_ISSUER,
      applicationID: ROOM_PASS_AUDIENCE,
      algorithm: 'ES256',
      jwks,
    },
  ],
} satisfies AuthConfig;
