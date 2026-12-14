import { type Locator, expect as playwrightExpect } from '@playwright/test';

/** How long a matcher here retries, unless the config's expect timeout is to be used. */
type Retrying = { readonly timeout?: number };

/**
 * Playwright's `expect`, with matchers for lists an actor's screen shows. Each takes the answer to
 * a question, a `Locator`, and retries, as Playwright's own do, until it passes or times out: after
 * `timeout` milliseconds, or the config's expect timeout. Neither has a `.not`, and each throws if
 * used with one, since retrying until a list is wrong would pass at once.
 */
export const expect = playwrightExpect.extend({
  /** `listed` holds the same texts as `other`, item by item, and at least one. */
  async toListTheSameAs(listed: Locator, other: Locator, options: Retrying = {}) {
    // oxlint-disable-next-line functional/no-this -- Playwright tells a matcher it's negated only through `this`.
    refuseNot(this.isNot, 'toListTheSameAs');
    let mine: readonly string[] = [];
    let theirs: readonly string[] = [];
    const pass = await retried(async () => {
      [mine, theirs] = await Promise.all([listed.allTextContents(), other.allTextContents()]);
      return mine.length > 0 && sameItems(mine, theirs);
    }, options);
    return {
      name: 'toListTheSameAs',
      pass,
      message: () =>
        mine.length === 0 && theirs.length === 0
          ? 'Expected the same list, but neither lists anything'
          : `Expected the same list, item by item, as ${JSON.stringify(theirs)}\n` +
            `Received ${JSON.stringify(mine)}`,
    };
  },

  /** `listed` holds each of `texts` exactly once, in any order, among whatever else it holds. */
  async toListEachOnce(listed: Locator, texts: readonly string[], options: Retrying = {}) {
    // oxlint-disable-next-line functional/no-this -- Playwright tells a matcher it's negated only through `this`.
    refuseNot(this.isNot, 'toListEachOnce');
    let shown: readonly string[] = [];
    const pass = await retried(async () => {
      shown = await listed.allTextContents();
      return texts.every((text) => shown.filter((item) => item === text).length === 1);
    }, options);
    return {
      name: 'toListEachOnce',
      pass,
      message: () =>
        `Expected each of ${JSON.stringify(texts)} listed once\n` +
        `Received ${JSON.stringify(shown)}`,
    };
  },
});

function refuseNot(isNot: boolean, name: string) {
  if (isNot) throw new Error(`${name} has no .not: assert what the list should be instead.`);
}

/** Whether `check` comes true before the timeout, retrying it as `expect.poll` does. */
async function retried(check: () => Promise<boolean>, { timeout }: Retrying) {
  return playwrightExpect
    .poll(check, timeout === undefined ? {} : { timeout })
    .toBe(true)
    .then(
      () => true,
      () => false,
    );
}

function sameItems(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}
