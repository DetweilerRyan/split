# Unit testing: reasons and sources

Why the rules in [unit testing](unit-testing.md) are as they are, where they come from, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file.

- **No layout assertions in the `unit` project.** It runs in Node, with no DOM, layout or CSS, so nothing there shows what a user would see. When it ran in jsdom, jsdom had no layout either: every bounding box was 0×0.
  - **The matchers aren't there:** the `unit` project loads no DOM matchers. On Vitest 5.0.5, `expect(element).toBeVisible()` throws `Invalid Chai property: toBeVisible`, and `expect.element` is `undefined`.
  - **Corrected on #162:** the rule's reason used to be that `toBeVisible` in jsdom "checks only attributes and inline styles". It doesn't exist there, and jsdom's `getComputedStyle` does apply `<style>` sheets. A fact-check on #159 found this; the rule itself stands.
- **The `unit` project runs in Node, not jsdom.** Decided by the owner on #213 ([recorded](https://github.com/DetweilerRyan/split/pull/213#issuecomment-7319585070)): "switch unit to node and move savedIdentity to browser".
  - **The case:** #162 found server code, which runs in Node in production, tested in jsdom, whose globals can hide a difference from Node. The session first gave server tests a `// @vitest-environment node` header.
  - **What showed jsdom wasn't needed:** with every `unit` test file forced into Node, 42 of 43 passed. Only `savedIdentity`'s test used the DOM, for `localStorage` and `storage` events.
  - **Where that test went:** the `browser` project, where it checks the real `localStorage`. jsdom was then unused, so it left `package.json`.
  - **Not taken:** keeping that one file in jsdom with a `// @vitest-environment jsdom` header, which would keep jsdom as a dependency for one test.
  - **What would reopen it:** code whose test needs a DOM but gains nothing from a real browser, often enough that the `browser` project's cost shows.
- **A hook in a module of its own.** Vitest's `node` environment transforms code as SSR, where `@vitejs/plugin-react` 5.2.0 drops the React Compiler. A file both projects load then has two transforms, and the merged coverage report can't line them up.
  - **The case:** `useReceiptStore.ts` held the `ReceiptStore` class, tested in `unit`, and its hook, run by `browser` tests. In Node, the uncompiled copy of the hook counted as uncovered, and `npm run oxcrap` failed on CRAP 30.1.
  - **Chosen by the owner on #213** ([recorded](https://github.com/DetweilerRyan/split/pull/213#issuecomment-7319835140)): "keep plain Node and move ReceiptStore into its own module". The class is now in `receiptStore.ts`, and the hook alone in `useReceiptStore.ts`.
  - **Not taken:** a custom environment with Node's globals and Vite's `client` transform. It fixed the coverage in a trial, but loaded packages' browser builds in Node.
- **Its own document,** asked for by the owner on #159, on 2026-11-26: "split out a unit-testing.md doc" ([recorded](https://github.com/DetweilerRyan/split/pull/159#issuecomment-7183766909)). Only the rule above, with its example of a specific assertion, is about the `unit` project alone. The rules every test follows stay in testing conventions, and the project table stays there too, since it says which document each kind of test follows.
- **"Replacing external dependencies" moved here, then back,** as [testing conventions' sidecar](testing-conventions.meta.md#split-into-documents) records.
