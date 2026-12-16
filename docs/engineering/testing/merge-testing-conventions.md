# Merge testing conventions

## What these conventions cover

These rules are for testing code that merges changes several phones make without hearing each other. That includes:

- the room document's layout and its changes, which [Sync](../sync.md) describes;
- a CRDT, or an operational transform type, of our own;
- a server that puts phones' changes in order.

Every such test also follows [Testing conventions](testing-conventions.md). A property test also follows [Property testing](property-testing.md).

## Simulating the phones

- **Simulate the network, not the library.** Generate phones that make changes, send them and hear back, each as its own step.
- **Start every run from a room every phone has heard,** with people and items in it. A run that starts empty spends its changes setting the table, and rarely races two phones on one row.
- **Generate rounds of offline changes.** In each round, each phone makes a few changes without hearing the others, then some phones send and some hear back.
  - **Make sending and hearing optional in each round,** so a phone can stay offline across rounds.
  - **Keep a free walk of single steps beside the rounds,** for orders rounds don't make. For example, a phone hears in the middle of another's burst.
- **Deliver what the real network can deliver:** in any order across phones, more than once, and late.
- **Generate the faults the design assumes away,** such as two tabs on one phone, or a reload between sending and hearing back. Then either handle each one, or keep a test that shows the code relies on its assumption.
- **Make phones pick the same row often.** Choose among few people and items, and give the table's most common changes more weight.
- **Generate a written value as given, not as a toggle of what the phone sees.** Two phones that see the same room toggle the same way, so they never write opposite values.
- **Store the state between steps the way it's stored for real.** For example, pass a database document through JSON, or Yjs's state through an encoded update.

For example, in each round every phone makes up to four changes. A shuffled subset of phones then sends, one maybe twice, and a subset hears back.

## What each run checks

- **Check the merge laws.** Each catches a different bug:
  - every phone reads the same room once each has heard the others;
  - a change that arrives twice changes nothing;
  - changes made at once read the same whichever order they arrive in.
- **Check each business rule against an answer the generator knows,** such as the latest-stamped write to each row in the log. A merge that applies the wrong rule the same way everywhere still passes the merge laws.
- **Check the state's own invariants after every step,** on the server and on every phone, not only once the run ends. For example: every claim points at a person and an item the room still lists.
- **Check that a rebuild from the full log equals the state kept as changes arrive,** wherever the code keeps both.
- **Compare an optimised merge with a plain one written to be obviously right,** wherever both exist.

## Every pair, not a sample

- **Test every pair of changes two phones make at once to one row,** in an example test with `it.each`. Cover:
  - each kind of change against each kind;
  - each relation of their clocks: earlier, equal and later;
  - each order of arrival, with and without one arriving twice.
- **Keep the random runs for longer histories,** which no enumeration can cover.

## Measuring what the generator reaches

- **List the races the rules decide,** each as two changes made at once to one row. Add the delivery faults: a change sent twice, an older write arriving after a newer one, and a tie on clocks.
- **Count a race only when neither phone had heard the other's change.** Record, for each change, the changes its phone had applied when it made it.
- **Write a test that fails when the generator reaches a race in fewer than 5% of 1,000 runs.** It samples with `fc.sample`, so disable `property/no-random` on that line, saying why.
- **Measure a change to the generator by planted bugs, not coverage.** Plant each race bug by hand, then count how many of 10 seeds catch it at the default number of runs. [Mutation testing practices](mutation-testing-practices.md) say how to break code by hand.

## When one fails

- **Follow [When one fails](property-testing.md#when-one-fails)** for a failing property.
- **When a coverage test fails, change the generator, not its threshold.** Lower the threshold only when the code changed so the race can no longer happen.

## Changing this document

The reasons for these conventions, their sources and the measurements behind them are in [merge-testing-conventions.meta.md](merge-testing-conventions.meta.md). Read it only when changing or questioning a convention here.
