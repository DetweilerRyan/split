# `naming/no-library-words`

An [oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rule that keeps a library's words out of the code it's on for. It reports a name or a string literal type that holds a word its options list. The rule checks syntax only, so it needs no type information.

The plugin is one file, [`naming.ts`](naming.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

## Using it

- **Where it's on:** `.oxlintrc.json` loads the plugin, and turns the rule on in an override for `src/domain/`, tests included. The words are that override's `words` option.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rule is tested on oxlint 1.93.0.

## What it reports

- **A name holding a listed word:** a variable, a function, a parameter, a property, a type, an import or a private `#name`. It reads `peerCount`, `PEER_COUNT`, `peer_count` and `PEERCount` as the words `peer count`, and `peer2` as `peer 2`.
- **A quoted key holding one,** such as `{ 'peers': number }`, in a type, an object or a class.
- **A union's case holding one,** which is where a state's name lives:
  - a string literal type, such as `'disconnected'`;
  - a string passed to `z.literal(…)`, or in the array passed to `z.enum([…])`, called on any object;
  - a string in an array written `[…] as const`.
- **A word counts whole, or in the plural.** `peer` matches `peers` and `peerCount`, not `TypeError` or `peerless`. A listed `clientId` matches `clientIds`, `byClientID` and `clientid`.

```ts
// ❌ The domain repeats a library's words
type Room = { readonly peers: readonly Person[] };

// ✅ The domain says what a person sees
type Room = { readonly here: readonly Person[] };
```

To fix one, name the state in the words a person would use, as [Naming](../../docs/engineering/naming.md#a-domain-states-name) says. Keep the library's words in the adapter that translates them.

## What it doesn't report

- **A comment.** [Naming](../../docs/engineering/naming.md#a-domain-states-name) covers comments too, so a review checks them.
- **Any other string,** such as a message, a computed key `{ ['peers']: 1 }`, an array without `as const`, or a value written `'peers' as const`.
- **A union's cases built another way,** such as `z.union([…])` of other schemas, an object written `as const`, or an `enum`'s member values.
- **A word the options don't list,** such as `connection` or `connected`.

## Tests

- **[`naming.test.ts`](naming.test.ts)** runs each case through oxlint's `RuleTester`.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check where the rule is on.

## Changing this document

The reasons for the rule, and the options not taken, are in [naming.meta.md](naming.meta.md). Read it only when changing or questioning the rule.
