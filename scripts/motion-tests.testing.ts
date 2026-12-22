// A repository in memory, as motion-tests.ts's `Files` reads one, for its tests.

import type { Files } from './motion-tests.ts';
import { repository } from './stop-hook/select.testing.ts';
import { isMotionTest } from './stop-hook/select.ts';

/** A repository where each file in `imports` imports the files it lists, loops included. */
export function holding(imports: Readonly<Record<string, readonly string[]>>): Files {
  const files = Object.keys(imports);
  return {
    ...repository(files),
    motionTests: files.filter(isMotionTest),
    loadedBy: (file) => {
      const loaded = new Set([file]);
      // A set's loop also visits what's added to it on the way.
      for (const each of loaded) for (const next of imports[each] ?? []) loaded.add(next);
      return [...loaded];
    },
  };
}
