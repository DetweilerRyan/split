import { describe, expect, it } from 'vitest';

import { formatRuns } from './format.ts';

const formatters = { oxfmt: 'oxfmt.js', features: 'format-features.ts' };

describe('formatRuns', () => {
  it('runs oxfmt on the files but the `.feature` files, then the features’ formatter on each of those, each path from `./`', () => {
    expect(
      formatRuns(
        ['src/a.ts', 'e2e/features/b.feature', '!README.md', '-c.ts', 'e2e/features/c.feature'],
        formatters,
      ),
    ).toStrictEqual([
      ['oxfmt.js', '--no-error-on-unmatched-pattern', './src/a.ts', './!README.md', './-c.ts'],
      ['format-features.ts', './e2e/features/b.feature'],
      ['format-features.ts', './e2e/features/c.feature'],
    ]);
  });

  it('runs oxfmt in batches a command line holds', () => {
    const files = Array.from(
      { length: 3000 },
      (_, at) => `src/module-${String(at).padStart(4, '0')}.ts`,
    );

    const runs = formatRuns(files, formatters);

    expect(runs.length).toBeGreaterThan(1);
    expect(runs.flatMap((run) => run.slice(2))).toStrictEqual(files.map((file) => `./${file}`));
    for (const run of runs) expect(run.slice(2).join(' ').length).toBeLessThanOrEqual(24_000);
  });

  it('never runs oxfmt with no file, which would format the whole repository', () => {
    expect(formatRuns(['e2e/features/b.feature'], formatters)).toStrictEqual([
      ['format-features.ts', './e2e/features/b.feature'],
    ]);
    expect(formatRuns([], formatters)).toStrictEqual([]);
  });
});
