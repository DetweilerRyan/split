# `intl/no-default-locale` and `intl/no-default-time-zone`

[oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rules that keep the runtime's default locale and time zone out of code below a composition root. An `Intl` format or a `toLocale*` call reads the default when it's given none, though it names no global. Only a root reads them, as [_core and shell_](../../docs/engineering/code-design-principles.md#1-core-and-shell-keep-essential-logic-apart-from-the-machinery-around-it) says. The rules check syntax only, so they need no type information.

The plugin is one file, [`intl.ts`](intl.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

## Using it

- **Where they're on:** `.oxlintrc.json` loads the plugin, and turns both rules on at the top level. An override turns them off for the composition roots under `app/`: a `route.ts`, `page.tsx`, `layout.tsx` or `*.root.tsx`. Tests, test helpers and stories stay covered.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rules are tested on oxlint 1.93.0.

## What they report

- **`intl/no-default-locale`** reports a call that leaves the locale out, or passes `undefined`, `void 0` or an empty list:
  - **an `Intl` format,** with or without `new`: `Collator`, `DateTimeFormat`, `DisplayNames`, `DurationFormat`, `ListFormat`, `NumberFormat`, `PluralRules`, `RelativeTimeFormat` or `Segmenter`. It's reached as `Intl.Name`, `Intl['Name']`, or through `globalThis`, `window` or `self`;
  - **a method that takes a locale first:** `toLocaleString`, `toLocaleDateString`, `toLocaleTimeString`, `toLocaleUpperCase` or `toLocaleLowerCase`;
  - **`localeCompare`,** whose locale is its second argument.
- **`intl/no-default-time-zone`** reports a date format whose options name no `timeZone`:
  - **`Intl.DateTimeFormat`, `toLocaleDateString` or `toLocaleTimeString`,** given no options, `undefined`, or an object literal with no `timeZone`;
  - **`toLocaleString`,** given an object literal that names a date or time field, such as `hour` or `dateStyle`, and no `timeZone`.

```ts
// ❌ Reads the runtime's default locale and time zone
const checked = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(at);

// ✅ The root reads them once and passes them down
const checked = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone }).format(at);
```

To fix one, take the locale or the time zone as an argument or a prop, and let the root pass it. A plain date or time, such as a `Temporal.PlainDate`, reads the same in any zone, so pass it `'UTC'`. A test or a story passes a fixed locale and time zone, such as `'en-US'` and `'UTC'`.

## What they don't report

A clean run doesn't prove nothing reads the defaults. The rules don't report:

- **An argument hidden by a spread,** such as `new Intl.NumberFormat(...args)`.
- **Options built elsewhere,** such as a variable, or an object literal with a spread or a computed key.
- **`toLocaleString` on a `Temporal` value given no options,** such as `date.toLocaleString(locale)`. Without types, it reads the same as a number's, which takes no time zone.
- **A format reached another way,** such as `const { NumberFormat } = Intl`, or through a variable holding `Intl`.
- **A library's own formatting,** which reads the defaults inside the package.
- **`navigator.language`,** which the composition-root ban on `navigator` reports instead, below a root.

## Tests

- **[`intl.test.ts`](intl.test.ts)** runs each case through oxlint's `RuleTester`.
- **[`intl.property.test.ts`](intl.property.test.ts)** checks both rules against generated files of calls and look-alikes, whose verdicts the generator knows.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check where the rules are on.

## Changing this document

The reasons for the rules, and the options not taken, are in [intl.meta.md](intl.meta.md). Read it only when changing or questioning the rules.
