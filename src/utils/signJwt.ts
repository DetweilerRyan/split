import { z } from 'zod';

/** An ES256 private key, as a JSON Web Key (RFC 7517). `kid` names it, so a checker can tell keys apart. */
export const es256PrivateKeySchema = z
  .object({
    kty: z.literal('EC'),
    crv: z.literal('P-256'),
    kid: z.string().min(1),
    x: z.string().min(1),
    y: z.string().min(1),
    d: z.string().min(1),
  })
  .readonly();

export type Es256PrivateKey = z.infer<typeof es256PrivateKeySchema>;

/** `bytes` as base64url text without padding (RFC 4648, section 5). */
function base64url(bytes: Readonly<Uint8Array>): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** A JSON Web Token (RFC 7519) that says `claims`, signed with `key` by ES256, through `subtle`, the Web Crypto API. */
export async function signJwt(
  claims: Readonly<Record<string, string | number>>,
  key: Es256PrivateKey,
  subtle: Pick<SubtleCrypto, 'importKey' | 'sign'>,
): Promise<string> {
  const encoder = new TextEncoder();
  const signed = [{ alg: 'ES256', typ: 'JWT', kid: key.kid }, claims]
    .map((part) => base64url(encoder.encode(JSON.stringify(part))))
    .join('.');
  const { kty, crv, x, y, d } = key;
  const signer = await subtle.importKey(
    'jwk',
    { kty, crv, x, y, d },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signature = await subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signer,
    encoder.encode(signed),
  );
  return `${signed}.${base64url(new Uint8Array(signature))}`;
}

/** The bytes `text` holds as base64url (RFC 4648, section 5), or null when it isn't that. */
function fromBase64url(text: string): Uint8Array<ArrayBuffer> | null {
  // No base64 text has a length one past a multiple of 4, and `atob` throws on one.
  if (!/^[\w-]*$/.test(text) || text.length % 4 === 1) return null;
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) =>
    char.charCodeAt(0),
  );
}

/**
 * What `token` claims, when `key` signed it by ES256, as `signJwt` does. Null for anything else:
 * another key's token, one changed since, or text that isn't a token. It checks the signature
 * only, so check what the claims say, such as who the token is for.
 */
export async function readSignedJwt(
  token: string,
  key: Es256PrivateKey,
  subtle: Pick<SubtleCrypto, 'importKey' | 'verify'>,
): Promise<unknown> {
  const [header, claims, signature, ...more] = token.split('.');
  if (header === undefined || claims === undefined || signature === undefined) return null;
  const [signed, said] = [fromBase64url(signature), fromBase64url(claims)];
  if (more.length > 0 || signed === null || said === null) return null;
  const { kty, crv, x, y } = key;
  const checker = await subtle.importKey(
    'jwk',
    { kty, crv, x, y },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  const isSigned = await subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    checker,
    signed,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  if (!isSigned) return null;
  try {
    const read: unknown = JSON.parse(new TextDecoder().decode(said));
    return read;
  } catch {
    return null;
  }
}
