# `intl/no-default-locale` and `intl/no-default-time-zone`: reasons

The reasons for the [`intl` rules](intl.md). Read this only when changing or questioning the rules.

## Design

- **Asked for in #300,** the follow-up the owner named in #299: the `Intl` default locale and time zone are globals read without a name. The issue asks to ban the forms lint can see, and to explain the rest.
- **Two rules, not one,** since a format can pass a locale and still read the default time zone, as `EditReceiptDrawer.tsx`'s checked time did. Each message says which default to pass.
- **Roots are exempt by path,** as the overrides for globals are: `route.ts`, `page.tsx` and `layout.tsx` under `app/`, and `*.root.tsx`. Unlike the globals' exemptions, tests, test helpers, stories and setup files stay covered. They pass a fixed locale and time zone, so a run doesn't depend on the machine's.
- **The whole repository is covered,** `scripts/` and `e2e/` included. A tool's output shouldn't change with the machine that runs it. Nothing there read the defaults when the rules were added.
- **`toLocaleString` reports a missing time zone only when its options name a date or time field.** A number's `toLocaleString` reads no time zone, and without types the rule can't tell a number from a date.
- **`localeCompare` with no locale is reported too.** Its order changes with the locale. `receiptStore.ts` passes a fixed `'en'` to sort ids, so every peer orders ties alike.
- **`Intl` through `globalThis`, `window` or `self` counts,** but not through another object, so `formats.Intl.DateTimeFormat` is a look-alike.
- **An argument the rule can't see into isn't reported:** a spread, a variable, or a literal with a spread or computed key. Reporting them would refuse code that passes a locale and a time zone.
- **`intl.property.test.ts` checks it against a grammar of calls,** as property testing's "generate the dodges and the look-alikes" asks.
- **A local JS plugin, on at the top level,** beside `vi` and `render`, so it needs no new dependency. The roots' override is the only one that sets it.

## Gaps

These aren't reported, and [intl.md](intl.md) lists them for readers:

- **Spread arguments and options built elsewhere,** for the reason above.
- **A `Temporal` value's `toLocaleString(locale)` with no options,** which reads the default time zone for an instant or a zoned value. Telling it from a number's needs types, which JS plugins don't get.
- **Aliases,** such as `const { NumberFormat } = Intl` or `const I = Intl`. Following them would need scope analysis for `Intl`, as `vi/by-name` does for `vi`. Nothing in the repository writes them.
- **`navigator.language`,** which the `no-restricted-globals` ban on `navigator` already reports below a root.
- **`Temporal.Now.timeZoneId()`,** which the `no-restricted-properties` ban on `Temporal.Now` already reports below a root.

## Options not taken

oxlint 1.93 was checked for built-in rules first:

- **No built-in rule** reports an `Intl` format or a `toLocale*` call given no locale.
- **`no-restricted-syntax`,** which could match these by selector, isn't in oxlint 1.93.
- **`no-restricted-properties` on `Intl.NumberFormat` and the rest** would refuse every use, the ones passing a locale too.
- **Banning `Intl` with `no-restricted-globals`** would force every format through a root-built helper. Passing the locale and time zone as values is simpler, and is what #306 did for the clock.
