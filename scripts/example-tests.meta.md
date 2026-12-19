# example-tests.ts: reasons and sources

Why [`example-tests.ts`](example-tests.ts) works as it does. Read this only when changing or questioning the script. Running it needs nothing from this file; [property testing](../docs/engineering/testing/property-testing.md#writing-one) says when to run it.

Each description of the script and the repository below is as [#261](https://github.com/DetweilerRyan/split/pull/261) and [#266](https://github.com/DetweilerRyan/split/pull/266) left them on 2026-12-08.

## Why a script

- **The owner asked for one** on [#261](https://github.com/DetweilerRyan/split/pull/261#discussion_r4844910305), on 2026-12-08: "this is a lot of steps, anyway to simply them? maybe add a new npm script or compose/decompose the existing npm scripts to make this easier". The hand-mutant check had become a Vitest command with three filters, a second run under `scripts/`, and two flags, each added after a review of #261 found a case it missed.

## Which tests it runs

- **The module's own example tests:** `<module>.test.ts(x)`, `<module>.browser.test.ts(x)`, `<module>.<topic>.browser.test.ts(x)` and `<module>.real.test.ts`, beside it. Only the module's own count, as the owner chose for the rule ([recorded](https://github.com/DetweilerRyan/split/pull/261#issuecomment-7524524793)).
  - **A topic browser test is the module's own too.** [Component and hook testing](../docs/engineering/testing/component-and-hook-testing.md) gives a browser test that needs a fresh page a file named `<Component>.<topic>.browser.test.tsx`. The first version missed these, which #266's review found: a hand mutant only they killed looked like it survived.
- **No `.service.test.ts`:** a service test is an example test too, but it needs Docker and a local copy of its service, and only `npm run test:service` starts them. The script would need that setup to run one. #266's definition of an example test, which includes service tests, raised this.
- **It names the files it finds, rather than excluding the property files.** Vitest's `--exclude` doesn't reach a project's own `exclude`: with `--exclude '**/*.property.test.ts'`, `vitest list src/domain/money/currency` still listed `currency.property.test.ts` in `unit` and `polyfill`. An independent review of #261 found this, citing [vitest#7373](https://github.com/vitest-dev/vitest/issues/7373). Checked on 2026-12-08 with Vitest 5.0.5.
- **Only modules in `src/`, `app/` and `scripts/`:** those are the folders whose tests the configs it runs pick up. The tooling config also runs `e2e/thisMachine.test.ts`, but the eighth independent review of #261 found the script ran no test for `e2e/thisMachine.ts` and still reported a failure. From then on, it refused such a path with exit status 2.
- **The real tests too:** a real test can kill a mutant that no other example test kills, and a tooling module can keep its example tests in a `.real.test.ts` beside a plain `.property.test.ts`. The second independent review of #261 found this, in `scripts/lint/`.

## Which configs run them

- **The app's tests run once, under `vitest.config.ts`,** which picks each file's projects: `unit` and `polyfill`, `browser` or `real`.
- **A tooling module's tests run under `vitest.tooling.config.ts`, and its real tests under `vitest.tooling-real.config.ts`,** since each config excludes the other's files.
- **The Stop hook's modules run under its mutation config, unit and real tests together,** from 2026-12-19, for the reason [property-only-mutants' sidecar](property-only-mutants.meta.md#the-configs-it-writes) gives.
- **A config with no files isn't run.** Vitest exits 1 when it finds no test files, which a reader could take for a failing test. The sixth independent review of #261 found this, for the five of the eight tooling modules with properties that have no real test. The manual command added `--passWithNoTests`; skipping the run says the same with less output.
- **Every run goes ahead after one fails,** so a failure under one config doesn't hide another's.

## What it prints and exits with

- **Exit status 1 when any test fails, 2 for a path it can't check, and 0 otherwise,** including a module with no example tests. A mutant applied by hand survives the example tests when it exits 0.
- **Vitest's own output, then one line of its own,** saying whether every test passed.
