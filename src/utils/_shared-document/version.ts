import { z } from 'zod';

import { phoneIdSchema } from './stamp';

// Which changes a copy holds, and what another copy lacks.

export const versionSchema = z.record(phoneIdSchema, z.int().min(1)).readonly();
/** For each phone, how many of its changes a copy holds: always its first ones, in order. */
export type Version = z.infer<typeof versionSchema>;

/** The version in `value`, such as one another copy sent, or null when it isn't one. */
export function readVersion(value: unknown): Version | null {
  return versionSchema.safeParse(value).data ?? null;
}

/** How many of `phone`'s changes a copy at `version` holds. */
export function heldFrom(version: Version, phone: string): number {
  return Object.hasOwn(version, phone) ? (version[phone] ?? 0) : 0;
}

/** A run of one phone's changes: those numbered past `after`, up to and including `upTo`. */
export type ChangeRun = { readonly phone: string; readonly after: number; readonly upTo: number };

/**
 * The changes a copy at `version` holds that one at `theirs` lacks, as a run for each phone; none
 * when it lacks nothing. A version that can't be read counts as holding none.
 */
export function missing(version: Version, theirs: unknown): readonly ChangeRun[] {
  const held = readVersion(theirs) ?? {};
  return Object.entries(version).flatMap(([phone, upTo]) => {
    const after = heldFrom(held, phone);
    return after < upTo ? [{ phone, after, upTo }] : [];
  });
}

export function mergeVersions(versions: readonly Version[]): Version {
  const merged = new Map<string, number>();
  for (const [phone, held] of versions.flatMap((version) => Object.entries(version))) {
    merged.set(phone, Math.max(held, merged.get(phone) ?? 0));
  }
  return Object.fromEntries(merged);
}
