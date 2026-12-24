# Merge testing: reasons and sources

Why [merge-testing.md](merge-testing.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The rules are code, in a kit every module runs

- **Most of what a merge test must do is in the kit, not in the merge-testing guide,** so a less capable model can keep the tests up without relying on documentation, prose and review.
  - **How phones are simulated** is in the kit's `plans.testing.ts` and `phones.testing.ts`.
  - **The list of promises** is the kit's tests, which run for every module.
  - **The share of runs that must race** is a test in the kit. It works out the races from the writes it sees, so a new part is counted with nothing added.
  - **Planting a bug for each promise** is `npm run test:mutation:merge`.
- **The kit compares each copy with what the same edits come to,** worked out from what each phone had heard, as the [sources](#sources) advise.
  - **Option not taken: a test of every pair of changes.** It paired the fixed kinds of change the earlier module had.
- **Tried on a smaller model,** on 2026-12-17: Claude Haiku added an item's note and a person's "paid" mark to the shared room, with only the README to go by.
  - **Both passed every merge test,** each with a rule of its own in `settled`. It took about 10 minutes.
  - **It found gaps,** since closed: no steps for something about a person, no mention of the comparison with the Yjs room, and tests that timed out at 5 s on a busy machine.
- **Cost,** on 2026-12-17: about 20 s for the room's test, beside the other unit tests.

## The file's name

- **`<module>.merge.property.test.ts` keeps the `.property.test.ts` ending,** which the lint rules and test projects already match.
  - **Option not taken: `*.merge.property.tsx`.** The lint rules and test projects match the other ending.

## A seeded room, and rounds offline

Measured on 2026-12-16 on [#448](https://github.com/DetweilerRyan/split/pull/448), whose merge function a server then ran on each phone's changes. Copies have merged as equals since later that day.

- **The kit starts from a seeded room and takes phones offline in rounds,** since a random walk rarely raced two phones on one row.
  - **The random walk:** phones made changes, sent and heard in any order, from a room with one item and nobody in it. Of 2,000 runs, it raced a rename and a removal of one person in 0%, and a claim and the claimant's removal in 0%. An older write reached the server after a newer one, on one row, in 1%.
  - **A seeded room and offline rounds reached each race in 11% to 61% of runs,** once claims carried their value and weighed three times the other changes.
  - **Planted bugs, caught on 10 seeds at 100 runs each:**

    | Bug planted by hand                                | Random walk | Rounds, seeded |
    | :------------------------------------------------- | ----------: | -------------: |
    | Claims keep the last arrival, not the latest stamp |        0/10 |           9/10 |
    | A tie on ticks keeps whichever write arrived first |        8/10 |          10/10 |
    | A rename after a removal brings the person back    |       10/10 |          10/10 |

  - **Option not taken: swarm testing,** leaving a random subset of change kinds out of each run. It reached no race more often than the seeded room alone did. [Groce et al.](https://www.cefns.nau.edu/~adg326/issta12.pdf) found it reached 42% more compiler crashes; the result may differ for other code.
- **`settled` checks each rule against the edits that were made,** not against another copy. The claims bug was caught on 5 of 10 seeds until a property checked each claim against its latest write.
- **Line coverage isn't the measure.** oxCrap reported the merge function covered at 100% while the claims bug passed every seed.
- **The new generator found a wrong property.** It checked that no two people within seven places of each other share a colour by their place in the shown list. Places count removed people too, which removals, rare under the random walk, showed.

## The test that edits race often enough

- **A subject with many kinds of edit is split, not excused.** A run makes a fixed number of edits, so each kind's share falls as kinds are added. With 18 in one run of the parts' own test, three races fell to between 2.8% and 4.8%; as halves of 10 and 11, the rarest were 23.8% and 13.0% (measured 2026-12-23).
- **The kind an edit keeps for itself is read from the part of its number that didn't decide it keeps one.** Read from the number itself, a multiple of 3, a subject with 3, 6 or 9 kinds gave those kept choices to a third of its kinds: with 18, some were made in 50% to 65% of runs and the rest in 17% to 30% (measured 2026-12-23).
- **The threshold is 5%.** The lowest measured share was 11.4%, so 5% of 1,000 runs fails a generator that stops reaching a race, and almost never fails by chance.
- **Its seed is fixed,** so it fails only when the edits or the kit change. With it, each race showed in at least 8% of runs.
  - **Option not taken: a random seed.** A race in 6% of runs then failed it now and then.

## Faults the kit plays

On 2026-12-17, a review of #448 found bugs its tests had passed. The kit plays each fault that hid one:

- **A phone reloads, and loses saves.** With no reload, a reused writer id was never generated. With them, one was in 47% of runs.
- **A room starts with nobody in it, too.** With every run starting full, a join placed after the first person, not the last, passed. It lists a new person between two who each joined first.
- **Copies are compared as shown, not only as stored.** Two equal states listed people in different orders.
- **The kit checks limits and guards.** Nine bugs planted in them passed every test, such as no limit on a name's length.
- **An app older than another is the shared document's own test, not the kit's.** With every app the same, a change one couldn't read was lost unseen.

## Sources

Checked on 2026-12-16, and again on 2026-12-17.

- **Yjs's own randomised tests,** [`tests/testHelper.js`](https://github.com/yjs/yjs/blob/main/tests/testHelper.js): a test network delivers one queued message at a time to a random user, and disconnects and reconnects users at random. The tests then compare what users see and the internal structures, and check that no update is left waiting. The source of simulating the network and storing state as it's stored for real.
- **Ditto's testing of an observed-add-remove set,** in ["Testing CRDTs in Rust, From Theory to Practice"](https://dev.to/dittolive/testing-crdts-in-rust-from-theory-to-practice-3l39), 2022: an optimised set was compared with an unoptimised one. The optimised one, from a paper that "passed review", went wrong under one merge order of three peers. The source of comparing an optimised merge with a plain one.
- **Loro 1.13.9's changelog,** [CHANGELOG.md](https://unpkg.com/loro-crdt@1.13.9/CHANGELOG.md): a movable tree's state, kept as changes arrived, diverged from a full replay of its own log. The source of comparing every copy, after every step, with its writes done again from the start.
- **Gomes, Kleppmann, Mulligan and Beresford,** ["Verifying Strong Eventual Consistency in Distributed Systems"](https://arxiv.org/abs/1707.01747), OOPSLA 2017: earlier proofs of published algorithms failed on "false assumptions about the execution environment". The source of generating the faults the design assumes away.
- **QuickCheck's `cover`,** in [Test.QuickCheck](https://hackage.haskell.org/package/QuickCheck-2.10/docs/Test-QuickCheck.html): it reports when a labelled case falls below its share. fast-check has [`fc.statistics`](https://fast-check.dev/docs/api/functions/statistics/), which reports how many inputs fall in each category, hence the coverage test.
- **ot-fuzzer,** [github.com/ottypes/fuzzer](https://github.com/ottypes/fuzzer), and [json1](https://github.com/ottypes/json1): random operations test an OT type, and json1's README says the fuzzer "finds convergence bugs" after "a million or so iterations". The source of measuring which races a run reaches, rather than trusting chance.
