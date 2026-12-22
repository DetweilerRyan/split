# `property-soak`

A [Vitest](https://vitest.dev/) setup file that runs [fast-check](https://fast-check.dev/) property tests for a time budget instead of their usual count, or replays a failure, from environment variables. It works through fast-check's global configuration, as [fast-check's fuzzing guide](https://fast-check.dev/docs/advanced/fuzzing/) does, so it changes no test file. With none of its variables set, it does nothing.

This folder holds five modules, with no dependencies but Vitest and fast-check:

- [`property-soak.setup.ts`](property-soak.setup.ts), the setup file, which applies the soak to fast-check's global settings and plugins when a variable is set;
- [`variables.ts`](variables.ts), which reads the variables;
- [`configuration.ts`](configuration.ts), which builds the settings and plugins for what they ask;
- [`report.ts`](report.ts), which says what a soak found about each property;
- [`replay.ts`](replay.ts), which skips a replay by path to the failing input.

## Setting it up

1. **Copy the folder's modules,** leaving out its tests and documents if you like.
2. **Load the setup file** in each Vitest config or project that runs property tests:

   ```ts
   import { defineConfig } from 'vitest/config';

   export default defineConfig({
     test: { setupFiles: ['path/to/property-soak.setup.ts'] },
   });
   ```

- **Requirements:** tested with Vitest 5.0.5 and fast-check 4.10.2. It needs fast-check 4.10 or later, for global plugins.
  - **Extension in the import:** the modules import each other with their `.ts` extension. A TypeScript project that type-checks it needs `allowImportingTsExtensions` or `rewriteRelativeImportExtensions`.
  - **No enums:** the files use only syntax that erases, so Node can also run them by stripping types.

## Writing a property a soak can reach

fast-check's per-assertion parameters override its global ones, so **a property that sets its own `numRuns` isn't soaked**, and one that sets its own `seed` isn't replayed. Leave `seed` out of a property. Leave `numRuns` out too, unless every run should try more than fast-check's default of 100 inputs. To soak a property that sets it, take it out for the soak.

A soak says when it couldn't reach a property:

```text
Not soaked: this property sets its own numRuns (300), which overrides the soak.
```

## The variables

| Variable                | Value                                                 | Effect                                                                   |
| :---------------------- | :---------------------------------------------------- | :----------------------------------------------------------------------- |
| `PROPERTY_SOAK_SECONDS` | A whole number of seconds, more than 0                | Each property runs until the time is up, with no limit on inputs         |
| `PROPERTY_SEED`         | A whole number: the seed from a failure report        | Properties run from that seed, so they generate the same inputs again    |
| `PROPERTY_PATH`         | The `path` from a failure report, such as `48435:3:1` | With `PROPERTY_SEED`, skips straight to the failing input and shrinks it |
| `PROPERTY_RUNS`         | A whole number, more than 0: the tests a failure took | With `PROPERTY_SEED`, runs exactly that many inputs, with no time limit  |

An empty value counts as unset. Each of these fails the run, with a message naming the variable:

- a value that isn't a whole number, or a path that isn't one from a report;
- a budget or count of 0 or less;
- `PROPERTY_PATH` or `PROPERTY_RUNS` without `PROPERTY_SEED`;
- `PROPERTY_PATH` or `PROPERTY_RUNS` with `PROPERTY_SOAK_SECONDS`;
- `PROPERTY_PATH` with `PROPERTY_RUNS`.

## Soaking

Run only the file, and the test, you mean to soak:

```bash
PROPERTY_SOAK_SECONDS=120 npx vitest run <file> -t "<test name>" --testTimeout=0 --silent=false --coverage.enabled=false
```

- **`--testTimeout=0`** turns off Vitest's test timeout, which would otherwise stop a soak after 5 seconds.
- **`--silent=false`** shows the soak's log, which Vitest hides for a test that passes.
- **`--coverage.enabled=false`** keeps a coverage report from being replaced by this run's, if the config writes one.
- **`-t`** picks one test. It takes a regular expression matched against test names, so escape characters such as `(` or `.` in a name. Without it, each property in the file soaks for the whole budget, one after another.

Each property that passes logs:

```text
Soak passed: 22375334 inputs in 120 s.
```

A property that fails throws fast-check's usual report: the shrunk counterexample, the seed and path, and how many tests it took to fail. When the time limit also cut shrinking short, the soak logs the seed and path to replay, so the shrink can finish.

## Replaying a failure

Set the `seed` and `path` from fast-check's report, `{ seed: <seed>, path: "<path>", endOnFailure: true }`, on that test alone:

```bash
PROPERTY_SEED=<seed> PROPERTY_PATH=<path> npx vitest run <file> -t "<test name>" --testTimeout=0
```

The run skips the predicate for every input before the failing one, so it reaches the failure at once. It then shrinks that input to the end, from its start. Keep `--testTimeout=0`, since shrinking can take a while.

- **The path's first number** picks the failing input. The rest, the shrink steps, aren't used: the replay shrinks again, to the same end.
- **"Property failed after N tests" may give a larger N than the soak did.** The replay counts each input it passes over as a test, including inputs `fc.pre` skipped.
- **A replay that passes logs a line,** since a replay that misses the failure would otherwise pass silently:

  ```text
  Not replayed: this property passed 50 inputs without failing at input 50 of PROPERTY_PATH. Check that -t names the test that failed, and that the test sets no numRuns of its own. Otherwise replay with PROPERTY_RUNS.
  ```

- **`PROPERTY_RUNS`, the count from "Property failed after N tests",** replays by running every input up to the failure instead. Use it in place of `PROPERTY_PATH` when a path replay says `Not replayed:`. It takes about as long as the soak took to reach the failure.
- **For a failure from a normal run,** at the test's usual count, `PROPERTY_SEED` alone is enough.

Every property the run reaches uses the same seed and path, so name the test with `-t`.

## Limits

- **A property's own `numRuns` or `seed` wins,** as above.
- **`PROPERTY_PATH` can't replay a property that sets its own `path`.** fast-check starts at the test's path, and the skip then passes over the inputs after it.
- **`PROPERTY_PATH` can miss the failure of a property that sets its own `numRuns`** and skips inputs with `fc.pre`. The replay passes each earlier input, so the property's own count can end first. The replay then says `Not replayed:`.
- **Counts left to the default:** during a soak, fast-check's default count is unlimited, so `fc.sample` and `fc.statistics` called without a count never finish. Pass them a count.
- **Where it reaches:** the soak sets fast-check's global configuration for each test file the run loads, through `setupFiles`, so it reaches every property those files run. With Vitest's `isolate: false`, the files share one module graph, and the setup file installs its plugins once.

## What it exports

The modules export what the setup file uses, for a project that wires it in another way:

- **`readSoak(env)`,** in `variables.ts`, reads the variables, and returns `undefined` when none is set.
- **`SOAK_VARIABLES`,** in `variables.ts`, names the variables.
- **`soakSettings(soak)`,** in `configuration.ts`, gives the global parameters for `fc.configureGlobal`.
- **`soakPlugins(soak, log)`,** in `configuration.ts`, gives the plugins for `fc.installGlobalPlugin`.
  - For a soak, they're the time limit and `reportPlugin`.
  - For a replay by path, it's `skipToPlugin`.
- **`soakReport(soak, details)`,** in `report.ts`, gives the line a soak logs for a property, if any.
- **`reportPlugin(soak, log)`,** in `report.ts`, logs that line for each property.
- **`skipToPlugin(run, log)`,** in `replay.ts`, skips to the failing input, and logs when the property passes.

## Changing it

Why it works as it does is in [README.meta.md](README.meta.md). Read it only when changing or questioning the tool.
