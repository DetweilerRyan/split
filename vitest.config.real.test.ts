import { hostname } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';
import { createVitest } from 'vitest/node';

// vitest.config.ts's browser projects must each keep their dependency cache in this run's own
// folder (#227). Storybook's addon sets a `cacheDir` of its own, so this fails if the addon's comes
// to win over scripts/deps-cache-per-run.ts's.
describe('vitest.config.ts', () => {
  it("keeps each browser project's dependency cache in this run's own folder", async () => {
    const vitest = await createVitest(
      {
        config: 'vitest.config.ts',
        project: ['browser', 'motion', 'storybook'],
        watch: false,
        // Vitest refuses V8's coverage for a WebKit instance, as `npm test`'s second pass runs them.
        coverage: { enabled: false },
      },
      { logLevel: 'silent' },
    );
    onTestFinished(async () => {
      await vitest.close();
    });
    const own = path.resolve('node_modules/.vite/runs', `${hostname()}-${String(process.pid)}`);
    const caches = Object.fromEntries(
      vitest.projects.map((project) => [
        project.name,
        path.dirname(path.dirname(project.vite.config.cacheDir)),
      ]),
    );
    expect(caches).toStrictEqual({
      'browser (chromium)': own,
      'browser (webkit)': own,
      'motion (chromium)': own,
      'motion (webkit)': own,
      'storybook (chromium)': own,
    });
  });
});
