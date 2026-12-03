# Real testing

## What this kind of test is

A test that runs real programs or touches the file system, in Node. Its file is `<module>.real.test.ts`, beside the module it covers. A property test that runs a real program is `<module>.real.property.test.ts`, and follows [property testing](property-testing.md) too. This document covers every real test, the app's and the tooling's:

- **the app's** run in Vitest's `real` project, as [the project table](testing-conventions.md#which-project-a-test-belongs-in) in testing conventions describes it;
- **the tooling's,** root tooling config's included, run in tooling's own `tooling-real` project.

## How the conventions apply

[Testing conventions](testing-conventions.md) apply as written, with these for real tests:

- **Make assertions specific,** as [testing conventions](testing-conventions.md#what-a-test-checks) says. For a test that runs a program, the whole output or the exact file it writes:

  ```ts
  // ✅ Specific: the file the program wrote, in full
  expect(await readFile(path.join(dir, 'out.txt'), 'utf8')).toBe('done\n');

  // ❌ Vague: only that the program exited
  expect(result.status).toBe(0);
  ```

- **It runs local programs and temporary files only,** as [Tests stay offline](testing-conventions.md#tests-stay-offline) says.

## Rules of its own

### When to write one

Write one when a test must run a real program or touch the file system, as [the project table](testing-conventions.md#which-project-a-test-belongs-in) says. Otherwise, the test belongs in another project.

### Writing one

[Replacing external dependencies](testing-conventions.md#replacing-external-dependencies) in testing conventions applies as written.

### Test data

- **Give the program under test only fixture or generated data as input.** Write it in the test, keep it in a fixture file beside the test, or generate it.
- **Never use the repository's own code or configuration as test data,** whether the test imports it or reads it from disk.
- **You may run the repository's own module or configuration as the subject under test,** on data the test supplies.

```ts
// ✅ The repository's lint config, as the subject, on code the test writes
writeFileSync(join(cwd, 'code.ts'), 'export let count = 0;\n');
spawnSync(oxlint, ['-c', config, 'code.ts'], { cwd });

// ❌ The app's own code as test data
spawnSync(oxlint, ['-c', config, 'src/domain/money/currency.ts'], { cwd: root });
```

### When one fails

[Fixing a bug](testing-conventions.md#fixing-a-bug) in testing conventions applies as written.

## Changing this document

The reasons for these rules are in [real-testing.meta.md](real-testing.meta.md). Read it only when changing or questioning a rule here.
