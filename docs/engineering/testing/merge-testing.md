# Merge testing

## What this kind of test is

A merge test, `<module>.merge.property.test.ts`, checks that what people do on phones that can't hear each other still merges. It calls `describeMerging`, from [`sharedDocument.testing.ts`](../../../src/utils/shared-document/sharedDocument.testing.ts). You say how to make each edit. The kit does the rest:

- **It plays the edits on three phones and a server.** Phones go offline, reload, lose saves and drop their logs. Messages arrive twice, cut short, out of order or with some lost.
- **It checks every promise of the [shared document](../../../src/utils/shared-document/sharedDocument.readme.md),** and your rules.
- **It fails when the edits race too rarely to test anything.**

It runs in the `unit` project, and follows [Property testing](property-testing.md) too.

## How the conventions apply

This is all of a merge test for a list of books:

```ts
describeMerging<ShelfEdit, Shelf>('a bookshelf', {
  edit: editShelf,
  show: showShelf,
  opening: [{ kind: 'addBook', book: 'emma', title: 'Emma' }],
  edits: {
    addBook: ({ pick, fresh }) => ({
      kind: 'addBook',
      book: `book-${String(fresh)}`,
      title: pick(['Emma', 'Dune', '']),
    }),
    renameBook: ({ shown, pick }) => ({
      kind: 'renameBook',
      book: pick(shown.books).id,
      title: pick(['Emma', 'Dune', '']),
    }),
  },
  always: {
    'no book is shown without a title': ({ books }) => {
      books.forEach(({ title }) => expect(title).not.toBe(''));
    },
  },
  settled: {},
});
```

## Rules of its own

### When to write one

- **Write one for each module that describes a shared document,** which is each that imports `shared`. `npm run lint` fails without it ([`check-merge-tests.ts`](../../../scripts/check-merge-tests.ts)).
- **It plays honest phones only.** What a broken or hostile phone can send is tested in [`sharedDocument.hostile.property.test.ts`](../../../src/utils/shared-document/sharedDocument.hostile.property.test.ts), for the shared document itself.
  - **An edit may be a newer app's write,** made with `recordRaw`, where a rule says what this app does with a part it doesn't describe.
- **Put other checks in `<module>.test.ts`:** which edits are refused, and a stored copy that must still load.

### Writing one

- **`opening`:** give two of each kind of list item, so phones have something to race on.
- **`edits`:** give one entry for each kind of edit. Use `pick` to choose among what the phone shows, and `fresh` in a new item's id.
  - **Write a value as given, not as a toggle of what's shown.** Two phones that show the same would toggle alike, and never disagree.
  - **Offer few values to choose from,** some of them blank or odd.
- **`always`:** a rule every copy keeps at every moment, even after a broken phone writes junk.
- **`settled`:** a rule that needs to know what was done. `made` lists every edit, in the order phones made them. Of edits to one value made at once, none is last: ask `shownOf` which one shows. For example, each item has the price it was last given. For a part that resolves its own way, as a set does, ask `unreplacedOf` for all of them.
- **Check a rule against `made`, not against another copy.** A merge that's wrong the same way everywhere still agrees with itself.

### When one fails

- **Read the test's name first.** It says which promise broke, and a broken rule of yours is named in the error.
- **When only your rule fails,** look at your module's actions and its `select`, or at the rule.
- **When a promise fails and only your module changed,** look for a `select` or a resolver using something that isn't in the copy, such as the clock.
- **When "makes every kind of edit, race and fault" fails,** make the edits it names easier to reach. Give fewer values to pick from, or an item more in `opening`. Don't lower its 5%.
  - **Where one description has too many kinds of edit for each race to reach 5%, call `describeMerging` once for each half of them,** over the same description, as [`parts.merge.property.test.ts`](../../../src/utils/shared-document/parts.merge.property.test.ts) does.
- **Otherwise follow [When one fails](property-testing.md#when-one-fails).**

## Changing this document

The reasons for these rules and the measurements behind them are in [merge-testing.meta.md](merge-testing.meta.md). Read it only when changing or questioning a rule here.
