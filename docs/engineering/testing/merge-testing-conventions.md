# Merge testing conventions

## What these conventions cover

These rules are for testing code that merges changes several phones make without hearing each other. That includes:

- the room document's layout and its changes, which [Sync](../sync.md) describes;
- a CRDT, or an operational transform type, of our own;
- a server that puts phones' changes in order.

Every such test also follows [Testing conventions](testing-conventions.md). A property test also follows [Property testing](property-testing.md).

## Simulating the phones

- **Simulate the network, not the library.** Generate phones that make changes, send them and hear back, each as its own step.
- **Start most runs from a room every phone has heard,** with people and items in it. A run that starts empty spends its changes setting the table, and rarely races two phones on one row. Start some from nothing, so two people can each join first.
- **Generate rounds of offline changes.** In each round, each phone makes a few changes without hearing the others, then some phones send and some hear back.
  - **Make sending and hearing optional in each round,** so a phone can stay offline across rounds.
  - **Keep a free walk of single steps beside the rounds,** for orders rounds don't make. For example, a phone hears in the middle of another's burst.
- **Deliver what the real network can deliver:** in any order, more than once, late, cut short, and passed on by another phone.
- **Sync copies in pairs, phone to phone as well as through the server,** when the design lets phones sync directly.
- **Let any copy drop its log at any step,** when the design compacts.
- **Reload phones from a copy they stored some steps ago,** as when their last saves failed, then let them write again.
- **Generate the faults the design assumes away,** such as an id added twice, or two tabs sharing a writer id. Then either handle each one, or keep a test that shows the code relies on its assumption.
- **Make phones pick the same row often.** Choose among few people and items, and give the table's most common changes more weight.
- **Generate a written value as given, not as a toggle of what the phone sees.** Two phones that see the same room toggle the same way, so they never write opposite values.
- **Store the state between steps the way it's stored for real.** For example, pass a database document through JSON, or Yjs's state through an encoded update.

For example, in each round every phone makes up to four changes. A shuffled subset of phones then sends, one maybe twice, and a subset hears back.

## What each run checks

- **Check the merge laws.** Each catches a different bug:
  - every phone reads the same room once each has heard the others, through the server and without it;
  - a change that arrives twice changes nothing;
  - changes made at once read the same whichever order they arrive in.
- **Compare what a person sees, as well as the state.** Two equal states can list rows in a different order.
- **Check each business rule against an answer the generator knows,** such as the latest-stamped write to each row in the log. A merge that applies the wrong rule the same way everywhere still passes the merge laws.
- **Check the state's own invariants after every step,** on the server and on every phone, not only once the run ends. For example: every claim points at a person and an item the room still lists.
- **Check that a rebuild from the full log equals the state kept as changes arrive,** wherever the code keeps both.
- **Compare an optimised merge with a plain one written to be obviously right,** wherever both exist.

## Testing each production contract

- **Give each contract in [Merge design](../merge-design.md#meet-each-production-contract) a test of its own,** named for what it promises.
- **Test the contracts below as these bullets say:**
  - **Sync by difference:** count the changes a message carries against the difference between the two copies' versions.
  - **Compact safely:** check that a copy receiving sent changes reads the same as a whole-state merge of the two copies.
  - **Grow with the rows:** rewrite one value hundreds of times, and check the stored size grows by digits only.
  - **Stay fast:** build a room far larger than a real one, such as 1,000 people, within the default test timeout.
  - **Check each change on its own:** replace each field in turn with any JSON value. Check that nothing throws, and that honest changes beside it still apply.
  - **Hold what it can't read:** rename some kinds as an older app would meet them, and store the copy. Restore the names, load it, and check it ends where an updated copy did.
  - **Never reuse a writer id:** reload a phone that lost its saves, and check its later changes and its lost ones both survive.
  - **Say when a change is refused:** try one value past each limit.
  - **Store exactly:** pass every copy through its storage format between steps.
- **Plant at least one bug for each contract, and one for each limit and guard,** and check a test fails. List the bugs, and which tests caught each, in the pull request.
  - **Name each contract with no planted bug** there too.
  - **Don't call a surviving bug harmless until a search for an input that shows it has failed.**

## Testing a change of shape

- **Check that each converter agrees with the merge,** over generated pairs of copies: merging two converted rooms equals converting the two merged. Share one test among all converters.
- **Keep a stored room, and a change of each kind converted, as fixtures** for each format the app still reads. Take them from the app that wrote them, and check that each loads. Delete them with the converter.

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
