import { type Locator, expect as playwrightExpect } from '@playwright/test';

/**
 * Playwright's `expect`, with a matcher for what two actors' screens list alike. Each actor's
 * answer is a `Locator`, so the matcher retries, as Playwright's own do, until the two agree or it
 * times out, after the config's expect timeout. It has no `.not`.
 */
export const expect = playwrightExpect.extend({
  /** `listed` holds the same texts as `other`, in the same order, and at least one. */
  async toListTheSameAs(listed: Locator, other: Locator) {
    let mine: readonly string[] = [];
    let theirs: readonly string[] = [];
    async function alike() {
      [mine, theirs] = await Promise.all([listed.allTextContents(), other.allTextContents()]);
      return mine.length > 0 && mine.join('\n') === theirs.join('\n');
    }
    const pass = await playwrightExpect
      .poll(alike)
      .toBe(true)
      .then(
        () => true,
        () => false,
      );
    return {
      name: 'toListTheSameAs',
      pass,
      message: () =>
        `Expected the same list, in the same order, as ${JSON.stringify(theirs)}\n` +
        `Received ${JSON.stringify(mine)}`,
    };
  },
});
