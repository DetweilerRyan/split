import { describe, expect, it } from 'vitest';

import { repository } from './select.testing.ts';
import { isMotionTest, isStory, type Plan, plan, watched } from './select.ts';

/** A plan that runs nothing, with `plan` over it. */
function only(planned: Partial<Plan>): Plan {
  return {
    unit: [],
    beside: [],
    tooling: [],
    toolingBeside: [],
    scored: { app: [], tooling: [] },
    ...planned,
  };
}

describe('watched', () => {
  it('keeps the changed files in the app or tooling, and leaves out the rest', () => {
    expect(
      watched([
        'README.md',
        'docs/guide.test.ts',
        'src/grade.ts',
        'app/page.tsx',
        'convex/rooms.ts',
        'scripts/tool.sh',
        'package.json',
        '.storybook/main.ts',
        'e2e/thisMachine.ts',
        'e2e/room.spec.ts',
        'srcs/other.ts',
      ]),
    ).toStrictEqual([
      'src/grade.ts',
      'app/page.tsx',
      'convex/rooms.ts',
      'scripts/tool.sh',
      'package.json',
      '.storybook/main.ts',
      'e2e/thisMachine.ts',
    ]);
  });

  it.each(['rev-dep.config.real.test.ts', 'oxlintrc.real.test.ts', 'vitest.config.real.test.ts'])(
    'keeps %s, a test of root tooling config',
    (file) => {
      expect(watched([file])).toStrictEqual([file]);
    },
  );
});

describe('isMotionTest', () => {
  it.each([
    ['app/card/Card.motion.browser.test.tsx', true],
    ['src/list/list.motion.browser.test.ts', true],
    ['app/card/Card.browser.test.tsx', false],
    ['app/card/Card.motion.testing.ts', false],
    // Where Vitest saves a motion test's screenshots.
    ['app/card/__screenshots__/Card.motion.browser.test.tsx/slides.png', false],
  ])('takes %s for one: %s', (file, motion) => {
    expect(isMotionTest(file)).toBe(motion);
  });
});

describe('isStory', () => {
  it.each([
    ['app/card/Card.stories.tsx', true],
    ['app/card/Card.tsx', false],
    // Storybook reads only `.stories.tsx` files (.storybook/main.ts).
    ['app/card/Card.stories.ts', false],
    ['app/card/Card.stories.tsx.snap', false],
  ])('takes %s for one: %s', (file, story) => {
    expect(isStory(file)).toBe(story);
  });
});

describe('plan', () => {
  it('gives a changed module to `vitest related`, and scores it', () => {
    expect(plan(['src/grade.ts'], repository(['src/grade.ts']))).toStrictEqual(
      only({
        unit: ['src/grade.ts'],
        scored: { app: ['src/grade.ts'], tooling: [] },
      }),
    );
  });

  it('runs the tests beside a changed file, by its name up to the first dot', () => {
    const files = [
      'app/card/Card.browser.test.tsx',
      'app/card/Card.property.test.ts',
      'app/card/Card.test.ts',
      'app/card/Card.testing.ts',
      'app/card/Card.tsx',
      'app/card/CardList.browser.test.tsx',
      'app/card/CardList.tsx',
    ];

    expect(plan(['app/card/Card.testing.ts'], repository(files))).toStrictEqual(
      only({
        unit: [
          'app/card/Card.property.test.ts',
          'app/card/Card.test.ts',
          'app/card/Card.testing.ts',
        ],
        beside: ['app/card/Card.browser.test.tsx'],
      }),
    );
    expect(plan(['app/card/Card.tsx'], repository(files))).toMatchObject({
      unit: ['app/card/Card.property.test.ts', 'app/card/Card.test.ts', 'app/card/Card.tsx'],
      scored: { app: ['app/card/Card.tsx'], tooling: [] },
    });
  });

  it('runs a changed browser test by name, and scores none', () => {
    const files = ['app/card/Card.browser.test.tsx'];

    expect(plan(files, repository(files))).toStrictEqual(only({ beside: files }));
  });

  // The owner's decision on #514: the definition of done runs a branch's motion tests, not a stop.
  it.each([
    ['one changed', ['app/card/Card.motion.browser.test.tsx']],
    ['one beside a changed module', ['app/card/Card.tsx']],
    ['one importing a changed helper', ['app/card/Card.motion.testing.ts']],
    ['the config’s, beside vitest.config.ts', ['vitest.config.ts']],
  ])('runs no motion test: %s', (_, changed) => {
    const files = [
      'app/card/Card.motion.browser.test.tsx',
      'app/card/Card.motion.testing.ts',
      'app/card/Card.tsx',
      'app/table/Table.motion.browser.test.ts',
      'vitest.config.motion.browser.test.ts',
      'vitest.config.ts',
    ];
    const imports = {
      'app/table/Table.motion.browser.test.ts': ['app/card/Card.motion.testing.ts'],
    };

    const { scored: _scored, ...runs } = plan(changed, repository(files, imports));

    expect(Object.values(runs).flat().filter(isMotionTest)).toStrictEqual([]);
    expect(runs.beside).toStrictEqual([]);
  });

  // The owner's decision on #518, as for motion tests.
  it.each([
    ['one changed', ['app/card/Card.stories.tsx'], {}],
    ['one beside a changed module', ['app/card/Card.tsx'], { unit: ['app/card/Card.tsx'] }],
    [
      'one importing a changed helper',
      ['app/card/Card.testing.ts'],
      { unit: ['app/card/Card.testing.ts'] },
    ],
    ['those .storybook/ sets up', ['.storybook/preview.ts'], {}],
  ])('runs no story: %s', (_, changed, runs) => {
    const files = [
      '.storybook/preview.ts',
      'app/card/Card.stories.tsx',
      'app/card/Card.testing.ts',
      'app/card/Card.tsx',
      'app/table/Table.stories.tsx',
    ];
    const imports = { 'app/table/Table.stories.tsx': ['app/card/Card.testing.ts'] };

    const { scored: _scored, ...planned } = plan(changed, repository(files, imports));
    const { scored: _none, ...expected } = only(runs);

    expect(planned).toStrictEqual(expected);
  });

  it('runs the tests beside a deleted file, but neither names nor scores the file', () => {
    expect(plan(['src/rate.ts'], repository(['src/rate.test.ts']))).toStrictEqual(
      only({ unit: ['src/rate.test.ts'] }),
    );
  });

  it('runs the tests and helpers that import a changed helper, and those importing such a helper', () => {
    const files = [
      'src/list/list.testing.ts',
      'app/room/Room.browser.test.tsx',
      'src/table/table.testing.ts',
      'src/table/Table.test.ts',
      'e2e/list.spec.ts',
    ];
    const imports = {
      'app/room/Room.browser.test.tsx': ['src/list/list.testing.ts'],
      'src/table/table.testing.ts': ['src/list/list.testing.ts'],
      'src/table/Table.test.ts': ['src/table/table.testing.ts'],
      // Outside the app, so not one of its tests.
      'e2e/list.spec.ts': ['src/list/list.testing.ts'],
      // A loop back to the changed helper ends there.
      'src/list/list.testing.ts': ['src/table/table.testing.ts'],
    };

    expect(plan(['src/list/list.testing.ts'], repository(files, imports))).toStrictEqual(
      only({
        unit: ['src/list/list.testing.ts', 'src/table/Table.test.ts', 'src/table/table.testing.ts'],
        beside: ['app/room/Room.browser.test.tsx'],
      }),
    );
  });

  it('looks for the importers of a changed helper only, and only of one that exists', () => {
    const files = ['src/grade.ts', 'src/report.test.ts'];
    const imports = { 'src/report.test.ts': ['src/grade.ts', 'src/gone.testing.ts'] };

    expect(plan(['src/grade.ts', 'src/gone.testing.ts'], repository(files, imports))).toMatchObject(
      {
        unit: ['src/grade.ts'],
      },
    );
  });

  it('runs the tooling tests a changed script affects or sits beside', () => {
    const files = ['scripts/tool.real.test.ts', 'scripts/tool.sh', 'scripts/tooling.test.ts'];

    expect(plan(['scripts/tool.sh'], repository(files))).toStrictEqual(
      only({ tooling: ['scripts/tool.real.test.ts', 'scripts/tool.sh'] }),
    );
  });

  it('scores oxCrap’s own changed code with its own config', () => {
    const files = ['scripts/oxcrap/check.ts', 'scripts/oxcrap/check.test.ts', 'scripts/tool.ts'];

    expect(plan(files, repository(files))).toStrictEqual(
      only({
        tooling: ['scripts/oxcrap/check.test.ts', 'scripts/oxcrap/check.ts', 'scripts/tool.ts'],
        scored: { app: [], tooling: ['scripts/oxcrap/check.ts'] },
      }),
    );
  });

  it('runs both sides’ tests when the app and tooling have changed', () => {
    const files = ['src/grade.ts', 'scripts/tool.ts'];

    expect(plan(files, repository(files))).toMatchObject({
      unit: ['src/grade.ts'],
      tooling: ['scripts/tool.ts'],
    });
  });

  it('runs only the tests beside a changed file outside the source folders, by name', () => {
    const files = [
      'package.json',
      'vitest.config.ts',
      'vitest.config.real.test.ts',
      'vitest.config.browser.test.ts',
      '.oxlintrc.json',
      'oxlintrc.real.test.ts',
      '.storybook/main.ts',
    ];

    expect(plan(['package.json', '.storybook/main.ts'], repository(files))).toStrictEqual(only({}));
    // Named to `vitest run`: given vitest.config.real.test.ts, `vitest related` runs every test.
    expect(plan(['vitest.config.ts', '.oxlintrc.json'], repository(files))).toStrictEqual(
      only({
        beside: [
          'oxlintrc.real.test.ts',
          'vitest.config.browser.test.ts',
          'vitest.config.real.test.ts',
        ],
        toolingBeside: ['oxlintrc.real.test.ts', 'vitest.config.real.test.ts'],
      }),
    );
  });

  it.each(['instrumentation-client.ts', 'next.config.ts', 'tsconfig.json'])(
    'runs nothing for a change to %s, which has no test beside it',
    (file) => {
      expect(plan([file], repository([file]))).toStrictEqual(only({}));
    },
  );

  it('runs neither a module nor a test’s importer for a changed helper, and stops at a helper’s tests', () => {
    const files = [
      'src/list/list.testing.ts',
      'src/list/report.ts',
      'src/table/Table.test.ts',
      'src/table/Other.test.ts',
    ];
    const imports = {
      'src/list/report.ts': ['src/list/list.testing.ts'],
      'src/table/Table.test.ts': ['src/list/list.testing.ts'],
      'src/table/Other.test.ts': ['src/table/Table.test.ts'],
    };

    expect(plan(['src/list/list.testing.ts'], repository(files, imports))).toStrictEqual(
      only({ unit: ['src/list/list.testing.ts', 'src/table/Table.test.ts'] }),
    );
  });

  it('finds the test beside a file whose name holds a line break', () => {
    const files = ['app/card/a.b\nCard.tsx', 'app/card/a.b\nCard.browser.test.tsx'];

    expect(plan(['app/card/a.b\nCard.tsx'], repository(files)).beside).toStrictEqual([
      'app/card/a.b\nCard.browser.test.tsx',
    ]);
  });

  it('takes a file whose name only contains a test’s, such as a snapshot, for no test or helper', () => {
    const files = [
      'src/card/Card.test.ts.snap',
      'src/card/Card.browser.test.tsx.snap',
      'src/card/Card.testing.ts.snap',
      'src/card/Card.tsx',
      'src/table/Table.test.ts',
    ];
    const imports = { 'src/table/Table.test.ts': ['src/card/Card.testing.ts.snap'] };

    expect(plan(['src/card/Card.tsx'], repository(files))).toStrictEqual(
      only({ unit: ['src/card/Card.tsx'], scored: { app: ['src/card/Card.tsx'], tooling: [] } }),
    );
    const snapshots = files.filter((file) => file.endsWith('.snap'));
    expect(plan(snapshots, repository(files, imports))).toStrictEqual(
      only({ unit: snapshots.toSorted() }),
    );
  });

  it('runs nothing for a browser test in scripts/, which no project runs', () => {
    const file = 'scripts/tool.browser.test.ts';

    expect(plan([file], repository([file]))).toStrictEqual(only({}));
  });
});
