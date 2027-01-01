# `test-flaky.real.test.ts`: reasons

Why some tests in [`test-flaky.real.test.ts`](test-flaky.real.test.ts) have longer time limits than their project's. Read this only when changing or questioning one. Writing a test there needs nothing from this file.

Each time below was measured on 2027-01-01. "The ten runs" are the last ten of CI on `main` to that day. "The sandbox" is a Docker Sandbox, with Vitest kept to four processors as GitHub's runner has.

## The tests that measure one test

- **60 s for the tests that measure one test,** on their `describe`. Beside another file's programs, their work outran the project's 15 s. On 2027-01-01, each started the real Vitest once a run, up to four times, and git for a comparison.
  - **The case.** [#548](https://github.com/DetweilerRyan/split/issues/548): `main`'s runs [53193170927](https://github.com/DetweilerRyan/split/actions/runs/53193170927) and [53202690577](https://github.com/DetweilerRyan/split/actions/runs/53202690577) each failed on one test alone, "counts the failures of a test a hook always skips on origin/main". It started Vitest four times, and took 15,250 and 15,711 ms.
  - **`check-entry-imports.real.test.ts` slowed it.** On 2027-01-01 that file's tests ran at once, each analysing an app with Next.js. In the ten runs, the test took 8,019 to 15,711 ms in the five where it ran beside that file. It took 2,969 to 4,942 ms in the five where it ran after it. In the sandbox it took 2.5 s alone, and 7.7 to 9.3 s beside that file.
  - **`typecheck.real.test.ts`, which #548 suspected, didn't.** In each of the ten runs, its tests began 10 s or more after the test had ended. In the two that failed, they began 40 s or more after. Beside it in the sandbox, the test took 3.0 s.
  - **60 s was the limit of the project's other slow tests** on 2027-01-01, and is 3.8 times the test's slowest run.
  - **The limit could stop only two of these tests** on 2027-01-01. The rest waited in `spawnSync`, which Vitest can't interrupt, so a hung one would run on under any limit. That day, a test that slept 3 s there under a 1 s limit failed after 3,005 ms.
  - **Not taken: a longer limit on the project.** In the ten runs, no other test on its 15 s took over 6,227 ms.
  - **Not taken: a limit on the one test.** Three more of the `describe`'s tests took 10,040 to 13,962 ms in the ten runs.
  - **Not taken: one run in place of two in the test that failed.** Its neighbours that make one run took 8,329 to 10,364 ms in the two failed runs.
  - **Not taken: running `check-entry-imports.real.test.ts`'s tests one at a time,** with `--maxConcurrency=1`. In the sandbox, the test then took 3.0 s beside that file, and the project 108 s against 107 s. That file alone took 39 s in place of 26 s, and 34 s in place of 12 s on 16 processors. It would undo [that file's own decision](../check-entry-imports/README.meta.md), and leave these tests no more room beside any other file's programs.
  - **Cost:** a test here that grows slow for a real reason fails only past 60 s.
  - **Reopen when:** one of these tests takes over 30 s on `main`, or another on the project's 15 s takes over 10 s.
- **45 s for the real Vitest to note its PID,** in the `describe`'s two tests that wait for it. A `describe`'s limit doesn't reach a wait inside a test. The helper's own 12 s fits the fake Vitest, under the project's 15 s.
  - **The case.** [A review of #552](https://github.com/DetweilerRyan/split/pull/552#discussion_r5119303037) found that "leaves nothing running when interrupted in a try" kept the 12 s. Its program waits 5 s for its load to settle, then starts Vitest, which left one start about 7 s.
  - **That wait took 5.7 s alone in the sandbox.** Beside `oxlintrc.real.test.ts` and `check-entry-imports.real.test.ts`, with `stress-ng --cpu 12` on the same processors, it took 7.7 to 8.9 s. That load had reproduced #548's failure. With 24 workers it took 9.4 to 10.3 s. With 40 the test failed three times of three, at 12 s, under its 60 s.
  - **With 45 s, the test passed three times of three under the 40 workers,** its wait at 15.7 to 16.2 s.
  - **No run of CI showed it fail.** In the ten runs the test took 5.8 to 7.3 s, each time after `check-entry-imports.real.test.ts` had ended.
  - **The other test's wait had more room,** and changed for the same reason. "makes no more tries once the program was killed outright" has no load to settle. Its wait took 0.7 s alone, and 7.1 to 10.1 s under the 40 workers.
  - **45 s leaves the wait's own message time to show** before the 60 s ends the test.
  - **Not changed: the two tests' 3 s and 8 s waits for a process to end.** Under the 40 workers, the rest of each test took 1.7 s and 1.9 s at most. Of that, 1.5 s is the fixture test's own sleep, which no load lengthens.
  - **Not taken: a longer wait in the helper, for every test.** The tests outside the `describe` run under the project's 15 s. A longer wait there would never show its own message.
  - **Reopen when:** one of the two waits takes over 20 s on `main`.
