# `render/no-parse`

An [oxlint](https://oxc.rs/docs/guide/usage/linter.html) JS plugin rule that reports a parse call made directly in a React component's or hook's body, which [components](../../docs/engineering/components.md#code-design-principles) bans. It checks syntax only, so it needs no type information.

The plugin is one file, [`render.ts`](render.ts), with no runtime dependencies. Its only import is a type from `oxlint/plugins-dev`.

## Using it

- **Where it's on:** `.oxlintrc.json` loads it as a JS plugin, and turns the rule on for `app/`, but not its tests.
- **Requirements:** an oxlint with JS plugins, which are alpha and outside semver, and a Node.js that runs TypeScript by stripping types. The rule is tested on oxlint 1.93.0.

## What it reports

The rule reports a parse call when the nearest function around it is a component or a hook:

- **A parse call** is a call to a method named `parse`, `safeParse`, `decode` or `safeDecode`, as zod's schemas, `JSON.parse()` and `Date.parse()` have. `new URL(…)` is one too.
- **A component's name** starts with a capital letter and isn't all capitals. A route handler's, such as `POST`, is all capitals.
- **A hook's name** starts with `use` and a capital letter.
- **A function's name** is its own, or the variable it's assigned to, through `memo(…)` or `forwardRef(…)`. A default export with no name counts as a component.

```tsx
// ❌ Parsed again on every render
function RestaurantLink({ website }) {
  const url = new URL(website);
}

// ✅ Parsed where it enters, in the store, and passed in decoded
function RestaurantLink({ website }) {
  const url = website.kind === 'valid' ? website.value.url : null;
}
```

To fix one, parse the value where it enters, such as in the store or a form's handler. Then pass the parsed value in.

## What it doesn't report

A clean run doesn't prove the rule in components is met. The rule doesn't report:

- **A parse call in a nested function,** such as an event handler, an effect, a `useMemo` callback or a `.map` callback in JSX. Some of these run on every render, and a parse there still breaks the rule in components.
- **A parse call in a helper a component calls,** since the helper isn't named as a component or hook.
- **A function named for parsing,** such as `parseRoomPath()`, which the owner's list of calls doesn't name.
- **Formatting a parsed value,** such as with `Intl.DateTimeFormat`, which a component may do.

## Tests

- **[`render.test.ts`](render.test.ts)** runs each case through oxlint's `RuleTester`.
- **[`oxlintrc.real.test.ts`](../../oxlintrc.real.test.ts)** runs the real oxlint with the repository's config, to check the folders the rule is on for.

## Changing this document

The reasons for the rule, and the options not taken, are in [render.meta.md](render.meta.md). Read it only when changing or questioning the rule.
