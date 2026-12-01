# Entry imports check: reasons

The reasons for [the entry imports check](README.md).

- **Why it exists:** #183 delivers the `Temporal` polyfill only to browsers without `Temporal`, through `RoomApp`'s loaders ([Delivering the polyfill](https://github.com/DetweilerRyan/split/issues/183)).
  - A module that runs before those loaders and reaches `Temporal`, directly or through zod-temporal, works in Chrome and breaks only on iPhones.
  - So nothing in CI's Chromium would catch it. The end-to-end run without `Temporal` misses a loader that skips the polyfill too. An independent review of #202 found `instrumentation-client.ts` usually installs it first.
- **An allow-list, not a search for `Temporal`:** a module outside the list fails whether it uses `Temporal` directly, through zod-temporal, or through a package. So the check fails closed. Each allowed module is held to the same rules, so nothing reaches past the list.
- **Route files' `import()` and RoomApp's loaders are checked too.** The first version trusted every `import()`. The review of #202 showed that a route file with its own loader, or a `RoomApp` loader without the await, passed.
- **The real test uses fixture files, with neutral names.** The owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4747284826)): "be sure to not import real source code from this repo into this real test. use fixture data to test it." The owner chose files on disk over inline strings.
  - The `.txt` suffix keeps lint, formatting and type-checking off files that are meant to be wrong, one of them unparseable. So none of four configs needs an ignore entry.
  - The folder beside the test and the suffix follow oxCrap's `reformat-fixtures/`, and real testing's "keep it in a fixture file beside the test".
- **A folder of its own,** holding the script, its tests, this document and the fixtures, as `scripts/oxcrap/` does. The owner asked for it on #202, in a Claude Code session on 2026-12-01: "we don't want to confuse the check-entry-imports-fixtures folder with a script itself".
- **A readme sidecar,** as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4747268780)): "add a readme sidecar (check-entry-imports.md)". The script's long header comment moved into it.
  - **Named `README.md`,** with this sidecar `README.meta.md`, once the check had a folder of its own, as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749236714)): "this file can now become README.md".
- **Split into modules,** as the owner asked on #202 ([comment](https://github.com/DetweilerRyan/split/pull/202#discussion_r4749250123)): "go ahead and split this file so that it's parts can be more easily unit tested."
  - The split follows oxCrap's: an entry file that only touches the file system and the process, and modules that take what they read as arguments.
  - `modules.ts` takes a `Project` of three functions, so its unit test reads an in-memory project. Before, gathering the modules ran only in the real test.
