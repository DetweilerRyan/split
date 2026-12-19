# Choosing and adding dependencies: reasons and sources

Why the rules in [choosing and adding dependencies](dependencies.md) are as they are. Read this only when changing or questioning one of them. Following the procedure needs nothing from this file.

## Sources

- **The evaluation questions** follow the OpenSSF Best Practices Working Group's [Concise Guide for Evaluating Open Source Software](https://best.openssf.org/Concise-Guide-for-Evaluating-Open-Source-Software). Its first rule is to consider necessity, and its advice is to try a dependency in an isolated environment before adopting it. That's why the procedure has a trial in a sandbox, not committed.
- **The procedure** is adapted from the owner's market-research repository (`docs/engineering/dependencies.md`), trimmed for npm.

## Owner approval

Only the owner approves a new dependency, because each one adds something to install, update, ship to the browser and trust. A passing check or a reviewing agent can't weigh that trade. The rule was set in [#32](https://github.com/DetweilerRyan/split/pull/32) and applied on [#35](https://github.com/DetweilerRyan/split/issues/35) (`oxlint`, `oxfmt`) and [#38](https://github.com/DetweilerRyan/split/issues/38) (`vitest-browser-react`, `@vitest/browser-playwright`, `playwright`). It also covered `@vitejs/plugin-react`, approved in the session on 2026-11-21. On [#305](https://github.com/DetweilerRyan/split/issues/305#issuecomment-7561498517), on 2026-12-09, the owner approved `storybook`, `@storybook/nextjs-vite` and `@storybook/addon-a11y`, then `@storybook/addon-mcp` and `@storybook/addon-vitest`, each as its own approval, all as dev dependencies. On [#172](https://github.com/DetweilerRyan/split/issues/172#issuecomment-7568221592), on 2026-12-09, the owner approved Tailwind v4, with these exact pins:

- `tailwindcss` 4.3.5 and `@tailwindcss/postcss` 4.3.5, as dev dependencies, replacing `tailwindcss` 3.4.19 and `autoprefixer`, which was removed;
- `tailwind-merge` 3.7.1, replacing 2.6.1.

[#319](https://github.com/DetweilerRyan/split/pull/319), merged on 2026-12-09, installed them with `npm install --save-exact --before=2026-11-25`. That kept the indirect `enhanced-resolve` at 5.27.0 and `tapable` at 2.3.4, since 5.27.2 and 2.3.6 were under two weeks old.

On [#422](https://github.com/DetweilerRyan/split/issues/422), on 2026-12-15, the owner approved the Fontsource packages for the app's three fonts, as dev dependencies. Their answer, "@fontsource packages", chose them over committing the font files or loosening the tests. Browser tests and stories load the fonts from them, so text measures the same on every machine.

- **Added on 2026-12-16:** `@fontsource/plus-jakarta-sans`, `@fontsource/jetbrains-mono` and `@fontsource/fraunces`, each at 5.3.0, released on 2026-07-19. 5.3.1, released on 2026-12-06, and Fraunces' 5.3.2, on 2026-12-12, were under two weeks old.
- **Static, not variable:** each static file is one weight's instance, so tests load only the weights `app/fonts.ts` asks Google Fonts for. The variable Fraunces also carries an optical-size axis (`opsz`), which `font-optical-sizing: auto` would apply in tests and stories but not in the app. The static packages also name each family as `app/index.css` does; the `@fontsource-variable/` ones add `Variable`.
- **The evaluation, on 2026-12-16,** from npm, [deps.dev](https://deps.dev/) and a trial install outside the repository:
  - **Real:** the `fontsource` organisation publishes them from [`fontsource/font-files`](https://github.com/fontsource/font-files), which [fontsource.org](https://fontsource.org) links to. deps.dev showed SLSA provenance from that repository for each 5.3.0.
  - **Maintained:** two npm maintainers, with releases in July and December 2026.
  - **Safe:** `npm audit` found no vulnerability in the trial, and deps.dev listed no advisory for 5.3.0.
  - **Licence:** SIL Open Font License 1.1, for each font, on npm and deps.dev.
  - **What comes with them:** no dependencies and no install scripts. Unpacked, they are about 1.0 MB, 1.8 MB and 1.9 MB.
  - **The client bundle:** two rules in [Dependency direction](dependency-direction.md#the-rules) keep the packages and `app/packagedFonts.ts` out of the app. #432's first version relied on convention alone: its review added `import './packagedFonts';` to `app/layout.tsx`, and lint passed.
  - **Fit:** Vite serves the files from `node_modules`, so tests and stories make no request and need no host in the kit's network policy.
- **Baselines not taken:**
  - **Already installed:** `@storybook/nextjs-vite` supports `next/font/google`, but it downloads the fonts from Google when it builds, so story tests would need the network. Vitest's browser project doesn't run Next's font loader at all. The app links Google's stylesheet, not `next/font`.
  - **Writing it ourselves:** committing the font files would add binaries for the repository to update by hand.
  - **Loosening the tests** would hide the machine's fallback font rather than remove it.

On [#434](https://github.com/DetweilerRyan/split/issues/434), on 2026-12-16, the owner approved the same three packages as runtime dependencies, answering "Yes, as a follow-up issue" to #432's question in a Claude Code session. The app loads its fonts from them, as [Next.js](nextjs.md#fonts) says.

- **Moved to `dependencies` on 2026-12-16,** at 5.3.0, the version #432 added, with no other package. The evaluation above still held, except its answers on the client bundle and fit, which were about tests and stories. Of the two rules that kept them out of the app, the one that stayed keeps them behind `app/packagedFonts.ts`.
  - **The client bundle, in the app's production build on 2026-12-16:** the packages add 41 `@font-face` rules, 16,021 bytes raw and 1,832 gzipped, to the render-blocking CSS chunk every page loads. The font files themselves load per page, as below.
  - **Fit, on 2026-12-16:** Turbopack emits the font files to `/_next/static/media/`, with hashed names, on the app's own host, so the app needs no new host.
- **Static, not variable, in the app too.** Sizes of the Latin subset's woff2 files, in bytes, on 2026-12-16: the static packages at 5.3.0, the `@fontsource-variable/` packages at 5.3.1 (Fraunces 5.3.2), and the files Google's stylesheet served for the app's address that day.

  | Faces                     | Static              | Variable                                   | Google's                                   |
  | :------------------------ | :------------------ | :----------------------------------------- | :----------------------------------------- |
  | Plus Jakarta Sans 400–800 | 60,456, five files  | 27,348, weights 200–800                    | 21,568, weights 400–800                    |
  | JetBrains Mono 500–700    | 65,600, three files | 40,404, weights 100–800                    | 31,104, weights 500–700                    |
  | Fraunces 600 italic       | 23,032              | 45,552 by weight alone, 81,544 with `opsz` | 23,032, byte for byte the static package's |
  | Every face                | 149,088             | 113,304                                    | 75,704                                     |
  - **A visitor downloads only the faces a page draws.** In the production build on 2026-12-16, the home page drew Plus Jakarta Sans 400 and 800 and JetBrains Mono 500: 45,544 bytes, where Google's files for them were 52,672. A room's page, before it connected, drew Plus Jakarta Sans 400 and 600: 24,004 bytes, against Google's 21,568.
  - **Latin Extended loads only for its characters,** under each face's `unicode-range`, from the packages as from Google. Its static files are about 10.8 KB per Plus Jakarta Sans weight, 7.5 KB per JetBrains Mono weight and 21.0 KB for Fraunces.
  - **Variable lost, on 2026-12-16.** It needs packages the owner hadn't approved, and names each family with `Variable`. Fraunces' variable file is twice the static one, and its `opsz` and `full` files carry the optical-size axis, which `font-optical-sizing: auto` applies at each size, so the heading would change shape. JetBrains Mono's spans weights 100 to 800, so it outweighs Google's. Variable Plus Jakarta Sans and JetBrains Mono, with the static Fraunces, would save at most 58,304 bytes, on a page that draws every face.
  - **Reopen when** most pages draw three or more Plus Jakarta Sans weights: three static files, about 36 KB, outweigh its variable file.

On [#484](https://github.com/DetweilerRyan/split/issues/484), on 2026-12-19, the owner approved [stress-ng](https://github.com/ColinIanKing/stress-ng), a system package, in the sandbox and the dev container and not in CI: "i approve adding stress-ng". The same day, on [#491](https://github.com/DetweilerRyan/split/pull/491), the owner narrowed that to the sandbox only: "you can remove it from the devcontainer, i'll never run it in there". It's the load beside which `npm run test:flaky` measures a test file. #484's comments hold its evaluation and trial. [Its version isn't fixed](#exact-versions-at-least-two-weeks-old).

## Exact versions, at least two weeks old

- **Exact pins.** On 2026-11-21, the packages added since #35 were pinned exactly, as the approved proposals on #35 and #38 said. The procedure first said to keep the range style of the older entries (`^`). It was corrected to match practice in [#39](https://github.com/DetweilerRyan/split/pull/39) on 2026-11-21.
- **Why exact:**
  - **A pre-1.0 package** such as `oxfmt`, at 0.x on 2026-11-21, may change its output in a minor release, so an exact pin makes each update a deliberate change with its own diff.
  - **Packages that must match each other** need exact pins too. On 2026-11-21, `@vitest/browser-playwright` declared `vitest` as an exact peer, so the two had to be updated together.
- **Why two weeks old:** a release that has been out a while has had time for a broken or compromised version to be found and pulled before it reaches this repository. The rule was followed for every package added in #35 and #38. For example, `playwright` 1.65.0 was chosen over newer releases on 2026-11-21.
- **Security fixes skip the wait,** as the owner decided in a Claude Code session on 2026-12-16: "resolving high severity advisories should bypass the two week rule". It came from the Convex spike, [#448](https://github.com/DetweilerRyan/split/pull/448): every `convex` release two weeks old pinned `ws` 8.21.0, with a high advisory, [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr), and 1.51.2, which fixes it, was a week old. Waiting would have kept a known hole to guard against an unknown one.
  - **Critical too,** the session's call, which the owner approved in the same session ("i approve the decisions you made on 452"): a critical advisory is worse than a high one, so the reason holds more strongly.
  - **The oldest release that fixes it,** the session's call, which the owner approved in the same session ("i approve the decisions you made on 452"): it takes the fix with the least code that hasn't had two weeks, so the reason for the wait still counts for what it can.
  - **Moderate and low advisories still wait,** as the owner's words name only high ones.
- **A one-off exception:** Storybook 11.0.3, added on 2026-12-09, two days after its release, with the four Storybook packages added beside it. The owner said on [#305](https://github.com/DetweilerRyan/split/issues/305#issuecomment-7561498517): "i approve adding storybook 11. go ahead and bypass the two weeks old rule for this one." It covers those five packages at 11.0.3, and the packages under two weeks old that they brought in, which the [owner named](https://github.com/DetweilerRyan/split/pull/307#issuecomment-7562776793) on #307:
  - `@storybook/builder-vite`, `@storybook/react`, `@storybook/react-vite` and `vite-plugin-storybook-nextjs`, at 11.0.3, released on 2026-12-07;
  - `valibot` 1.6.0 and `@valibot/to-json-schema` 1.8.1, released on 2026-12-04;
  - `@rollup/pluginutils` 5.6.0, released on 2026-12-03;
  - `@tmcp/transport-http` 0.9.2, released on 2026-11-26, and `@napi-rs/wasm-runtime` 1.3.0, released on 2026-12-07, an optional dependency used only on wasm32. The [owner added](https://github.com/DetweilerRyan/split/pull/307#issuecomment-7563762957) these two in review round 2.

  The rule still applies to their updates and to every other package. The 10.x line was old enough, but its Vitest addon needs Vitest 3 or 4, and on 2026-12-09 the repository had Vitest 5.

- **stress-ng has no fixed version,** an exception the owner approved with it on [#484](https://github.com/DetweilerRyan/split/issues/484), on 2026-12-19. apt serves only a Debian release's current build, so an exact pin breaks when Debian replaces it. On that day the sandbox's Debian 13 had 0.19.02.
- **Older entries** with `^` ranges were left as they were on 2026-11-21. Changing them is a separate decision.

## Security updates of a transitive dependency

- **Vite 6.4.5 to 6.4.6, on [#449](https://github.com/DetweilerRyan/split/issues/449), on 2026-12-16.** 6.4.5 was in the range of [GHSA-p4f5-76q4-ffq7](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7), a critical remote code execution through the dev server, fixed in 6.4.6. Vite is in no `package.json` entry: Storybook's packages, `@vitejs/plugin-react` and Vitest all share one copy. The owner chose to update it then.
  - **Only the lockfile changed.** Storybook 11.0.3 accepts `^6.3.0 || ^7.0.0 || ^8.0.0`, so no `overrides` entry was needed. `npm update vite` took the top of that range, Vite 8.4.4, which swaps Rollup for Rolldown and rewrote about 1,400 lockfile lines. So the `node_modules/vite` entry's version, `resolved` and `integrity` were edited to 6.4.6's, whose dependencies match 6.4.5's, and `npm install` then left the lockfile unchanged.
  - **Old enough:** 6.4.6 was released on 2026-11-09, five weeks before.
- **`ws`, `cross-spawn` and `semver`, on [#450](https://github.com/DetweilerRyan/split/issues/450), on 2026-12-16,** in [#457](https://github.com/DetweilerRyan/split/pull/457), before the check below. Each moved to the oldest release that fixed its advisory, inside its parents' ranges: `ws` 8.22.0 to 8.23.0 (high, GHSA-37g9-w4hg-h9qr), `cross-spawn` 7.0.6 to 7.1.1 (one critical and two high, all Windows-only), and `sharp`'s `semver` 7.8.5 to 7.8.6 (moderate). The owner chose the update on #450.
  - **Only the lockfile changed,** each entry edited by hand as for Vite. `npm audit fix` would have taken `ws` 8.23.3, released that day, and downgraded `typed-rest-client`.
  - **Old enough:** released on 2026-11-12, 2026-11-28 and 2026-11-02.

## Checking for known advisories

- **Why, from [#450](https://github.com/DetweilerRyan/split/issues/450):** Vite's critical advisory ([#449](https://github.com/DetweilerRyan/split/issues/449)) was found by chance, and on 2026-12-16 `npm audit` still reported a critical one in `cross-spawn` and a high one in `ws`. Nothing ran `npm audit` until then.
- **The owner's choices, recorded on #450 on 2026-12-16,** from the options a Claude Code session weighed:
  - **Option A, a script of ours over `npm audit` with an allow list in the repository, run daily by a workflow.**
  - **Not a thirteenth definition-of-done check:** required when `package.json` or `package-lock.json` changes, and run daily.
  - **Fixing `ws`, `cross-spawn` and `semver` in a lockfile-only pull request first,** so the check started with an empty allow list. `qs` and `minimatch`, both moderate and reached only through Stryker, were left: `qs` is pinned exactly by `typed-rest-client`, so it would need an `overrides` entry, and no `minimatch` in Stryker's `~10.2.4` range fixes its advisories.
- **Not taken:**
  - **Dependabot alerts or security updates.** They are a repository setting outside review, a dismissal lives in GitHub, not the repository, and has no expiry, and a security update's pull request bypasses this procedure's changelog reading and checks. Turning alerts on as well is still the owner's to choose.
  - **A thirteenth definition-of-done check.** A new advisory would fail every unrelated pull request, and push a session to allow it just to pass.
  - **`audit-ci` or `better-npm-audit`,** which have allow lists: each would be a new dependency, for a script of our own.
  - **Opening an issue from the workflow.** It would need `issues: write` and a way not to open one each day. A failed scheduled run already emails a notification.
- **Dev dependencies count, not only what ships.** Vite's advisory was in the dev server, so `--omit=dev` alone would have missed it. Run on the lockfile from before #449's fix, on 2026-12-16, the script reported it as "critical advisory GHSA-p4f5-76q4-ffq7 in vite, a dev dependency".
- **What ships is only marked,** from a second audit with `--omit=dev`. That audit counts a production package's peers too: on 2026-12-16 it counted `ws` as shipping, a peer of `@vercel/functions`, although the app imported only `ipAddress`, whose module never loads `ws`.
- **Each advisory's own severity,** not its package's: `cross-spawn` 7.0.6 had one critical advisory and two high ones on 2026-12-16, and the check named each.
- **Keyed by GHSA id and package,** so allowing an advisory in one package doesn't allow it in another.
- **At most 90 days per entry,** and failing from its `expires` day, so an allowed advisory comes back for a fresh decision each quarter. An entry for an advisory no longer reported fails too, so the list holds only what's needed.
- **High and critical only,** the severities [Exact versions, at least two weeks old](#exact-versions-at-least-two-weeks-old) lets skip the wait.
- **The workflow skips `npm ci`.** `npm audit` reads `package-lock.json` and the registry. On 2026-12-16, the script imported no package, and in a folder holding only `package.json`, `package-lock.json`, the allow list and the script, it gave the same result as in the worktree.
- **Scheduled at 06:17 UTC,** off the hour, when GitHub's [scheduled runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) are most often delayed. That page also says GitHub turns a public repository's schedules off after 60 days with no activity. GitHub's [notifications for workflow runs](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs) go, for a scheduled run, to the user who last changed the `cron` line.

### After #459's independent review, on 2026-12-17

The review of [#459](https://github.com/DetweilerRyan/split/pull/459) found these; each was fixed in the same pull request.

- **`--include=dev --include=optional --include=peer` on the full audit.** Under `NODE_ENV=production`, an `npm_config_omit=dev` variable or an `.npmrc` with `omit=dev`, `npm audit` left dev dependencies out, and on the lockfile from before #449 Vite's advisory vanished. With the flags, npm 11.20.0 reported it under each of the three, checked on 2026-12-17.
- **An entry added after today fails.** Without it, `added: 2999-01-01` with `expires: 2999-03-01` would never expire.
- **npm through `npm_execpath`, run by Node.** On Windows, `npm` is `npm.cmd`, which `spawnSync` can't start without a shell, and the error was lost. Under `npm run`, `npm_execpath` names npm's own CLI script, so Node runs it on every platform. Without it, the script runs `npm` from the PATH, through a shell on Windows, and reports why it couldn't start.
- **Exit 2 when there's no report, after asking twice.** An outage and an advisory both failed with 1, so a failure email couldn't say which. The workflow adds an annotation naming which it was.
- **The workflow waits 15 seconds before the retry,** with `--retry-after 15`, the re-check of #459's call on 2026-12-17: a retry with no wait helps only with a single dropped connection. The script waits none by default, so the tests and a local run don't.
- **Control characters in a report's strings become spaces,** the re-check's call: a title holding a newline could otherwise start a line such as `::error::`, which GitHub Actions reads as a command.
- **A report needs `vulnerabilities` and `metadata`.** npm writes both even when it finds nothing, so a report without them came from something else.
- **A warning, not a failure, for another registry.** npm builds its report from what the registry answers, so a registry that answers `{}` passes. A mirror may serve them, so the warning doesn't fail the check.
- **No allowing an advisory without a GHSA id.** Accepting its URL as the id was the alternative. On 2026-12-17, every advisory `npm audit` reported had a GitHub advisory URL, so an id the format can't hold would be new, and worth the owner's look.
- **Expiry by the UTC date,** so the check gives the same answer in CI and on every machine.
