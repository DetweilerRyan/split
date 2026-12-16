# Merge testing conventions: reasons and sources

Why [merge-testing-conventions.md](merge-testing-conventions.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## Asked for

The owner asked in a Claude Code session on 2026-12-16: "do some web research and some serious thinking on how to ensure that the property tests cover as much ground as possible. the property tests are the bread and butter of succesffuly implementing custom crdts and ot types". After the session's findings, the owner asked: "apply the generator improvements to 448 and write the doc".

## The measurements behind them

Taken on 2026-12-16 on the Convex spike, [#448](https://github.com/DetweilerRyan/split/pull/448), whose merge function a server runs on each phone's changes.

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

## Sources

Checked on 2026-12-16.

- **Yjs's own randomised tests,** [`tests/testHelper.js`](https://github.com/yjs/yjs/blob/main/tests/testHelper.js): a test network delivers one queued message at a time to a random user, and disconnects and reconnects users at random. The tests then compare the users' internal structures, and run under both update encodings. The source of simulating the network and storing state as it's stored for real.
- **Ditto's testing of an observed-remove set,** in ["Testing CRDTs in Rust, From Theory to Practice"](https://dev.to/dittolive/testing-crdts-in-rust-from-theory-to-practice-3l39), 2022: comparing an optimised set with an unoptimised one found that the optimised one, from a peer-reviewed paper, diverged under one merge order of three peers. The source of comparing an optimised merge with a plain one.
- **Loro 1.13.9's changelog,** [CHANGELOG.md](https://unpkg.com/loro-crdt@1.13.9/CHANGELOG.md): a movable tree's state, kept as changes arrived, diverged from a full replay of its own log. The source of checking a rebuild against the state kept as changes arrive.
- **Gomes, Kleppmann, Mulligan and Beresford,** ["Verifying Strong Eventual Consistency in Distributed Systems"](https://arxiv.org/abs/1707.01747), OOPSLA 2017: earlier proofs of published algorithms failed on false assumptions about the network. The source of generating the faults the design assumes away.
- **QuickCheck's `cover` and `checkCoverage`,** in [Test.QuickCheck](https://hackage.haskell.org/package/QuickCheck-2.10/docs/Test-QuickCheck.html): a test fails when a labelled case falls below its share. fast-check has [`fc.statistics`](https://fast-check.dev/docs/api/functions/statistics/), which reports shares but fails nothing, hence the coverage test.
- **ot-fuzzer,** [github.com/npcole/fuzzer](https://github.com/npcole/fuzzer), and [json1](https://github.com/streamich/json1): random pairs of operations check an OT type's convergence property, TP1, and json1's authors report bugs found only after about a million runs. The source of testing every pair exhaustively, rather than relying on a random run to reach it.
