import { configDefaults, defineConfig } from 'vitest/config';

// The tooling's real tests: `<module>.real.test.ts` and `<module>.real.property.test.ts` under
// scripts/, and the tests of root tooling
// config such as .rev-dep.config.jsonc. They run real programs and files, so they collect no
// coverage: CRAP's coverage comes from unit tests only (docs/engineering/testing/crap-testing-practices.md). `npm run
// test:tooling` runs them after vitest.tooling.config.ts's unit tests.
export default defineConfig({
  test: {
    name: 'tooling-real',
    environment: 'node',
    // Each test spawns real programs, so a busy CI runner can slow one several times over: #182's
    // took 6 s against its usual 1 s, past Vitest's default 5 s. 15 s leaves room for that, while a
    // test that grows slow still fails. A `describe` whose tests start heavier programs sets a
    // longer limit of its own, and says why.
    testTimeout: 15_000,
    include: [
      'scripts/**/*.real.test.ts',
      'scripts/**/*.real.property.test.ts',
      'rev-dep.config.real.test.ts',
      'oxlintrc.real.test.ts',
      'vitest.config.real.test.ts',
    ],
    // The setup files vitest.tooling.config.ts gives the unit project, for the same reasons.
    setupFiles: [
      'scripts/git-environment.setup.ts',
      'scripts/property-soak/property-soak.setup.ts',
    ],
    exclude: [
      ...configDefaults.exclude,
      '**/.next/**',
      '**/.claude/worktrees/**',
      '**/.stryker-tmp/**',
    ],
  },
});
