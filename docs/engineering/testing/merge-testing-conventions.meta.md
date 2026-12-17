# Merge testing conventions: reasons and sources

Why [merge-testing-conventions.md](merge-testing-conventions.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## Asked for

The owner asked in a Claude Code session on 2026-12-16: "do some web research and some serious thinking on how to ensure that the property tests cover as much ground as possible. the property tests are the bread and butter of succesffuly implementing custom crdts and ot types". After the session's findings, the owner asked: "apply the generator improvements to 448 and write the doc".

## The measurements behind them

Taken on 2026-12-16 on the Convex spike, [#448](https://github.com/DetweilerRyan/split/pull/448), whose merge function a server then ran on each phone's changes. Copies have merged as equals since later that day.

- **A random walk rarely raced two phones on one row.** Its phones made changes, sent and heard in any order, from a room with one item and nobody in it. Of 2,000 runs, it raced a rename and a removal of one person in 0%, and a claim and the claimant's removal in 0%. An older write reached the server after a newer one, on one row, in 1%.
- **A seeded room and offline rounds reached each race in 11% to 61% of runs,** once claims carried their value and weighed three times the other changes. Those are the rules under [Simulating the phones](merge-testing-conventions.md#simulating-the-phones).
- **Planted bugs, caught on 10 seeds at 100 runs each:**

  | Bug planted by hand                                | Random walk | Rounds, seeded |
  | :------------------------------------------------- | ----------: | -------------: |
  | Claims keep the last arrival, not the latest stamp |        0/10 |           9/10 |
  | A tie on ticks keeps whichever write arrived first |        8/10 |          10/10 |
  | A rename after a removal brings the person back    |       10/10 |          10/10 |

  The claims bug was caught on 5 of 10 seeds until a property checked each claim against its latest write, the rule under [What each run checks](merge-testing-conventions.md#what-each-run-checks).

- **Line coverage said nothing about it:** oxCrap reported the merge function covered at 100% while the claims bug passed every seed.
- **The new generator found a wrong property.** It checked that no two people within seven places of each other share a colour by their place in the shown list. Places count removed people too, which removals, rare under the random walk, showed.
- **Swarm testing, not taken:** leaving a random subset of change kinds out of each run reached no race more often than the seeded room alone did, measured the same day. [Groce et al.](https://www.cefns.nau.edu/~adg326/issta12.pdf) found it reached 42% more compiler crashes; the result may differ for other code.
- **The 5% threshold:** the lowest measured share was 11.4%, so 5% of 1,000 runs fails a generator that stops reaching a race, and almost never fails by chance.

## What the review changed

The owner asked in the same session: "i wan't you to very thoroughly review 448 and 456", then "yes, make the fixes on both pull requests". On 2026-12-17, the review of #448 found bugs its tests had passed, and each became a rule here:

- **No phone reloaded,** so reused writer ids were never generated. Adding reloads that lose saves reached one in 47% of runs.
- **Every run started from a full room,** so a join placed after the first person, not the last, passed and was called harmless. It lists a new person between two who each joined first.
- **Only states were compared,** and two equal states listed people in different orders.
- **No app was older than another,** so a change it couldn't read was lost unseen.
- **Nine bugs planted in limits and guards** passed every test, such as no limit on a name's length.

## Sources

Checked on 2026-12-16, and again on 2026-12-17.

- **Yjs's own randomised tests,** [`tests/testHelper.js`](https://github.com/yjs/yjs/blob/main/tests/testHelper.js): a test network delivers one queued message at a time to a random user, and disconnects and reconnects users at random. The tests then compare what users see and the internal structures, and check that no update is left waiting. The source of simulating the network and storing state as it's stored for real.
- **Ditto's testing of an observed-add-remove set,** in ["Testing CRDTs in Rust, From Theory to Practice"](https://dev.to/dittolive/testing-crdts-in-rust-from-theory-to-practice-3l39), 2022: an optimised set was compared with an unoptimised one. The optimised one, from a paper that "passed review", went wrong under one merge order of three peers. The source of comparing an optimised merge with a plain one.
- **Loro 1.13.9's changelog,** [CHANGELOG.md](https://unpkg.com/loro-crdt@1.13.9/CHANGELOG.md): a movable tree's state, kept as changes arrived, diverged from a full replay of its own log. The source of checking a rebuild against the state kept as changes arrive.
- **Gomes, Kleppmann, Mulligan and Beresford,** ["Verifying Strong Eventual Consistency in Distributed Systems"](https://arxiv.org/abs/1707.01747), OOPSLA 2017: earlier proofs of published algorithms failed on "false assumptions about the execution environment". The source of generating the faults the design assumes away.
- **QuickCheck's `cover`,** in [Test.QuickCheck](https://hackage.haskell.org/package/QuickCheck-2.10/docs/Test-QuickCheck.html): it reports when a labelled case falls below its share. fast-check has [`fc.statistics`](https://fast-check.dev/docs/api/functions/statistics/), which reports how many inputs fall in each category, hence the coverage test.
- **ot-fuzzer,** [github.com/ottypes/fuzzer](https://github.com/ottypes/fuzzer), and [json1](https://github.com/ottypes/json1): random operations test an OT type, and json1's README says the fuzzer "finds convergence bugs" after "a million or so iterations". The source of testing every pair exhaustively, rather than relying on a random run to reach it.
