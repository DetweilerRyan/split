# Unit testing

## What this kind of test is

A test in Vitest's `unit` project, as [the project table](testing-conventions.md#which-project-a-test-belongs-in) in testing conventions describes it. Its file is `<module>.test.ts` or `<module>.test.tsx`, beside the module it covers. An app's `<module>.property.test.ts` runs in this project too, unless it's a `<module>.real.property.test.ts`. A `<module>.browser.test.ts` of code that isn't React follows this document too, as [Writing one](#writing-one) says.

## How the conventions apply

[Testing conventions](testing-conventions.md) apply as written, with this for the `unit` project's tests:

- **Make assertions specific,** as [testing conventions](testing-conventions.md#what-a-test-checks) says. For a test in the `unit` project, the whole value:

  ```ts
  // ✅ Specific: each share, in minor units
  expect(allocateMinor(1000, [1, 1, 1])).toStrictEqual([334, 333, 333]);

  // ❌ Vague: some shares came back
  expect(allocateMinor(1000, [1, 1, 1]).length).toBeGreaterThan(0);
  ```

## Rules of its own

### When to write one

[What a test checks](testing-conventions.md#what-a-test-checks) in testing conventions says when a function is worth testing on its own.

### Writing one

- **Code that calls the DOM or another browser API itself, such as `localStorage`, can't run in the `unit` project,** which runs in Node. Choose one of these, by the [code design principles](../code-design-principles.md):
  - **Pass the API in,** when the code decides something around it, as [_core and shell_](../code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) asks. Its `unit` test then passes a fake, as [Replacing external dependencies](testing-conventions.md#replacing-external-dependencies) says.
  - **Move its test to the `browser` project,** as `<module>.browser.test.ts`, when the code only performs the effect. A fake would then leave nothing of the code's own to check.
- **Don't assert on layout or visibility in the `unit` project.** `toBeVisible`, `expect.element` and other DOM matchers exist only in the `browser` project.

### When one fails

[Fixing a bug](testing-conventions.md#fixing-a-bug) in testing conventions applies as written.

## Changing this document

The reasons for these rules are in [unit-testing.meta.md](unit-testing.meta.md). Read it only when changing or questioning a rule here.
