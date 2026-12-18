const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const LENGTH = 12;

/** What `createShortId` makes: 12 letters and digits. */
export const shortIdPattern = /^[A-Za-z0-9]{12}$/;

/**
 * A short random id, for what need only be unique within one document: 12 letters and digits, about
 * 71 bits. Among a thousand, two are the same less than once in a thousand million million. Never
 * use one as a secret, or where ids from many documents meet: use a UUID there.
 *
 * `randomBytes` gives that many random bytes, such as from `crypto.getRandomValues` in the shell.
 */
export function createShortId(randomBytes: (count: number) => Readonly<Uint8Array>): string {
  const bytes = randomBytes(2 * LENGTH);
  if (bytes.length < 2 * LENGTH) {
    throw new Error(`A short id needs ${2 * LENGTH} random bytes, not ${bytes.length}.`);
  }
  // Two bytes for each letter, so the 62 letters come up as often as each other to within 0.1%.
  return Array.from({ length: LENGTH }, (_, index) => {
    const [high = 0, low = 0] = bytes.subarray(2 * index);
    return LETTERS.charAt((high * 256 + low) % LETTERS.length);
  }).join('');
}
