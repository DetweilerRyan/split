import { z } from 'zod';

/**
 * Text from a store any peer can write any value to, such as the room's Yjs document: the value if
 * it's a non-empty string, else `fallback`. A number or object stored there reads as `fallback`,
 * not as `"42"` or `"[object Object]"`.
 */
export function storedTextSchema(fallback: string) {
  return z.string().min(1).catch(fallback);
}
