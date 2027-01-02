# `test-flaky.real.test.ts`: reasons

Why some tests in [`test-flaky.real.test.ts`](test-flaky.real.test.ts) have longer time limits than their project's, and why its lock test reads a process's open files as it does. Read this only when changing or questioning one. Writing a test there needs nothing from this file.

Each time under the first heading was measured on 2027-01-01. "The ten runs" are the last ten of CI on `main` to that day. "The sandbox" is a Docker Sandbox, with Vitest kept to four processors as GitHub's runner has.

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
  - **The other test's wait has 45 s too, though it had more room.** "makes no more tries once the program was killed outright" has no load to settle. Its wait took 0.7 s alone, and 7.1 to 10.1 s under the 40 workers.
  - **45 s leaves the wait's own message time to show** before the 60 s ends the test.
  - **The two tests' waits for a process to end stay at 3 s and 8 s.** Under the 40 workers, the rest of each test took 1.7 s and 1.9 s at most. Of that, 1.5 s is the fixture test's own sleep, which no load lengthens.
  - **Not taken: a longer wait in the helper, for every test.** The tests outside the `describe` run under the project's 15 s. A longer wait there would never show its own message.
  - **Reopen when:** one of the two waits takes over 20 s on `main`.

## The test of the lock

Each count below was made on 2027-01-02, in a Docker Sandbox that other work shared. What the tests and their programs did is as they were that day.

- **A file closed between the listing and the read counts as one the process doesn't hold.** The test lists a process's open files, then reads where each points. A process at work closes files in between, and reading a closed one throws `ENOENT`. Any other error still fails the test.
  - **The case.** [#559](https://github.com/DetweilerRyan/split/issues/559): [run 53231434138](https://github.com/DetweilerRyan/split/actions/runs/53231434138) failed on this test alone, with `ENOENT: no such file or directory, readlink '/proc/13643/fd/3'`.
  - **Only the fake Vitest was closing such a file then.** The test listed just after that fake noted its PID, while its shell put its output back and became `sleep`. The fake stress-ng had been `sleep` for 5 s, and the program's own `fd/3` was the lock.
  - **A copy of those steps threw 23 times in 1,000,** 9 of them on `fd/3`, looking for the PID every 50 ms as the test does. Looking without a pause, it threw 1,196 times in 2,000. With the skip, it threw in none of 2,000, and skipped 1,249 files.
  - **The skip hides no lock.** A process that was passed the lock holds it until it ends, so its entry stays there to read. With the lock passed to stress-ng or to Vitest, the test failed. It failed too with the lock closed by the program, and with the program started without `flock`.
  - **Not taken: listing again until every read works.** A process that never rests gives the test no last listing.
  - **Not taken: the kernel's own list, `/proc/locks`.** It names only the process that took a lock. It listed `flock` alone, while a shell and a `sleep` under it held the lock too.
  - **Not taken: `statSync` with `throwIfNoEntry: false`, and no catch,** comparing each file's device and inode with the lock's. It would change how the test knows the lock, which the case didn't call for.
  - **Reopen when:** the test fails again on a process's open files.
- **The reading has a test of its own, on the test's own process.** Its comment says why that test meets a closed file every time, where the lock's test meets one by chance.
  - **Without the skip it failed 20 times of 20,** each with `ENOENT` on `fd/22`, and in 3 runs of 3 of its whole file. The lock's test passed in all 3.
  - **Not taken: a fake Vitest that keeps opening and closing files,** so that the lock's test fails without the skip. With one that did so 300,000 times, that test failed 5 times of 10 without the skip. The fake would gain a mode for one test, and a loop that a killed program leaves running.
  - **Cost:** the test leans on how Node lists a folder. Were that to change, the test would pass without meeting a closed file.
- **The skip is for `ENOENT` alone, so a process that ends mid-read fails the test until it's reaped.** None of the three ends inside the test's 15 s unless something else is wrong, and failing then is the safer answer.
  - **A killed child that Node hadn't reaped gave `EACCES`,** to the read and to the listing, 200 times of 200, 20 ms after the kill. Once reaped, it gave `ENOENT` to both, 200 times of 200. The program under `flock` is such a child of the test.
  - **A killed `sleep` under another running program went from `EACCES` to `ENOENT` inside 1 ms,** as [the review of #561](https://github.com/DetweilerRyan/split/pull/561#discussion_r5120291138) measured. Of 200 reads 50 µs after the kill, 198 gave `EACCES`. Of 200 at 200 µs, 194 gave `ENOENT`, and at 1 ms all 200. The two fakes are such processes.
  - **So only a process reaped between the listing and a read counts as holding nothing.** One reaped before the listing fails the test at the listing.
  - **Not taken: a look at the process after the reads,** to tell one that ended from one that closed a file. It guards a case the test's programs can't reach alone.
