# End-to-end testing: reasons and sources

Why the rules in [end-to-end testing](end-to-end-testing.md) are as they are, where they come from, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file. The sources it cites are listed in [testing conventions' sidecar](testing-conventions.meta.md#sources).

Researched on 2026-11-21 and settled on [#55](https://github.com/DetweilerRyan/split/issues/55); the owner's decisions are in [this comment](https://github.com/DetweilerRyan/split/issues/55#issuecomment-7071299115).

- **An MCP client is an actor's ability.** No published BDD or Screenplay tests of an MCP server turned up in the research. What exists either uses MCP to write Gherkin, or tests servers with the SDK's in-memory transport ([MCP SDK testing](testing-conventions.meta.md#mcp-sdk-testing)). Treating the client as an ability follows Screenplay's own advice for APIs. `@modelcontextprotocol/client` 2.4.0 was approved by the owner on 2026-11-22 and stays behind `e2e/screenplay/mcp.ts`.
- **A separate `npm run test:e2e`,** decided by the owner on 2026-11-22. It is not part of `npm test`, so the fast Vitest run stays fast.
- **A local signaling server,** decided by the owner on 2026-11-22, and replaced on 2026-12-02 by the Liveblocks dev server below.
  - **Why it was chosen:** room sync used public WebRTC signaling servers, which would break [Tests stay offline](testing-conventions.md#tests-stay-offline). `NEXT_PUBLIC_WEBRTC_SIGNALING_URLS` pointed the app at `y-webrtc`'s own server instead.
- **Liveblocks' dev server,** decided by the owner on 2026-12-02 for [#235](https://github.com/DetweilerRyan/split/issues/235).
  - **Why:** #235 makes the server create every room in Liveblocks, and production requires Liveblocks. The tests should sync rooms the way production does. The dev server is Liveblocks' own local emulator, so a run still stays offline. Sandbox setup pulls its image, as it downloads the browser, and `--pull never` stops a test run from pulling it. The pull lives in `scripts/prepare-sandbox.sh`, which runs `scripts/prepare-dependencies.sh` first. The dev container, which has no Docker, runs only the latter. The owner chose this split on 2026-12-03 over a Docker check in one script ([comment](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7367279083)).
  - **How:** `playwright.config.ts` runs the `ghcr.io/liveblocks/dev-server` image, pinned by digest, and builds the app with `NEXT_PUBLIC_LIVEBLOCKS_BASE_URL`, with its secret key, `sk_localdev`, for the server. The app was built with its public key, `pk_localdev`, until #237 moved browsers to tokens. CI's job runs in a container, where Docker isn't available, so CI runs the image as a service instead.
  - **Port 1154 on this machine,** not the image's 1153, so a dev server `npm run liveblocks` left running doesn't stop a test run starting its own. The owner chose it on #239 ("q7: yes", [comment](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050)).
  - **The app gets `LIVEBLOCKS_SECRET_KEY=sk_localdev` from Playwright,** since a production build doesn't read `.env.development`. The tool creates each room in the dev server with it.
  - **Steps read the room link from `structuredContent.roomUrl`,** not from the text with a regular expression, as #235 planned.
  - **Why `--init`:** without it, the server is the container's process 1, which ignores the stop signal, so the container outlived the run and held the port.
  - **Why the image, not `npx liveblocks dev`:** the CLI needs Bun, which neither the sandbox nor CI's Playwright image has.
  - **Not covered:** permissions. The dev server ignores a room's `defaultAccesses`.
  - **Not taken:** a real Liveblocks test project, which would need a secret in CI and the network.
- **Actors' browsers reach no other server,** since [#161](https://github.com/DetweilerRyan/split/issues/161), on 2026-12-08.
  - **What #161 found:** an online fact-check on #159 found two gaps. y-webrtc's peers used simple-peer's default STUN servers at Google and Twilio, so every scenario sent UDP to the internet. And `context.route` sees HTTP only, not WebSockets.
  - **What still applied:** #235 moved room sync to Liveblocks, over a WebSocket, and the app no longer uses WebRTC. So the issue's first step, `iceServers: []` when signaling is local, had nothing left to change. WebSockets to other servers were still unrouted, and nothing stopped a page's own WebRTC.
  - **What's refused, and how:**
    - `context.route` refuses HTTP, and `context.routeWebSocket` refuses a page's WebSockets. Both compare a URL's host and port with the app's and the dev server's, so the dev server's socket connects as before.
    - `serviceWorkers: 'block'` stops workers registering.
    - Chromium's `--host-resolver-rules` map each server's name and port to itself, then end with `MAP * ^NOTFOUND`. Every other lookup fails, IP addresses included. The `^NOTFOUND` form is the one [`mapped_host_resolver.h`](https://chromium.googlesource.com/chromium/src/+/main/net/dns/mapped_host_resolver.h) documents.
    - Chromium's `--force-webrtc-ip-handling-policy=disable_non_proxied_udp` leaves WebRTC no UDP when there's no proxy. The resolver rules don't stop WebRTC sending UDP to an IP address, as the check showed.
    - **WebRTC over TCP is stopped by the resolver rules alone.** With UDP disabled, WebRTC uses TCP instead ([RFC 8828 §5.2](https://www.rfc-editor.org/rfc/rfc8828.html), Mode 4). The round 2 review of #251 found TURN over TCP and a remote ICE TCP candidate connecting with only the policy on.
    - **Each server maps to itself, not `EXCLUDE`d.** In Chromium's [`host_mapping_rules.cc`](https://github.com/chromium/chromium/blob/main/net/base/host_mapping_rules.cc), `EXCLUDE` matches the host at any port, but `MAP` matches host and port. The round 3 review of #251 found a worker's WebSocket reaching `localhost` on another port with `EXCLUDE localhost`.
    - **IPv6 addresses keep their brackets** in a `MAP` rule, as Chromium writes a host and port. Round 2 had found that `EXCLUDE [::1]` excluded nothing, since `EXCLUDE` matches the bare address.
    - `e2e/thisMachine.ts` derives both the routes' hosts and the resolver rules from the app's and the dev server's URLs, so they can't drift apart. Its unit test, `e2e/thisMachine.test.ts`, pins the rules' form.
  - **Why the resolver rules:** an independent review of #161's pull request, [#251](https://github.com/DetweilerRyan/split/pull/251), found two leaks with every other block on. A dedicated worker's WebSocket bypasses `routeWebSocket`, which patches page frames only. WebTransport sent QUIC datagrams, and `--disable-quic` didn't stop it. The first pull request had rejected the resolver rules, since no probe then found traffic only they would stop.
  - **Why block service workers when routes catch their requests:** in Playwright 1.65's Chromium, the route already refused a worker's own request in the check. Playwright's [`BrowserContext` docs](https://playwright.dev/docs/api/class-browsercontext) say routes miss requests a worker intercepts, so blocking workers closes that gap. The issue proposed it too.
  - **The check, `e2e/offline.spec.ts`:** a plain Playwright test in its own `offline` project, since it checks the harness, not a journey. The owner chose to document it as a tooling test on #251 ([comment](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7505612315)), and [tooling testing's sidecar](tooling-testing.meta.md#the-end-to-end-setups-test) says why. A page reaches for `127.0.0.2` by fetch, WebSocket, a worker's WebSocket, service worker, WebTransport, and WebRTC's STUN over UDP and TURN over TCP. It reaches for `localhost` on another port by fetch and a worker's WebSocket. The test listens on both for what arrives. The actor counts `127.0.0.2` as another server, though it's this machine's loopback, so nothing leaves the machine. A last connection and datagram of the test's own mark when everything sent before them has arrived.
  - **Its positive control:** each probe swallows its own error, so a probe that stopped working would pass unnoticed. So the test first runs every probe from a browser with no blocks and no flags, and expects each to arrive. Then it runs them from an actor's browser and expects nothing. The review asked for this.
  - **Checked by removing each block in turn,** on #251:
    - without the resolver rules, the worker's WebSocket, WebTransport's datagrams and TURN over TCP arrived;
    - with `EXCLUDE` rules instead of port-exact `MAP` rules, the worker's WebSocket to another port on `localhost` arrived;
    - without the WebRTC policy, STUN datagrams arrived;
    - without the resolver rules and the WebSocket route, the page's WebSocket arrived too;
    - without the HTTP route, nothing arrived, since the resolver rules stop the fetch too.
  - **Preconnect isn't probed.** Chromium's headless shell never opened a preconnect in the check, blocked or not, so its probe could never fail. The resolver rules would stop one anyway.
  - **Why this check, not the issue's proposed CI run with the network blocked:** it runs in every local run and every CI run, takes a few seconds, and names what got out. A blocked network only in CI would find a leak after the push. `Definition of done`'s earlier steps need the network, so blocking it would need a job or firewall of its own.
  - **Next.js's telemetry:** CI's job sets `NEXT_TELEMETRY_DISABLED` for every step, but nothing turned it off for a local run's `next build`, which `next telemetry status` reported as on. `playwright.config.ts` now sets it for the app it builds.
  - **Not covered:** the app's server, its DNS lookups from Node, the MCP client, Docker and the build. The check watches the actors' browsers only, and the rule says so.
  - **Needs Linux:** every `127.x` address is loopback there, but macOS has only `127.0.0.1` unless an alias is added. The sandbox and CI, where `npm run test:e2e` runs, both run Linux. The test names the fix when it can't listen there.
  - **Reopen when:** the app reaches the network a new way, or the check can't bind `127.0.0.2`. Reopen #161's `iceServers` step if the app goes back to WebRTC.
- **The app is built for every run.** Next.js inlines `NEXT_PUBLIC_` variables at build time, so a server already running might point at another Liveblocks server. `reuseExistingServer` is off for that reason.
- **Features live in `e2e/features/`, not a top-level `features/`.** Decided by the owner in the session on 2026-11-22.
  - **Why:** everything for the suite stays under one folder named for the kind of test, as in Next.js's own `with-playwright` example (`testDir: path.join(__dirname, "e2e")`). A top-level `features/` can read as feature-sliced app code beside `app/` and `src/`.
  - **Not taken:** `features/`, Cucumber's default and the owner's `gol` repository's layout. With it, cucumber-js and Cucumber's VS Code extension need no paths configured. Here only the two `cucumber.*` settings in `.devcontainer/devcontainer.json` differ.
- **Actors browse on a phone.** `AGENTS.md` asks for a mobile-first interface, so the tests use what most people at the table will.
- **Actors claim with their name's button on the item,** not by choosing an identity first. The header's identity button is named after whoever is active, so no stable name finds it.
  - **Reopen when:** that button gets a fixed accessible name.
- **The first refusal scenario uses a duplicated item id,** not the tax line #55 suggested. The schema rejects duplicated ids, but leaving out tax lines is only an instruction in the field description, so no code refuses them.
- **Every scenario that opens the app runs again without `Temporal`,** since [#183](https://github.com/DetweilerRyan/split/issues/183)'s first pull request.
  - **Why:** Safari and every iOS browser lack `Temporal`, so the app loads `temporal-polyfill` there. Playwright's Chromium has `Temporal` built in, so the polyfill's path would otherwise never run end to end.
  - **What it covers:** the loaders that install the polyfill before app code, and the app's code running on the polyfill. The `polyfill` Vitest project reruns only unit tests on it, and never loads a page.
  - **How:** a second Playwright project deletes `Temporal` before any page script runs.
- **A scenario that opens no browser runs once,** tagged `@no-browser`. A scenario that only calls the MCP server has no page to remove `Temporal` from, so its second run repeated the first. An independent review of #183's first pull request found it.
- **Runs against Vercel previews are deferred** to [#56](https://github.com/DetweilerRyan/split/issues/56).

## Accessibility scans

Researched on 2026-11-26 and settled on [#72](https://github.com/DetweilerRyan/split/issues/72). The owner approved `@axe-core/playwright` on 2026-11-25 ([comment](https://github.com/DetweilerRyan/split/issues/72#issuecomment-7177782952)), and accepted the revised recommendations the next day ([comment](https://github.com/DetweilerRyan/split/issues/72#issuecomment-7181036500)).

- **`@axe-core/playwright` 4.14.0,** pinned because 4.14.1 was under the two-week minimum.
  - **Its own dependency:** it resolves `axe-core ~4.14.0` to 4.14.1, published 2026-11-16, ten days before it was added. The two-week rule is written for the package you add, not what it pulls in.
  - **Licence and network:** both are MPL-2.0. axe runs inside the page, so the suite stays offline.
  - **Why:** Playwright's own [accessibility guide](https://playwright.dev/docs/accessibility-testing) uses it. Lint, through oxlint's `jsx-a11y` (#67), sees only static JSX. axe checks the rendered page: contrast, target size, and names computed at run time.
  - **Not taken:** `axe-core` in Vitest component tests. That's a second package in a second role, needing its own approval, though it would scan each modal without a journey to reach it.
- **One configuration, and a scan where each actor ends a scenario,** as a catch-all.
  - **Why:** Playwright's guide puts shared `AxeBuilder` configuration in a fixture.
  - **Not enough on its own:** no source recommends scanning only where a test ends. The guide, and [a state-based guide](https://cursa.app/en/path/front-end/run-state-based-accessibility-scans-with-playwright), say to scan each state that matters after waiting for it, so the windows have their own scenarios.
  - **Skipped for a failed scenario,** which is reported for that failure already.
  - **Run in both projects,** with and without `Temporal`, since the second run loads the same pages on the polyfill. A `@no-browser` scenario has no page to scan.
- **The window scenarios open each window through the room,** as people do, and scan it while it's open.
  - **Not taken:** scanning a window in isolation with `include()`. It would miss how the window and the page behind it fit together, such as the backdrop.
  - **The identity window's opener:** the app bar names whoever the room knows you as, or asks "Who are you?", so the task accepts either. That's narrower than the note above that no stable name finds the button.
- **WCAG 2.0, 2.1 and 2.2 at A and AA; no `best-practice` yet.**
  - **Why:** Playwright's example uses the WCAG 2.0 and 2.1 tags, matching Accessibility Insights. `wcag22aa` is the common addition for a WCAG 2.2 AA target ([Pa11y #666](https://www.github.com/pa11y/pa11y/issues/666)), and it adds target size, which matters on a phone. Every source treats `best-practice` as opt-in.
  - **Reopen when:** the WCAG set has passed for a while. Then try `best-practice`, whose `region` rule wants all content in landmarks.
- **A barrier fails the run,** as a lint warning fails lint. The message lists each rule, its help link and the elements it hit, so CI's output says what to fix.
  - **Known issues, if one can't be fixed:** Playwright's guide recommends snapshotting a fingerprint of each violation, its rule id and targets, not the whole violations array. It calls `exclude()` simpler but coarse, since it skips every rule for an element and everything inside it. Lullabot's Playwright package moved to [a committed baseline](https://lullabot.github.io/playwright-drupal/1.7.4/working-with-tests/accessibility-tests/) for the same reason.
  - **Not built yet:** the first runs found three barriers, and all were fixable, so there's no snapshot to keep.
- **Undecided results are attached, not failed.**
  - **Why:** axe returns a check it can't settle as `incomplete`, such as contrast it can't measure, and those need a person ([why contrast changes outside a real browser](https://dev.to/jangwook_kim_e31e7291ad98/why-color-contrast-disappears-when-you-put-axe-core-in-ci-2ak8)).
  - **On the first run,** the only one was the app bar badge's decorative `·`, over its blurred background.
- **What the first runs found and fixed:**
  - **Label in Name (WCAG 2.5.3):** the app bar's restaurant button was named "Restaurant details for …", which left out the date and meal it shows. It's now named by what it shows, followed by a hidden "(restaurant details)".
  - **Contrast (1.4.3):** the room id in the restaurant window was `text-slate-400` on white, about 2.6:1. It's now `text-slate-500`.
  - **Target size (2.5.8):** the identity window's remove buttons were 22px. They're now 30px.
- **Automated checks are a floor.** Deque reports that its axe-core rules found [57% of issues by volume](https://www.deque.com/blog/automated-testing-study-identifies-57-percent-of-digital-accessibility-issues) in 2021, covering 16 of WCAG 2.1 AA's 50 criteria. Deque sells axe tools, so treat the figure with care. The component tests check focus, Escape and keyboard behaviour, such as `ModalDialog`'s do.

Why features are written in Gherkin with a Screenplay, linted and formatted, and why unused steps fail lint, moved with the rules to [feature testing conventions' sidecar](feature-testing-conventions.meta.md).
