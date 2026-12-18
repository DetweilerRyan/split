import { describe, expect, it } from 'vitest';

import { formatRuns } from './format.ts';

const formatters = { oxfmt: 'oxfmt.js', features: 'format-features.ts' };

describe('formatRuns', () => {
  it('runs oxfmt once on the files but the `.feature` files, then the features’ formatter on each of those', () => {
    expect(
      formatRuns(
        ['src/a.ts', 'e2e/features/b.feature', 'README.md', 'e2e/features/c.feature'],
        formatters,
      ),
    ).toStrictEqual([
      ['oxfmt.js', '--no-error-on-unmatched-pattern', 'src/a.ts', 'README.md'],
      ['format-features.ts', 'e2e/features/b.feature'],
      ['format-features.ts', 'e2e/features/c.feature'],
    ]);
  });

  it('never runs oxfmt with no file, which would format the whole repository', () => {
    expect(formatRuns(['e2e/features/b.feature'], formatters)).toStrictEqual([
      ['format-features.ts', 'e2e/features/b.feature'],
    ]);
    expect(formatRuns([], formatters)).toStrictEqual([]);
  });
});
