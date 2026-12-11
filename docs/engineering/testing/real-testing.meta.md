# Real testing: reasons

The reasons for [Real testing](real-testing.md)'s rules.

## The `real` project

- **`<module>.real.test.ts` names tests that run real programs or touch the file system.** Asked for by the owner in review on [#39](https://github.com/DetweilerRyan/split/pull/39#discussion_r4649529184), who suggested `.real.test.ts` and asked for precedent.
  - **The distinction:** Google's _Software Engineering at Google_ separates a test's size, "the resources that are required to run a test case", from its scope, "the specific code paths we are verifying" ([test size and scope](testing-conventions.meta.md#swe-test-sizes)). A small test "must run in a single process" and isn't "allowed to access the network or disk". A medium test "can span multiple processes" but reaches no system other than `localhost`.
  - **Where `prepare-sandbox` fell:** on 2026-11-21, its test was narrow in scope, one script, but medium in size: it ran subprocesses and wrote files.
  - **Why not `.integration.test.ts`:** it's what a Vitest maintainer suggests for separating such tests, with projects named `unit` and `integration` and files `**/*.unit.test.ts` and `**/*.integration.test.ts` ([Vitest discussion #4675](testing-conventions.meta.md#vitest-4675)). But "integration" names scope, so it would mislabel a narrow test.
  - **Precedent:** `.real.` names the size property, and matches the `_real.py` tests in the owner's market-research repository, which use real binaries and loopback without the internet.
  - **Not taken:** Google's own `.medium.test.ts`, a term readers would have to look up.

## Test data

- **The owner's rule,** in a Claude Code session on 2026-12-01: "ban real tests from importing code or configuration from this repo as test data. only fixture or generated data should be used as input in real tests." It followed [#204](https://github.com/DetweilerRyan/split/issues/204), where, on 2026-12-01, oxCrap's reformatting checks read every file in `src/` and `app/`: "i'm not a fan of the oxCrap real tests actually running against the source code in this repo."
- **Why:** a real test that reads the app's code fails when the app changes, though the tool didn't. A path filter on tooling changes then can't tell when to run it ([#203](https://github.com/DetweilerRyan/split/pull/203)). And the tool can't be lifted out with its tests.
- **The subject under test stays allowed.** The ban is on input data. A config's real test, such as `oxlintrc.real.test.ts` on 2026-12-01, must run that config, or it tests nothing; it ran it on code the test wrote. The rule says so, so it isn't read as banning config tests.
- **`scripts/oxcrap/README.real.test.ts` counts as a subject test.** On 2026-12-01, it checked that oxCrap's README showed the defaults `config.ts` set. Both are what it checks, and no program processes them as data. The owner confirmed it on [#208](https://github.com/DetweilerRyan/split/pull/208): "the readme check's are ok".
- **In this document, not testing conventions,** because the owner named it, though on 2026-12-01 most real tests were the tooling's. Testing conventions' "Tests stay offline" applies to every `.real.test.ts` for the same reason. At first, tooling testing linked to the section, though the testing index lets a kind's document point only to conventions and practices documents.

## Covering the tooling's real tests

- **The owner, in a Claude Code session on 2026-12-01:** "can you make sure that the tool testing doc does not exclude the reading of the other test documentation".
- **What excluded it:** this document's index row read "an app `<module>.real.test.ts`, outside `scripts/` and root tooling config", and its first section described only the `real` project. So a session on a tooling real test had no reason to open it, though its test data rules were written for those tests.
- **The change:** the row and the first section now cover every `<module>.real.test.ts`, the app's and the tooling's. The test data section's own note that it covers the tooling's went, since the whole document now does. Tooling testing no longer links here; it tells the reader to follow each other kind's document the index matches.
- **Not taken:** moving the test data rules to testing conventions, beside "Tests stay offline". The owner had named this document for them.
- **Tests that broke the rule when it was added,** on 2026-12-01, moved to fixtures. [#205](https://github.com/DetweilerRyan/split/pull/205) moved `scripts/oxcrap/functions.real.test.ts`'s. `scripts/property-soak.real.test.ts`'s "is loaded by" checks ran the repository's own property test files. They moved to a fixture property in a temporary root, where each config still ran as the subject. The owner chose that over checking the configs' `setupFiles` value, which wouldn't show Vitest runs the setup file ([#207](https://github.com/DetweilerRyan/split/issues/207)).

## Split from testing conventions

- **Split from testing conventions** on #159, as the owner asked in review: "real-teasting.md should be split from this doc" ([comment](https://github.com/DetweilerRyan/split/pull/159#discussion_r4712132812)). It holds the `real` project's definition and this sidecar's naming entry, which was in testing conventions' sidecar.
- **Its example assertion is the repository's own pattern,** reading back what a program wrote, as real tests did on 2026-11-26. It was written for this document rather than copied from a test.
- **The offline rule stayed in testing conventions,** in "Tests stay offline", worded for every `.real.test.ts`, because on 2026-12-01 the tooling's real tests ran in `tooling-real` and needed it too; this document points to it.
- **The `real` project may run no test.** Checked in the code on 2026-12-11: it ran none, since a root tooling config's real test ran in `tooling-real`, as tooling testing asks. It ran `oxlintrc.real.test.ts` until [#166](https://github.com/DetweilerRyan/split/issues/166), on 2026-11-27. `npm test` passed `--passWithNoTests` for it, so it stays ready for the app's first real test.
