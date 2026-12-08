import { configDefaults, defineConfig } from 'vitest/config';

// The tooling's unit and property tests: every `<module>.test.ts` under scripts/,
// `<module>.property.test.ts` included, and each unit test of the end-to-end tests' setup listed
// under e2e/. `npm run test:tooling` runs them, then the real tests
// (vitest.tooling-real.config.ts) and oxCrap's features. `npm test` runs only the app's, from
// vitest.config.ts. docs/engineering/testing/tooling-testing.md says which a test belongs in.
//
// Unlike the app's config, this has no React Compiler and no `@` alias: tooling isn't React, and
// without the alias a tooling test can't import app code by accident. Its coverage, of oxCrap's
// own code, is the report scripts/oxcrap/.oxcraprc.json scores. Only these unit tests count
// towards it, as docs/engineering/testing/crap-testing-practices.md says. Stryker runs these tests too (stryker.config.json).
const ignored = [
  ...configDefaults.exclude,
  '**/.next/**',
  // Branch worktrees live inside the checkout (docs/engineering/workflow/starting-work.md).
  '**/.claude/worktrees/**',
  // Stryker's sandbox is a copy of the repository while a mutation run is going.
  '**/.stryker-tmp/**',
];

export default defineConfig({
  test: {
    name: 'tooling-unit',
    environment: 'node',
    // e2e/thisMachine.test.ts tests the end-to-end tests' setup, root tooling config.
    include: ['scripts/**/*.test.ts', 'e2e/thisMachine.test.ts'],
    exclude: [...ignored, '**/*.real.test.ts', '**/*.real.property.test.ts'],
    // Soaks property tests when PROPERTY_SOAK_SECONDS is set, and replays an input when
    // PROPERTY_SEED is; otherwise does nothing.
    // docs/engineering/testing/property-testing.md says when to soak; scripts/property-soak/README.md, how.
    setupFiles: ['scripts/property-soak/property-soak.setup.ts'],
    coverage: {
      enabled: true,
      provider: 'v8',
      reporter: ['json'],
      reportsDirectory: 'coverage-tooling',
      include: ['scripts/oxcrap/**/*.ts'],
      exclude: ['**/*.test.ts', 'scripts/oxcrap/features/**'],
    },
  },
});
