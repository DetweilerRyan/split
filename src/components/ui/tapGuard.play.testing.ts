// For a story's `play`, under the tap guard that every story runs with (.storybook/preview.ts):
// acting on a control that has just appeared or moved, as a person does, once it takes taps.

import { waitFor } from 'storybook/test';

/** Longer than a control waits after it appears or moves, with room for a slow machine. */
const WITHIN_MS = 3000;

/**
 * Does `act`, such as a tap, then checks `took`, again until `took` passes, as a person taps again
 * once a control that has just appeared or moved takes taps (tapGuard.readme.md). The guard ignores
 * a tap until then, so only the tap it takes acts.
 */
export async function onceItTakes(act: () => Promise<void>, took: () => unknown): Promise<void> {
  await waitFor(
    async () => {
      await act();
      await took();
    },
    { timeout: WITHIN_MS },
  );
}
