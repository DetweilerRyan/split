import { describe, expect, it } from 'vitest';

import { repository } from './select.testing.ts';
import { type Plan, plan, watched } from './select.ts';

/** A plan that runs nothing, with `plan` over it. */
function only(planned: Partial<Plan>): Plan {
  return {
    unit: [],
    beside: [],
    stories: [],
    tooling: [],
    toolingBeside: [],
    scored: { app: [], tooling: [] },
    entryImports: false,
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
      'scripts/tool.sh',
      'package.json',
      '.storybook/main.ts',
      'e2e/thisMachine.ts',
    ]);
  });
});

describe('plan', () => {
  it('gives a changed module to `vitest related`, scores it, and runs the entry imports check', () => {
    expect(plan(['src/grade.ts'], repository(['src/grade.ts']))).toStrictEqual(
      only({
        unit: ['src/grade.ts'],
        scored: { app: ['src/grade.ts'], tooling: [] },
        entryImports: true,
      }),
    );
  });

  it('runs the tests and stories beside a changed file, by its name up to the first dot', () => {
    const files = [
      'app/card/Card.browser.test.tsx',
      'app/card/Card.motion.browser.test.tsx',
      'app/card/Card.property.test.ts',
      'app/card/Card.stories.tsx',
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
        beside: ['app/card/Card.browser.test.tsx', 'app/card/Card.motion.browser.test.tsx'],
        stories: ['app/card/Card.stories.tsx'],
        entryImports: true,
      }),
    );
    expect(plan(['app/card/Card.tsx'], repository(files))).toMatchObject({
      unit: ['app/card/Card.property.test.ts', 'app/card/Card.test.ts', 'app/card/Card.tsx'],
      scored: { app: ['app/card/Card.tsx'], tooling: [] },
    });
  });

  it('runs a changed browser test, motion test or story by name, and scores none', () => {
    const files = [
      'app/card/Card.browser.test.tsx',
      'app/card/Card.motion.browser.test.tsx',
      'src/list/List.stories.tsx',
    ];

    expect(plan(files, repository(files))).toStrictEqual(
      only({
        beside: ['app/card/Card.browser.test.tsx', 'app/card/Card.motion.browser.test.tsx'],
        stories: ['src/list/List.stories.tsx'],
        entryImports: true,
      }),
    );
  });

  it('runs the tests beside a deleted file, but neither names nor scores the file', () => {
    expect(plan(['src/rate.ts'], repository(['src/rate.test.ts']))).toStrictEqual(
      only({ unit: ['src/rate.test.ts'], entryImports: true }),
    );
  });

  it('runs the tests, stories and helpers that import a changed helper, and those importing such a helper', () => {
    const files = [
      'src/list/list.testing.ts',
      'app/room/Room.motion.browser.test.tsx',
      'src/other/Other.stories.tsx',
      'src/table/table.testing.ts',
      'src/table/Table.test.ts',
      'e2e/list.spec.ts',
    ];
    const imports = {
      'app/room/Room.motion.browser.test.tsx': ['src/list/list.testing.ts'],
      'src/other/Other.stories.tsx': ['src/list/list.testing.ts'],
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
        beside: ['app/room/Room.motion.browser.test.tsx'],
        stories: ['src/other/Other.stories.tsx'],
        entryImports: true,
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

  it('runs the tooling tests a changed script affects or sits beside, and no entry imports check', () => {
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
      entryImports: true,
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

    expect(plan(['package.json', '.storybook/main.ts'], repository(files))).toStrictEqual(
      only({ entryImports: true }),
    );
    // Named to `vitest run`: given vitest.config.real.test.ts, `vitest related` runs every test.
    expect(plan(['vitest.config.ts', '.oxlintrc.json'], repository(files))).toStrictEqual(
      only({
        beside: [
          'oxlintrc.real.test.ts',
          'vitest.config.browser.test.ts',
          'vitest.config.real.test.ts',
        ],
        toolingBeside: ['oxlintrc.real.test.ts', 'vitest.config.real.test.ts'],
        entryImports: true,
      }),
    );
  });

  it.each(['instrumentation-client.ts', 'next.config.ts', 'tsconfig.json'])(
    'counts a change to %s as an app change, running only the entry imports check',
    (file) => {
      expect(plan([file], repository([file]))).toStrictEqual(only({ entryImports: true }));
    },
  );
});
