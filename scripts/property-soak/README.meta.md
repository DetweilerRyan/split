# `property-soak`: reasons

Why [`property-soak`](README.md) works the way it does, and what it doesn't do. Read this only when changing or questioning it. Using it needs nothing from this file.

The fast-check behaviour below was checked on fast-check 4.10.2 and Vitest 5.0.5.

Each description of `property-soak`'s own code below, its modules, plugins and tests, is as [#214](https://github.com/DetweilerRyan/split/pull/214) left it on 2026-12-01.

## Design

- **fast-check's global configuration, from a setup file.** This is fast-check's own way to run more inputs: its [fuzzing guide](https://fast-check.dev/docs/advanced/fuzzing/) sets `fc.configureGlobal({ numRuns })`, and its [global settings page](https://fast-check.dev/docs/configuration/global-settings/) loads that from a test runner's setup file, Vitest's `setupFiles` included. Nothing is mocked or wrapped, so a test runs fast-check exactly as written.
- **Environment variables switch it on.** fast-check reads none itself, and has no command-line flag. Variables leave every normal run untouched, and need no edit to soak a test.
- **A property's own `numRuns` wins.** fast-check's docs: "The per-assertion form always overrides the global one". So a property that sets `numRuns` isn't soaked, and the rule is to leave it out unless every run needs more than the default 100 inputs. The report plugin reads `runConfiguration.numRuns` and says "Not soaked" when it's finite, since a log of "Soak passed: 300 inputs" would look like a soak that ran.
- **A time budget, not a count.** A fixed count means guessing how fast a property runs, so the same count is seconds for one property and hours for another. A budget spends the same time on each. [HypoFuzz](https://github.com/Zac-HD/hypofuzz), a fuzzer for Hypothesis tests, makes the same point about a large `max_examples`.
- **Plugins, installed with `fc.installGlobalPlugin`.** `plugins` isn't a global parameter: `GlobalParameters` leaves out `path`, `examples` and `plugins`. The time limit is fast-check's `fc.interruptAfterTimeLimit` plugin, whose default treats a run interrupted with no failure as a pass. The `interruptAfterTimeLimit` and `markInterruptAsFailure` parameters, and the `reporter` parameter, are deprecated in 4.10.2 in favour of plugins.
- **The report plugin only logs.** Its `onAllRunsComplete` hook logs the count on a pass, and the replay values when shrinking was cut short. It never throws, because fast-check runs the hook for `fc.check` too, and a throw there would break `fc.check`, which should return its details. `fc.assert` throws its own report on a failure, as usual. One synchronous hook serves both sync and async properties.
- **A replay by seed and path, through a plugin that skips to the failing input** ([#164](https://github.com/DetweilerRyan/split/issues/164)). fast-check's documented replay is `{ seed, path }`, which "will run the predicate directly on the reported failure without passing by all the intermediate values" ([read test reports](https://fast-check.dev/docs/tutorials/quick-start/read-test-reports/)). A replay that runs every input up to the failure takes as long as the soak took to reach it.
  - **Why a plugin, not `path`:** `GlobalParameters` leaves out `path`. Only the types do: `check` spreads `readConfigureGlobal()` into its parameters, so a cast global `path` works at run time (checked on 4.10.2 and 5.0.0-beta). The cast was turned down because it breaks the type fast-check chose. It also sends any other property the run reaches to an unrelated input. A path of several numbers can make it throw `Unable to replay, got wrong path`, and one that sets its own seed can pass silently.
  - **How the plugin skips:** each run's input depends only on the seed and the run's index, since fast-check `jump`s the generator once per run. So `decorateRun` returns a pass for every run before the failing one, without calling the predicate. It counts predicate runs, not `decorateGenerate`'s `runId`, since `runId` leaves out `examples` and a path's index doesn't. `fc.pre`'s skips are runs too. `numRuns` is the index plus one, so the failing run is the last one allowed.
  - **What it saves:** the predicate calls before the failing input. The unit tests check that the replay calls the predicate exactly that many times fewer than the run that found the failure.
  - **One-off timing, on 2026-12-01, not committed:** a script ran `fc.integer({ min: 0, max: 2 ** 30 })` with `unbiased: true` from seed 1, failing on `n % 20000 === 777`, with a predicate that busy-waits 0.2 ms. The failure came at run 48,436.
    - Seed and count: 48,466 predicate calls, 9.8 s.
    - Path, through the plugin: 31 calls, 40 ms, to the same counterexample.
    - fast-check's own `path`: 31 calls, 29 ms.

    The times depend on the machine; the call counts don't.

  - **Only the path's first number is used.** No plugin hook reaches shrinking, so the replay shrinks the failing input again, from its start, to the same end. That restarts a shrink the time limit cut short, rather than resuming it, which costs only the shrink.
  - **A replay that passes logs `Not replayed:`.** An independent review on #214 found that a property with its own `numRuns` and `fc.pre` skips can end before the failing input. The skip counts skipped inputs as passes, and the property's own count overrides the replay's. Any replay that misses the failure, such as one with the wrong `-t`, would otherwise pass silently.
  - **`PROPERTY_RUNS` stays as the fallback,** as #164 asked. The same seed generates the same inputs in the same order whatever the count (checked: a soak's failure after 359 tests came back, with the same shrunk counterexample, from that seed and `numRuns: 359`; 358 passed). A path and a count together fail the run, since each replays the failure.
  - **A failure from a normal run,** at the test's usual count, replays from the seed alone.
  - **Precedent, searched on 2026-12-01,** at the owner's request on #214:
    - **Not a global `path`:** fast-check's author on [dubzzz/fast-check#402](https://github.com/dubzzz/fast-check/issues/402): "`replayPath` is very specific to one `fc.assert` while `seed`, `numRuns` or `verbose` can be set globally".
    - **Variables read in a setup file:** the same author, declining built-in variables on [#5574](https://github.com/dubzzz/fast-check/issues/5574), says it "Can easily be done outside of fast-check with an helper", one that calls `fc.configureGlobal` when the variable is set, so that fast-check "stays agnostic of the runtime". [proptest](https://docs.rs/proptest/latest/proptest/test_runner/struct.Config.html) reads `PROPTEST_RNG_SEED`, and [rapid](https://github.com/flyingmutant/rapid) reads `RAPID_SEED` and `RAPID_FAILFILE`.
    - **Shrinking again from the failing input:** fast-check's own replay of a one-number path does the same, since `PathWalker` drops that many inputs and walks shrinks only for later numbers. proptest's [failure persistence](https://proptest-rs.github.io/proptest/proptest/failure-persistence.html) also stores a seed and shrinks again; rapid and jqwik store the shrunk value instead.
    - **What a path's first number counts:** fast-check's docs don't say. Its source counts `examples`, then every generated input, `fc.pre`'s skips included, which the unit test pins against fast-check's own `path`.
    - **Keeping a slower fallback:** rapid's report offers both `-rapid.failfile` and `-rapid.seed`.
    - **Refusing clashing variables:** Python's [argparse](https://docs.python.org/3/library/argparse.html) refuses mutually exclusive options, with "argument --bar: not allowed with argument --foo".
- **The time limit also stops shrinking.** fast-check's interrupt applies to every run, shrinks included: a failure planted 10 ms before the limit came back after 2 shrinks, with `interrupted: true`. So the report plugin logs the seed and path to replay when a failure was interrupted.
- **Plugins installed once.** fast-check keeps global plugins for the life of the module, and with Vitest's `isolate: false` several test files share it while the setup file runs for each. A `Symbol.for` mark on `globalThis` stops a second install, which would double the time limit and the log (checked: without it, two files logged three lines). `configureGlobal` replaces the settings, so it needs no mark.
- **A budget no input passes.** fast-check reports a run as failed and interrupted, with no counterexample, when no input passed before the limit: every input was skipped by `fc.pre`, or one ran past the budget. The report says so instead of giving a replay, since there's nothing to replay.
- **Strict variables.** A malformed value fails the run instead of being ignored, since a soak that silently runs the usual count would look like a pass. A path or count without its seed fails too, since it replays nothing without the seed it came from. A path or count with a budget fails, since it would cap the budget.
- **One type per kind of run.** `Soak` is a union of a budget, a seed alone, and a replay by count or by path, so no value holds a budget and a replay at once.
- **A folder, one module per reason to change.** The owner asked on #214 to split `property-soak.ts`, which had grown to about 230 lines, and move it into a folder. Reading the variables, choosing the settings and plugins, the soak's report, and the replay's skip each change for a different reason, so each has a module. The setup file keeps its name, so the configs' `setupFiles` still says what it is.

## What it doesn't do

- **Soak a property that sets its own `numRuns`,** or replay one that sets its own `seed`, as above.
- **Change counts left to the default elsewhere.** The global `numRuns` is also the default for `fc.sample` and `fc.statistics`, so under a soak they need a count of their own. Leaving the global count alone would leave properties unsoaked.
- **Split the budget between properties.** Each property gets the whole budget, so the run takes the budget times the number of properties it reaches. `-t` picks one.
- **Stop a predicate mid-run.** fast-check can't, so the time limit takes effect between inputs, and a slow predicate overruns it by up to one run.

## Options not taken

- **Replacing `fc.assert` with a mock** that sets the parameters on each call. It soaks a property that sets its own `numRuns` too, but it mocks a library, and changes what every test calls.
- **A helper each test imports,** such as wrapping its parameters in `soak(params)`. It needs an edit to every property, and an import that some projects' boundaries forbid, such as a tool's tests that may import only from the tool's folder.
- **A multiplier on each test's count,** instead of a time budget, which keeps the guess about speed.

## Tests

- [`variables.test.ts`](variables.test.ts) covers reading the variables, and each error.
- [`configuration.test.ts`](configuration.test.ts) covers the settings and plugins for each kind of run, including an async property.
- [`report.test.ts`](report.test.ts) covers each line a soak logs.
- [`replay.test.ts`](replay.test.ts) covers a replay by path:
  - it reaches the counterexample fast-check's own `path` reaches, past an example and `fc.pre` skips;
  - it calls the predicate only for the failing input and its shrinks, for a sync and an async property;
  - a replay fast-check's own `path` reproduces, but the property's own `numRuns` cuts short, logs `Not replayed:`.

  The real test's path replay would pass without the skip, so these call counts are what check it.

- [`variables.property.test.ts`](variables.property.test.ts) checks that every valid budget, seed, count and path reads back, and that a budget not written as a whole number is refused.
- [`property-soak.real.test.ts`](property-soak.real.test.ts) runs Vitest for real, in a temporary project with the setup file:
  - a run with no variables keeps fast-check's default count;
  - a soak reports its count, finds a planted failure, and says it can't soak a property with its own count;
  - a replay of that failure's seed and path, or its seed and count, reproduces it;
  - with `isolate: false`, two files log one line each, not three.

  It also checks that the configs it's given load the setup file.

## Reopen when

- **fast-check adds a global setting that overrides per-assertion counts,** or reads an environment variable itself.
- **fast-check changes `installGlobalPlugin`, `interruptAfterTimeLimit`, `onAllRunsComplete`, `decorateRun`,** or `RunDetails`' `numRuns`, `interrupted`, `seed`, `counterexamplePath` or `runConfiguration`. 5.0.0-beta passes `decorateRun` a second argument, the run's context, which the skip must pass on.
- **fast-check lets `configureGlobal` take a `path`,** or adds a hook on shrinking. Either would let a replay resume a cut-short shrink where it stopped.
- **A soak must reach properties that set their own `numRuns`,** which only replacing `fc.assert` does.
