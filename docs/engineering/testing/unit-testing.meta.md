# Unit testing: reasons and sources

Why the rules in [unit testing](unit-testing.md) are as they are, where they come from, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file.

- **No layout assertions in jsdom.** jsdom has no layout: every bounding box is 0×0. The `unit` project doesn't load the app's CSS either, so nothing there shows what a user would see.
  - **The matchers aren't there:** the `unit` project loads no DOM matchers. On Vitest 5.0.5, `expect(element).toBeVisible()` throws `Invalid Chai property: toBeVisible`, and `expect.element` is `undefined`.
  - **Corrected on #162:** the rule's reason used to be that `toBeVisible` in jsdom "checks only attributes and inline styles". It doesn't exist there, and jsdom's `getComputedStyle` does apply `<style>` sheets. A fact-check on #159 found this; the rule itself stands.
- **Server code runs in Node.** Server modules, such as `src/server/`'s, use `Request`, `Response`, streams and `Buffer`, and the app runs them in Node. jsdom's environment replaces some of Node's globals with its own, which can hide a difference from production. #162 raised it, and offered recording why jsdom is fine instead. The session chose Node, so a test runs the code the way it's really used.
- **Its own document,** asked for by the owner on #159, on 2026-11-26: "split out a unit-testing.md doc" ([recorded](https://github.com/DetweilerRyan/split/pull/159#issuecomment-7183766909)). Only the rule above, with its example of a specific assertion, is about the `unit` project alone. The rules every test follows stay in testing conventions, and the project table stays there too, since it says which document each kind of test follows.
- **"Replacing external dependencies" moved here, then back,** as [testing conventions' sidecar](testing-conventions.meta.md#split-into-documents) records.
