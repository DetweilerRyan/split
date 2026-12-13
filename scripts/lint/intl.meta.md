# `intl/no-default-locale` and `intl/no-default-time-zone`: reasons

The reasons for the [`intl` rules](intl.readme.md). Read this only when changing or questioning the rules.

Each description of the rules and the repository's code below is as [#317](https://github.com/DetweilerRyan/split/pull/317) left it on 2026-12-09.

## Design

- **Asked for in #300,** the follow-up the owner named in #299: the `Intl` default locale and time zone are globals read without a name. The issue asks to ban the forms lint can see, and to explain the rest.
- **Two rules, not one,** since a format can pass a locale and still read the default time zone, as `EditReceiptDrawer.tsx`'s checked time did. Each message says which default to pass.
- **Roots are exempt by path,** as the overrides for globals are: `route.ts`, `page.tsx` and `layout.tsx` under `app/`, and `*.root.tsx`. Unlike the globals' exemptions, tests, test helpers, stories and setup files stay covered. They pass a fixed locale and time zone, so a run doesn't depend on the machine's.
- **The whole repository is covered,** `scripts/` and `e2e/` included. A tool's output shouldn't change with the machine that runs it. Nothing there read the defaults when the rules were added.
- **`toLocaleString` reports a missing time zone only when its options name a date or time field.** A number's `toLocaleString` reads no time zone, and without types the rule can't tell a number from a date.
- **`localeCompare` with no locale is reported too.** Its order changes with the locale. `receiptStore.ts` compares ids by their UTF-16 code units, which reads no locale, so every peer orders ties alike.
- **`Intl` through `globalThis`, `window` or `self` counts,** but not through another object, so `formats.Intl.DateTimeFormat` is a look-alike.
- **Globals are found through scope, as `vi/by-name` finds `vi`.** A global is a reference nothing in the file declares: unresolved, or a configured global with no definition. A parameter or a local named `Intl` is then left alone, which review round 1 on #317 found reported. oxlint's `isGlobalReference` was tried first, but it calls an unresolved name not global.
- **`Intl` used as a value is reported,** as `vi/by-name` reports `vi`. Review round 1 found `const I = globalThis.Intl` and `const { NumberFormat } = Intl` got through. Reporting the alias is simpler than following it, and nothing in the repository writes one.
- **`navigator.language`, `navigator.languages` and `Temporal.Now`'s zone reads are reported here too.** The owner chose this in review round 1. In code under `app/` and `src/`, the bans on `navigator` and `Temporal.Now` already report them, so such a line gets two reports. The intl rules also cover tests, test helpers, `scripts/` and `e2e/`, which those bans don't.
- **`navigator`, `Temporal` and `Temporal.Now` used as values are reported too,** as `Intl` is. Review round 2 on #317 found `const { Now } = Temporal` and `const nav = navigator` got through. Outside `app/` and `src/`, these rules are the only guard. Code that handles the global itself, such as the polyfill's setup, takes a disable comment.
- **`timeZone: undefined` and `void 0` count as missing,** as do any option set to `undefined`. Intl reads an `undefined` option as left out.
- **A `Temporal.ZonedDateTime` takes a disable comment.** Its `toLocaleString` throws a `TypeError` when its options name a `timeZone` ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/ZonedDateTime/toLocaleString)), so the usual fix crashes. Without types, the rule can't tell it from a `Date`. Review round 1 found the old message gave the fix that crashes.
- **An argument the rule can't see into isn't reported:** a spread, a variable, or a literal with a spread or computed key. Reporting them would refuse code that passes a locale and a time zone.
- **`intl.property.test.ts` checks it against a grammar of calls,** as property testing's "generate the dodges and the look-alikes" asks.
- **A local JS plugin, on at the top level,** beside `vi` and `render`, so it needs no new dependency. The roots' override is the only one that sets it.

## Gaps

These aren't reported, and [intl.readme.md](intl.readme.md) lists them for readers:

- **Spread arguments and options built elsewhere,** for the reason above.
- **A `Temporal` value's `toLocaleString(locale)` with no options,** which reads the default time zone for an instant or a zoned value. Telling it from a number's needs types, which JS plugins don't get.
- **A global object held in a variable,** such as `const g = globalThis`. The rules follow `Intl` itself through scope, but not the objects it hangs off.
- **A format's own methods,** such as `Intl.NumberFormat.call(undefined)`. Reading a property of a format is allowed, for `supportedLocalesOf`.

## False reports

- **A user-defined `toLocaleString()` is reported,** since the rule can't see the receiver's type. Nothing in the repository defines one.
- **A `Temporal.ZonedDateTime`'s `toLocaleString` with date fields is reported,** for the same reason. It takes a disable comment.

## Options not taken

oxlint 1.93 was checked for built-in rules first:

- **No built-in rule** reports an `Intl` format or a `toLocale*` call given no locale. [oxlint's rule list](https://oxc.rs/docs/guide/usage/linter/rules.html) has none.
- **`no-restricted-syntax`,** which could match these by selector, isn't in oxlint 1.93.
- **`no-restricted-properties` on `Intl.NumberFormat` and the rest** would refuse every use, the ones passing a locale too.
- **Banning `Intl` with `no-restricted-globals`** would force every format through a root-built helper. Passing the locale and time zone as values is simpler, and is what #306 did for the clock.
