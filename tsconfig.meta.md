# `tsconfig.json`: reasons and sources

Why [`tsconfig.json`](tsconfig.json) turns `incremental` off. Read this only when changing or questioning it. Reasons short enough for a comment are in `tsconfig.json` itself.

## No type check reuses a cache

With `incremental`, `tsc --noEmit` keeps its results in `tsconfig.tsbuildinfo`, and the next run rechecks only the files it thinks a change affects. When it misses one, the check exits 0 on code with a type error. `next build` keeps the same kind of cache in `.next/cache/.tsbuildinfo`. So `tsconfig.json` sets `"incremental": false`, for [#460](https://github.com/DetweilerRyan/split/issues/460).

- **The owner decided it covers `next build` too,** on [#502](https://github.com/DetweilerRyan/split/pull/502) on 2026-12-21 ([recorded](https://github.com/DetweilerRyan/split/pull/502#issuecomment-7918759279)): "yes, set incremental false in 502". Before that, on 2026-12-20, `npm run typecheck` alone passed `--incremental false`.
- **One place, the config, not the script as well.** `npm run typecheck`, the Stop hook, `next build` and a bare `tsc` all read it. `scripts/typecheck.real.test.ts` fails if the setting goes back to `true`, if the key is removed, since `next build` then writes `true` back, or if the script turns the cache on.

- **What #460 saw isn't explained.** On 2026-12-17, with TypeScript 7.0.2, a cached check passed a call with an argument too many, and a clean one reported it. The cache wasn't kept. On 2026-12-20, none of these made a cached check and a clean one differ:
  - 5,765 checks of random edits to a five-file project modelled on that code;
  - one cache kept across 156 checkouts of this repository's commits, 61 of them with folders from other commits mixed in. Only 11 of the 156 had a type error to miss.
- **The cache does pass type errors, though.** With this repository's compiler options and 7.0.2, on 2026-12-20, a cached check exited 0 and a clean one reported the error after each of these:
  - a change to a `declare global` block in a module of the project ([TypeScript#65939](https://github.com/microsoft/TypeScript/issues/65939));
  - a change to one in a package ([TypeScript#64715](https://github.com/microsoft/TypeScript/issues/64715));
  - deleting `a.ts` where `a/index.ts` exists and another file re-exports `./a` ([TypeScript#65954](https://github.com/microsoft/TypeScript/issues/65954)).
- **Another project met what #460 did:** [grimoire#156](https://github.com/fugo101/grimoire/issues/156), also Next.js on 7.0.2, where callers of a changed function weren't reported. It couldn't be reproduced either.
- **The type check's cost is about 0.1 s after an edit.** Measured on 2026-12-20 in the sandbox (16 cores), five runs each, with the load average at 8 to 10:

  | Check                               | Time         |
  | :---------------------------------- | :----------- |
  | With the cache, nothing changed     | 0.5 s        |
  | With the cache, one file edited     | 1.1 to 1.2 s |
  | Without the cache                   | 1.2 to 1.5 s |
  | With the cache on, but no cache yet | 1.4 to 1.6 s |

- **`next build`'s cost is at least 1.2 s.** Measured on 2026-12-21 in the sandbox, limited to 4 cores, four builds each after one to warm up, with nothing changed between them:

  | `incremental` | Type check step | Whole build  | Load average |
  | :------------ | :-------------- | :----------- | :----------- |
  | `true`        | 0.57 to 0.62 s  | 4.2 to 4.3 s | 7.2 to 7.7   |
  | `false`       | 1.74 to 1.84 s  | 5.3 to 5.7 s | 2.3 to 3.8   |

  The `true` builds ran at a load average of 7.2 to 7.7, and the `false` ones at 2.3 to 3.8. The slower setting had the quieter machine, so the cost is at least 1.2 s: the independent review's one build with `false`, at a load average of about 9, took 2.0 s for the type check step.

- **What `next build` does with it,** with Next.js 16.4.5:
  - on 2026-12-20, with `true` and a cached build, a second build passed a `declare global` change that a clean check refused, and failed once `.next/cache/.tsbuildinfo` was deleted;
  - on 2026-12-21, with `false`, it left the setting as it was, wrote no `.next/cache/.tsbuildinfo`, and the second build failed on the error;
  - on 2026-12-20, with the key removed, it wrote `"incremental": true` back.
- **Vercel restores `.next/cache/` between builds of a branch,** and a preview's first build starts from production's ([Vercel's build cache](https://vercel.com/docs/deployments/troubleshoot-a-build#what-is-cached), read 2026-12-20). So with `true`, a deploy's type check could miss an error the same way. That wasn't tested on Vercel.

### Options not taken

- **Upgrading TypeScript.** npm's latest was 7.1.2 on 2026-12-20. A maintainer found #64715 gone in a 7.1 nightly, but #65954 was reported on a 7.2 nightly, and was still open.
- **Deleting the cache before each check.** It gives the same result, but writes a cache nothing reads.
- **Keying the cache,** such as by commit or branch. The errors above come from edits between two checks of one checkout, which a key doesn't separate.
- **Removing `incremental` from `tsconfig.json`.** `next build` writes `"incremental": true` back.
- **Turning it off in `npm run typecheck` only,** as this did on 2026-12-20. `next build` and a bare `tsc` kept reusing a cache.

### Reopen when

- **The type check or a build gets slow enough that the time matters,** and no cached check is known to miss an error on the TypeScript version in use.
