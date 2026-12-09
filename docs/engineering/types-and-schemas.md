# Types and schemas

How to write TypeScript types and zod schemas: where each is defined, how codecs parse values with rules, how types stay readonly, and how an indexed read is handled.

## What this document covers

- **Covered:** writing a type or a schema, and how code reads the values one checks.
- **Not covered,** with where each belongs:
  - what the app does when its setup is broken, in [Error handling](error-handling.md), and what a deploy checks, in [Deployment](deployment.md);
  - what to call a type, in [Naming](naming.md);
  - a component's props and state, in [Components and hooks](components.md).
- **Before adding a rule here, check that it's about writing a type or a schema.** Otherwise put it in the document that owns its subject, or propose a new one.

## Where a type lives

- **Define a domain type or schema in `src/domain/<subject>/`,** beside the rules about it, and export it from there. A domain type is the receipt's shape, or a value a business rule decides, such as which strings are room ids. The code that builds or holds its state, such as the sync layer in `src/sync/`, imports it.
- **Define any other type or schema in the module that creates or holds the state it describes,** and export it from there.
- **Don't create a file only to hold types or schemas,** and don't add a shared folder for the app's types. A domain module holds its types with the rules about them. The exception is a generic type helper that knows nothing about receipts, money or rooms. It has no rules to live beside, so it goes in `src/utils/types/`, one per file, indexed in [its README](../../src/utils/types/README.md).
- **A type that many modules use still has the one home above.** Import it with `import type`, so the importer doesn't load the module's runtime code.

## A schema owns its type

- **Derive a schema's type with `z.infer`.** Never write a type by hand that duplicates a zod schema.
  - **Except a generic schema's result,** which [Functions that make a schema](#functions-that-make-a-schema) says how to write.
- **Export the inferred type from the schema's module,** so callers import the type instead of calling `z.infer` themselves:

  ```ts
  export const roomIdSchema = z.string().refine(isRoomId).brand<'RoomId'>();
  export type RoomId = z.infer<typeof roomIdSchema>;
  ```

## `type`, not `interface`

- **Write an object type with `type`, not `interface`,** as `npm run lint` checks with `typescript/consistent-type-definitions`. Where an `interface` would `extends` another, write an intersection, `type B = A & { … }`.

## Values with rules

A value has rules when a business rule decides if it's valid, such as an id, a date, a currency, a URL or an amount.

- **Give each value with rules a domain codec,** in `src/domain/<subject>/` beside the rules about it. [Codecs](#codecs) says how to write one.
- **Parse the value with its codec where it enters,** such as from storage, a peer, a link, a seed or a form's handler.
- **Pass the codec's type on from there.** Code past that point takes that type, not `string` or `number`.
- **Hold a date or a time as a `Temporal` value, never a `Date`.** Read the clock with `Temporal.Now`, or take "now" as a parameter, as `src/domain/` must. Measure elapsed time with `performance.now()`.
- **In a component, follow [Components and hooks](components.md#code-design-principles)' rule on parsed values.**
- **When a free-text field doesn't decode, read it as `{ kind: 'invalid', raw }`.** Keep the text as written, so the person can see and correct it.
- **Read a blank free-text field as `{ kind: 'empty' }`.** `parsedFieldGenericSchema` in [`src/utils/schemas/`](../../src/utils/schemas/README.md) reads a field in all three ways.
- **In totals, count an amount that doesn't decode as 0,** with `amountOrZero` in [`src/domain/money/amount.ts`](../../src/domain/money/amount.ts).
- **Show a value that doesn't decode as [components](components.md#code-design-principles) says.**
- **Read a rate that's missing or doesn't decode as `null`,** with `.nullable().catch(null)` on its codec.
- **When an enum-like field doesn't decode, read it as its fallback,** with `.catch(fallback)` on its codec. An enum-like field is chosen from a list, such as a currency, so it has no text worth keeping.
- **Refuse a receipt seed holding a value that doesn't decode,** its currency included, with an error naming the field and the form it takes. The fallback rules above don't apply to a seed.
- **Read a seed's blank optional text as not printed.**

### The environment

- **Read every environment variable the app uses in [`src/env.ts`](../../src/env.ts) and nowhere else,** through its schema there, not a domain codec. App code reads the checked values it exports. The one exception is a route file reading a value `next.config.ts` builds in, as the last rule here says.
- **Read each variable there as `process.env.NAME`,** written out. Next inlines a `NEXT_PUBLIC_` value only where it's read that way, never through destructuring or an alias.
- **Read an unset or blank variable as its default.**
- **Refuse a variable that's set but malformed,** with an error naming it and the form it takes. When that fails a build is in [Deployment](deployment.md#the-environments-variables).
- **Read a server variable through `serverEnv()`, which checks it when called.** Give it no `NEXT_PUBLIC_` prefix, so Next never inlines it. `next build` runs without secrets, and the browser loads `env.ts` too, so `serverEnv()` refuses a missing required variable only when the server calls it.
- **Build a checked value into a route file through `next.config.ts`'s `env`,** when the file needs one. A route file can't import `src/env.ts`, by the [entry imports check](../../scripts/check-entry-imports/README.md). So `next.config.ts` passes the checked value, and the file reads it as `process.env.NAME`.
  - **Build in only a value the browser may see,** never a `serverEnv()` value. Next puts every `env` value in the browser's bundle.

### Ids and the strings built from them

- **Give an id's schema a zod brand,** so a plain string can't be passed where the id is meant. This holds for an id that enters from a URL, storage or a link.
  - **Where an id is minted, parse what the app builds,** so a new id has the brand without a cast.
  - **A stored participant, item or saved identity whose id doesn't parse is left out** of what the app reads, with a `console.warn` naming it, and the stored data is left as it is. The warning is the shell's: it's logged in `src/sync/`, never in `src/domain/`.
- **Type a string built from a branded id as a template literal,** and build it with one function that returns that type. Define it beside the code that reads or writes the key.

  ```ts
  type DraftKey = `draft:${RoomId}`;
  function draftKey(room: RoomId): DraftKey {
    return `draft:${room}`;
  }
  ```

## Codecs

A codec is a zod schema that converts both ways between a value's stored form and its domain type.

- **Write a value's codec with `z.codec(input, output, { decode, encode })`,** or use a `zt.*` codec from zod-temporal for a `Temporal` value.
- **Decode turns the stored or typed form into the domain type.** The stored form is a string or a number; the domain type is branded, structured, or a `Temporal` type. Call `schema.safeDecode(value)` on a typed value that may hold bad content, such as stored text. Call `schema.decode(value)` only when it can't, and `schema.safeParse(value)` on an `unknown` one.
- **Encode turns the domain type back into its stored form,** with `schema.encode(value)`. Write a value through its codec, never through `String(value)` or `toString()`.
- **Let the output schema accept only values that decode back to themselves,** so `decode(encode(x))` equals `x`. Encode then refuses the rest, such as a purchase time with seconds, which its text form drops.
- **Brand a codec's output when it's a plain string or number,** so only decoding makes one.
- **Write a plain schema, not `z.codec`, when the stored form is already the domain type,** such as a branded id's string. It still counts as the value's codec.
- **Store a value's encoded form at every edge,** never its domain type. The edges are:
  - the room's Yjs document;
  - JSON;
  - `structuredClone`, and IndexedDB, which uses it;
  - React's props from a server component to a client one.

## Functions that make a schema

A generic schema is a function that takes a schema and returns one built on it. `parsedFieldGenericSchema(codec)` is one: it reads a field through `codec`.

- **Name a generic schema `<name>GenericSchema`,** such as `parsedFieldGenericSchema`. A call then reads as making a schema from another, not as a schema.
- **Name any other function that returns a schema with a noun, as zod names its own,** such as `storedTextSchema(fallback)` beside `z.string()`.
- **Constrain a generic schema's parameter with `T extends z.ZodType`, and leave the function's own return type unwritten,** so the schema it makes keeps the input's types.
- **Write a generic schema's result type by hand, generic over the decoded value,** such as `ParsedField<V>`. Declare it as the transform's return type, so the compiler checks every value the transform returns.
- **Put a generic schema in `src/utils/schemas/<name>Generic.ts`,** such as `parsedFieldGeneric.ts`, with its tests beside it.

## Readonly by default

`npm run lint` checks readonly types in `app/`, `src/`, `scripts/` and `e2e/`, tests included, with two rules that [`.oxlintrc.json`](../../.oxlintrc.json) turns on:

- **`readonly/types`,** a local rule in [`scripts/lint/readonly.ts`](../../scripts/lint/readonly.ts), checks every type a file writes out, level by level: aliases, interfaces, return types and the rest. It doesn't see what an imported type holds.
- **`typescript/prefer-readonly-parameter-types`** checks each parameter's type all the way down, through imported types, with type information. It doesn't check a type that isn't a parameter's. Its `allow` list names the library types a parameter may take as their library declares them.

To meet both:

- **Write each type readonly, level by level, as `readonly/types` requires.** [Its README](../../scripts/lint/readonly.md) lists what it reports and what to write instead, and allows a mutable working value in a variable declared inside a function.
- **Don't change a readonly value in place.** Build a new one with `map`, `filter`, spread or a sorted copy.
- **Give a zod schema that owns a type `.readonly()`** on each object and array, so `z.infer` gives a readonly type.
- **Clear the `readOnly` that `.readonly()` adds where a schema's JSON Schema is served,** as an MCP tool's input is, with `.meta({ readOnly: undefined })`. A client told a field is `readOnly` leaves it out.
- **Write a module-level constant built from literals `as const`.** When a library's parameter takes a mutable array, pass it a copy, as in `[...urls]`.
- **Give a parameter only what the function reads,** such as `Pick<Store, 'subscribe' | 'getSnapshot'>`, when the whole type isn't readonly.
- **When a type must stay mutable,** such as a library's type, a global cache or a list a recursive walk fills in place, disable the rule on that line with a reason, as [`AGENTS.md`](../../AGENTS.md#definition-of-done) requires. A parameter that takes the list needs its own disable:

  ```ts
  // oxlint-disable-next-line readonly/types -- the list a recursive walk adds to in place.
  type Calls = Call[];
  ```

  Yjs types such as `Y.Map` and `Y.Doc` aren't checked by `readonly/types`, and are in `prefer-readonly-parameter-types`' `allow` list, so they need no disable. Add a library type to `allow`, with a comment saying why, only when it can't be made readonly where the code takes it.

## Indexed reads and `!`

[`tsconfig.json`](../../tsconfig.json) turns on `noUncheckedIndexedAccess`, so `npm run typecheck` types a read by index or key, such as `items[i]` or `record[key]`, as possibly `undefined`. [`.oxlintrc.json`](../../.oxlintrc.json) turns on `typescript/no-non-null-assertion` outside tests.

- **Restructure so the type proves the value is there,** where it always is. Iterate instead of indexing, or destructure (`const [first] = items;`) and check what you get. Or carry the value along with what you'd have indexed by, such as pairing each part of a split with its share.
- **Otherwise handle the missing case** where you read it: skip it, return early, or throw an error that says what's missing.
- **Don't silence a read with `!` or a cast,** tests included, though tests may use `!` elsewhere.
- **In a test, read through `?.`** so the assertion fails when the value is missing, or narrow with Vitest's `assert(value !== undefined, message)` when the value is passed on. Write the comparison: `typescript/strict-boolean-expressions` refuses a bare value.
- **Let a table with known keys keep them:** write `satisfies Readonly<Record<string, T>>` instead of the annotation `: Readonly<Record<string, T>>`. Then a read of one of its keys isn't possibly `undefined`.

## Checked, not asserted

`npm run lint` reports a type assertion, `x as T` or `<T>x`, outside tests, with oxlint's `typescript/consistent-type-assertions`. [`.oxlintrc.json`](../../.oxlintrc.json) turns it on, and exempts `*.test.*` files, `e2e/` and oxCrap's feature contract. `as const` is allowed.

- **Parse a value from outside the program with a zod schema,** as _honest types_ says: JSON, storage, a peer's state or a library's `any`. Check only what the code reads, so the parse refuses no more than the code did.
- **Don't let a library's type argument claim what it returns,** as `useParams<T>()` and Yjs's `getMap<T>()` let a caller. Pass `unknown`, or type the result by what it can hold, and check each value where it's read.
- **Narrow with a type guard,** a function returning `value is T` that checks what `T` claims, or a predicate passed to `every` or `filter`.
- **Write `satisfies T`** where the cast only checked a shape, and **a type annotation**, `const x: T = value`, where `value` is already assignable to `T`.
- **In oxCrap, read an oxc-parser AST field through `complexity.ts`'s parsers,** since oxCrap imports no zod. Use one of its parsers, such as `parseNode`, for a field the parser always fills; it throws if the field is missing. Use a guard, such as `isNode`, for one it may not.
- **When no check is possible,** such as a library's declared type that's wrong, disable the rule on that line with a reason, as [`AGENTS.md`](../../AGENTS.md#definition-of-done) requires.

## Optional properties

`exactOptionalPropertyTypes` is on, so `?: T` accepts a missing property but not an explicit `undefined`.

- **Type every optional property `?: T | undefined`,** a component's prop or an option object's. A caller can then pass on a value that may be missing.
- **Keep `?: T` only where code checks whether the property is there,** such as with `in`, or by spreading it over defaults. Say why in a comment.
- **Don't add `| undefined` to an optional parameter.** The setting doesn't apply to parameters.

## Changing this document

The reasons for these rules and the decisions behind them are in [types-and-schemas.meta.md](types-and-schemas.meta.md). Read it only when changing or questioning a rule here.
