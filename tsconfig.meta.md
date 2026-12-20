# `tsconfig.json`: reasons and sources

Why [`tsconfig.json`](tsconfig.json)'s `incremental` and `npm run typecheck` disagree. Read this only when changing or questioning either. Reasons short enough for a comment are in `tsconfig.json` itself.

## `npm run typecheck` doesn't reuse the cache

With `incremental`, `tsc --noEmit` keeps its results in `tsconfig.tsbuildinfo`, and the next run rechecks only the files it thinks a change affects. When it misses one, the check exits 0 on code with a type error. So from 2026-12-20 the script passes `--incremental false`, for [#460](https://github.com/DetweilerRyan/split/issues/460).

- **What #460 saw isn't explained.** On 2026-12-17, with TypeScript 7.0.2, a cached check passed a call with an argument too many, and a clean one reported it. The cache wasn't kept. On 2026-12-20, none of these made a cached check and a clean one differ:
  - 5,765 checks of random edits to a five-file project modelled on that code;
  - one cache kept across 156 checkouts of this repository's commits, 61 of them with folders from other commits mixed in. Only 11 of the 156 had a type error to miss.
- **The cache does pass type errors, though.** With this repository's compiler options and 7.0.2, on 2026-12-20, a cached check exited 0 and a clean one reported the error after each of these:
  - a change to a `declare global` block in a module of the project ([TypeScript#65939](https://github.com/microsoft/TypeScript/issues/65939));
  - a change to one in a package ([TypeScript#64715](https://github.com/microsoft/TypeScript/issues/64715));
  - deleting `a.ts` where `a/index.ts` exists and another file re-exports `./a` ([TypeScript#65954](https://github.com/microsoft/TypeScript/issues/65954)).
- **Another project met what #460 did:** [grimoire#156](https://github.com/fugo101/grimoire/issues/156), also Next.js on 7.0.2, where callers of a changed function weren't reported. It couldn't be reproduced either.
- **The cost is about 0.1 s after an edit.** Measured on 2026-12-20 in the sandbox (16 cores), five runs each, with the load average at 8 to 10:

  | Check                               | Time         |
  | :---------------------------------- | :----------- |
  | With the cache, nothing changed     | 0.5 s        |
  | With the cache, one file edited     | 1.1 to 1.2 s |
  | Without the cache                   | 1.2 to 1.5 s |
  | With the cache on, but no cache yet | 1.4 to 1.6 s |

### Options not taken

- **Upgrading TypeScript.** npm's latest was 7.1.2 on 2026-12-20. A maintainer found #64715 gone in a 7.1 nightly, but #65954 was reported on a 7.2 nightly, and was still open.
- **Deleting the cache before each check.** It gives the same result, but writes a cache nothing reads.
- **Keying the cache,** such as by commit or branch. The errors above come from edits between two checks of one checkout, which a key doesn't separate.
- **Removing `incremental` from `tsconfig.json`.** On 2026-12-20, Next.js 16.4.5's `next build` wrote `"incremental": true` back.
- **Setting `incremental` to `false`,** which `next build` left alone that day. It would also stop `next build` keeping its own cache, in `.next/cache/`, which has the same weakness. That changes every build, so it's left to the owner.

### Reopen when

- **The type check gets slow enough that its time matters at a stop,** and no cached check is known to miss an error on the TypeScript version in use.
