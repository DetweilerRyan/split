# Merge testing: reasons and sources

Why [merge-testing.md](merge-testing.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## Asked for

The owner asked in a Claude Code session on 2026-12-16: "do some web research and some serious thinking on how to ensure that the property tests cover as much ground as possible. the property tests are the bread and butter of succesffuly implementing custom crdts and ot types". After the session's findings, the owner asked: "apply the generator improvements to 448 and write the doc".

On 2026-12-17 the owner asked for merge testing that less capable models can keep up: "Can you make sure that what has been built can be continued to be improved on by modals less capable than you are (Fable 5.2). lean towards deep modules and intuitve strateforward merge testing practices that doesn't just rely on documentation, prose and review (possibly intorucing a new category of test files *.merge.property.tsx if it would be helpful). maybe consider introducing reusable, composable and context free crdts that allow for business logic to be sprinkled on top so that the hardest problems are solved. but don't go too far down the generalized crdt path."

So the rules of the document this replaced became code:

- **Its rules on simulating phones** are in the kit's `plans.testing.ts` and `phones.testing.ts`.
- **Its list of contracts** is the kit's tests, which run for every module.
- **Its 5% rule** is a test in the kit, which works out the races from the writes it sees. A new table or link is then counted with nothing added.
- **Its rule to plant a bug by hand for each contract** is `npm run test:mutation:merge`.
- **Its rule to test every pair of changes** went, with the fixed kinds of change it paired. The kit compares each copy with what the same edits come to, worked out from what each phone had heard, as the sources below advise.

**The name** `<module>.merge.property.test.ts`, not the owner's `*.merge.property.tsx`, keeps the `.property.test.ts` ending that the lint rules and test projects already match.

**A fixed seed for the 5% test,** so it fails only when the edits or the kit change. With random seeds, a race in 6% of runs failed it now and then. Each race now shows in at least 8% of runs.

**Tried on a smaller model,** on 2026-12-17: Claude Haiku added an item's note and a person's "paid" mark to the shared room, with only the README to go by.

- **Both passed every merge test,** each with a rule of its own in `settled`. It took about 10 minutes.
- **It found gaps,** now fixed: no steps for something about a person, no mention of the comparison with the Yjs room, and tests that timed out at 5 s on a busy machine.

**The kit's cost,** on 2026-12-17: about 20 s for the room's test, beside the other unit tests.

## The measurements behind them

Taken on 2026-12-16 on the Convex spike, [#448](https://github.com/DetweilerRyan/split/pull/448), whose merge function a server then ran on each phone's changes. Copies have merged as equals since later that day.

- **A random walk rarely raced two phones on one row.** Its phones made changes, sent and heard in any order, from a room with one item and nobody in it. Of 2,000 runs, it raced a rename and a removal of one person in 0%, and a claim and the claimant's removal in 0%. An older write reached the server after a newer one, on one row, in 1%.
- **A seeded room and offline rounds reached each race in 11% to 61% of runs,** once claims carried their value and weighed three times the other changes. The kit does both.
- **Planted bugs, caught on 10 seeds at 100 runs each:**

  | Bug planted by hand                                | Random walk | Rounds, seeded |
  | :------------------------------------------------- | ----------: | -------------: |
  | Claims keep the last arrival, not the latest stamp |        0/10 |           9/10 |
  | A tie on ticks keeps whichever write arrived first |        8/10 |          10/10 |
  | A rename after a removal brings the person back    |       10/10 |          10/10 |

  The claims bug was caught on 5 of 10 seeds until a property checked each claim against its latest write, as `settled` does now.

- **Line coverage said nothing about it:** oxCrap reported the merge function covered at 100% while the claims bug passed every seed.
- **The new generator found a wrong property.** It checked that no two people within seven places of each other share a colour by their place in the shown list. Places count removed people too, which removals, rare under the random walk, showed.
- **Swarm testing, not taken:** leaving a random subset of change kinds out of each run reached no race more often than the seeded room alone did, measured the same day. [Groce et al.](https://www.cefns.nau.edu/~adg326/issta12.pdf) found it reached 42% more compiler crashes; the result may differ for other code.
- **The 5% threshold:** the lowest measured share was 11.4%, so 5% of 1,000 runs fails a generator that stops reaching a race, and almost never fails by chance.

## What the review changed

The owner asked in the same session: "i wan't you to very thoroughly review 448 and 456", then "yes, make the fixes on both pull requests". On 2026-12-17, the review of #448 found bugs its tests had passed, and the kit now checks each:

- **No phone reloaded,** so reused writer ids were never generated. Adding reloads that lose saves reached one in 47% of runs.
- **Every run started from a full room,** so a join placed after the first person, not the last, passed and was called harmless. It lists a new person between two who each joined first.
- **Only states were compared,** and two equal states listed people in different orders.
- **No app was older than another,** so a change it couldn't read was lost unseen. The shared document's own tests check this, not the kit.
- **Nine bugs planted in limits and guards** passed every test, such as no limit on a name's length.

## Sources

Checked on 2026-12-16, and again on 2026-12-17.

- **Yjs's own randomised tests,** [`tests/testHelper.js`](https://github.com/yjs/yjs/blob/main/tests/testHelper.js): a test network delivers one queued message at a time to a random user, and disconnects and reconnects users at random. The tests then compare what users see and the internal structures, and check that no update is left waiting. The source of simulating the network and storing state as it's stored for real.
- **Ditto's testing of an observed-add-remove set,** in ["Testing CRDTs in Rust, From Theory to Practice"](https://dev.to/dittolive/testing-crdts-in-rust-from-theory-to-practice-3l39), 2022: an optimised set was compared with an unoptimised one. The optimised one, from a paper that "passed review", went wrong under one merge order of three peers. The source of comparing an optimised merge with a plain one.
- **Loro 1.13.9's changelog,** [CHANGELOG.md](https://unpkg.com/loro-crdt@1.13.9/CHANGELOG.md): a movable tree's state, kept as changes arrived, diverged from a full replay of its own log. The source of comparing every copy, after every step, with its writes done again from the start.
- **Gomes, Kleppmann, Mulligan and Beresford,** ["Verifying Strong Eventual Consistency in Distributed Systems"](https://arxiv.org/abs/1707.01747), OOPSLA 2017: earlier proofs of published algorithms failed on "false assumptions about the execution environment". The source of generating the faults the design assumes away.
- **QuickCheck's `cover`,** in [Test.QuickCheck](https://hackage.haskell.org/package/QuickCheck-2.10/docs/Test-QuickCheck.html): it reports when a labelled case falls below its share. fast-check has [`fc.statistics`](https://fast-check.dev/docs/api/functions/statistics/), which reports how many inputs fall in each category, hence the coverage test.
- **ot-fuzzer,** [github.com/ottypes/fuzzer](https://github.com/ottypes/fuzzer), and [json1](https://github.com/ottypes/json1): random operations test an OT type, and json1's README says the fuzzer "finds convergence bugs" after "a million or so iterations". The source of measuring which races a run reaches, rather than trusting chance.
