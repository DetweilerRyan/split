# End-to-end testing: reasons and sources

Why the rules in [end-to-end testing](end-to-end-testing.md) are as they are, where they come from, and what was rejected. Read this only when changing or questioning one of them. Following the rules needs nothing from this file. The sources it cites are listed in [testing conventions' sidecar](testing-conventions.meta.md#sources).

Researched on 2026-11-21; the owner's decisions are in [this comment on #55](https://github.com/DetweilerRyan/split/issues/55#issuecomment-7071299115).

- **An MCP client is an actor's ability.** No published BDD or Screenplay tests of an MCP server turned up in the research. What exists either uses MCP to write Gherkin, or tests servers with the SDK's in-memory transport ([MCP SDK testing](testing-conventions.meta.md#mcp-sdk-testing)). Treating the client as an ability follows Screenplay's own advice for APIs. `@modelcontextprotocol/client` 2.4.0 was approved by the owner on 2026-11-22, and stays behind the actor's MCP ability.
- **A separate `npm run test:e2e`,** decided by the owner on 2026-11-22. It is not part of `npm test`, so the fast Vitest run stays fast.
- **A local signaling server,** decided by the owner on 2026-11-22, and replaced on 2026-12-02 by the Liveblocks dev server below.
  - **Why it was chosen:** room sync used public WebRTC signaling servers, which would break [Tests stay offline](testing-conventions.md#tests-stay-offline). A setting pointed the app at `y-webrtc`'s own server instead.
- **Liveblocks' dev server,** decided by the owner on 2026-12-02 for [#235](https://github.com/DetweilerRyan/split/issues/235).
  - **Why:** that change made the server create every room in Liveblocks, and production requires Liveblocks. The tests should sync rooms the way production does. The dev server is Liveblocks' own local emulator, so a run still stays offline. Sandbox setup pulls its image, as it downloads the browser, and `--pull never` stops a test run from pulling it. The sandbox's setup pulls it after installing the dependencies. The dev container, which has no Docker, only installs the dependencies. The owner chose this split on 2026-12-03 over a Docker check in one script ([comment](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7367279083)).
  - **How:** a test run starts Liveblocks' dev server image, pinned by digest, and builds the app pointed at it, with the dev server's secret key for the server. CI's job runs in a container, where Docker isn't available, so CI runs the image as a service instead.
  - **Port 1154 on this machine,** not the image's 1153, so a dev server `npm run liveblocks` left running doesn't stop a test run starting its own. The owner chose it on #239 ("q7: yes", [comment](https://github.com/DetweilerRyan/split/pull/239#issuecomment-7364101050)).
  - **The app gets the dev server's secret key from the test run,** since a production build doesn't read `.env.development`. The MCP tool creates each room in the dev server with it.
  - **Steps read the room link from the tool's structured content,** not from its text with a regular expression, as the issue planned.
  - **Why `--init`:** without it, the server is the container's process 1, which ignores the stop signal, so the container outlived the run and held the port.
  - **Why the image, not `npx liveblocks dev`:** the CLI needs Bun, which neither the sandbox nor CI's Playwright image has.
  - **Not covered:** permissions. The dev server ignores a room's `defaultAccesses`.
  - **Not taken:** a real Liveblocks test project, which would need a secret in CI and the network.
- **Actors' browsers reach no other server,** since [#161](https://github.com/DetweilerRyan/split/issues/161), on 2026-12-08.
  - **What the issue found:** an online fact-check, in review on an earlier pull request, found two gaps. y-webrtc's peers used simple-peer's default STUN servers at Google and Twilio, so every scenario sent UDP to the internet. And `context.route` sees HTTP only, not WebSockets.
  - **What still applied:** room sync had moved to Liveblocks, over a WebSocket, and the app no longer uses WebRTC. So the issue's first step, `iceServers: []` when signaling is local, had nothing left to change. WebSockets to other servers were still unrouted, and nothing stopped a page's own WebRTC.
  - **What's refused, and how:**
    - `context.route` refuses HTTP, and `context.routeWebSocket` refuses a page's WebSockets. Both compare a URL's host and port with the app's and the dev server's, so the dev server's socket connects as before.
    - `serviceWorkers: 'block'` stops workers registering.
    - Chromium's `--host-resolver-rules` map each server's name and port to itself, then end with `MAP * ^NOTFOUND`. Every other lookup fails, IP addresses included. The `^NOTFOUND` form is the one [`mapped_host_resolver.h`](https://chromium.googlesource.com/chromium/src/+/main/net/dns/mapped_host_resolver.h) documents.
    - Chromium's `--force-webrtc-ip-handling-policy=disable_non_proxied_udp` leaves WebRTC no UDP when there's no proxy. The resolver rules don't stop WebRTC sending UDP to an IP address, as the check showed.
    - **WebRTC over TCP is stopped by the resolver rules alone.** With UDP disabled, WebRTC uses TCP instead ([RFC 8828 §5.2](https://www.rfc-editor.org/rfc/rfc8828.html), Mode 4). The second round of review on the pull request found TURN over TCP and a remote ICE TCP candidate connecting with only the policy on.
    - **Each server maps to itself, not `EXCLUDE`d.** In Chromium's [`host_mapping_rules.cc`](https://github.com/chromium/chromium/blob/main/net/base/host_mapping_rules.cc), `EXCLUDE` matches the host at any port, but `MAP` matches host and port. Its third round found a worker's WebSocket reaching `localhost` on another port with `EXCLUDE localhost`.
    - **IPv6 addresses keep their brackets** in a `MAP` rule, as Chromium writes a host and port. Round 2 had found that `EXCLUDE [::1]` excluded nothing, since `EXCLUDE` matches the bare address.
    - **One module derives both the routes' hosts and the resolver rules** from the app's and the dev server's URLs, so they can't drift apart. Its unit test pins the rules' form.
  - **Why the resolver rules:** an independent review of the issue's pull request found two leaks with every other block on. A dedicated worker's WebSocket bypasses `routeWebSocket`, which patches page frames only. WebTransport sent QUIC datagrams, and `--disable-quic` didn't stop it. The first pull request had rejected the resolver rules, since no probe then found traffic only they would stop.
  - **Why block service workers when routes catch their requests:** in Playwright 1.65's Chromium, the route already refused a worker's own request in the check. Playwright's [`BrowserContext` docs](https://playwright.dev/docs/api/class-browsercontext) say routes miss requests a worker intercepts, so blocking workers closes that gap. The issue proposed it too.
  - **The check:** a plain Playwright test in a project of its own, since it checks the harness, not a journey. The owner chose to document it as a tooling test on [#251](https://github.com/DetweilerRyan/split/pull/251#issuecomment-7505612315), and [tooling testing's sidecar](tooling-testing.meta.md#the-end-to-end-setups-test) says why. A page reaches for `127.0.0.2` by fetch, WebSocket, a worker's WebSocket, service worker, WebTransport, and WebRTC's STUN over UDP and TURN over TCP. It reaches for `localhost` on another port by fetch and a worker's WebSocket. The test listens on both for what arrives. The actor counts `127.0.0.2` as another server, though it's this machine's loopback, so nothing leaves the machine. A last connection and datagram of the test's own mark when everything sent before them has arrived.
  - **Its positive control:** each probe swallows its own error, so a probe that stopped working would pass unnoticed. So the test first runs every probe from a browser with no blocks and no flags, and expects each to arrive. Then it runs them from an actor's browser and expects nothing. The review asked for this.
  - **Checked by removing each block in turn,** in review on the pull request, on 2026-12-08:
    - without the resolver rules, the worker's WebSocket, WebTransport's datagrams and TURN over TCP arrived;
    - with `EXCLUDE` rules instead of port-exact `MAP` rules, the worker's WebSocket to another port on `localhost` arrived;
    - without the WebRTC policy, STUN datagrams arrived;
    - without the resolver rules and the WebSocket route, the page's WebSocket arrived too;
    - without the HTTP route, nothing arrived, since the resolver rules stop the fetch too.
  - **Preconnect isn't probed.** Chromium's headless shell never opened a preconnect in the check, blocked or not, so its probe could never fail. The resolver rules would stop one anyway.
  - **Why this check, not the issue's proposed CI run with the network blocked:** it runs in every local run and every CI run, takes a few seconds, and names what got out. A blocked network only in CI would find a leak after the push. `Definition of done`'s earlier steps need the network, so blocking it would need a job or firewall of its own.
  - **Next.js's telemetry:** CI's job turned it off for every step, but nothing turned it off for a local run's `next build`, which `next telemetry status` reported as on. On 2026-12-08, the test run was made to turn it off for the app it builds, as the rule's "through its settings" asks.
  - **Not covered:** the app's server, its DNS lookups from Node, the MCP client, Docker and the build. The check watches the actors' browsers only, and the rule says so.
  - **Needs Linux:** every `127.x` address is loopback there, but macOS has only `127.0.0.1` unless an alias is added. The sandbox and CI, where `npm run test:e2e` runs, both run Linux. The test names the fix when it can't listen there.
  - **Reopen when:** the app reaches the network a new way, or the check can't bind `127.0.0.2`. Reopen the issue's `iceServers` step if the app goes back to WebRTC.
- **The app is built for every run.** Next.js inlines `NEXT_PUBLIC_` variables at build time, so a server already running might point at another Liveblocks server. So a run never reuses one.
- **Features live in `e2e/features/`, not a top-level `features/`.** Decided by the owner in the session on 2026-11-22.
  - **Why:** everything for the suite stays under one folder named for the kind of test, as in Next.js's own `with-playwright` example (`testDir: path.join(__dirname, "e2e")`). A top-level `features/` can read as feature-sliced app code beside `app/` and `src/`.
  - **Not taken:** `features/`, Cucumber's default and the owner's `gol` repository's layout. With it, cucumber-js and Cucumber's VS Code extension need no paths configured. Here only the dev container's two settings for that extension differ.
- **Actors browse on a phone.** `AGENTS.md` asks for a mobile-first interface, so the tests use what most people at the table will.
- **Actors claim with their name's button on the item,** not by choosing an identity first. Checked in the code on 2026-11-21: the header's identity button was named after whoever is active, so no stable name found it.
  - **Reopen when:** that button gets a fixed accessible name.
- **The first refusal scenario uses a duplicated item id,** not the tax line the issue suggested. Checked in the code on 2026-11-21: the schema rejected duplicated ids. Leaving out tax lines was only an instruction to the extracting agent, so no code refused them.
- **Every scenario that opens the app runs again without `Temporal`,** since 2026-11-30, when the app moved dates to `Temporal`.
  - **Why:** Safari and every iOS browser lack `Temporal`, so the app loads `temporal-polyfill` there. Playwright's Chromium has `Temporal` built in, so the polyfill's path would otherwise never run end to end.
  - **What it covers:** the loaders that install the polyfill before app code, and the app's code running on the polyfill. A Vitest project reruns only unit tests on it, and never loads a page.
  - **How:** a second Playwright project deletes `Temporal` before any page script runs.
- **A scenario that opens no browser runs once,** tagged `@no-browser`. A scenario that only calls the MCP server has no page to remove `Temporal` from, so its second run repeated the first. An independent review of the first pull request to run without `Temporal` found it.
- **Runs against Vercel previews are deferred,** as an open question.

## Accessibility scans

Researched and settled on 2026-11-26. The owner approved `@axe-core/playwright` on 2026-11-25 ([comment](https://github.com/DetweilerRyan/split/issues/72#issuecomment-7177782952)), and accepted the revised recommendations the next day ([comment](https://github.com/DetweilerRyan/split/issues/72#issuecomment-7181036500)).

- **`@axe-core/playwright` 4.14.0,** pinned because 4.14.1 was under the two-week minimum.
  - **Its own dependency:** it resolves `axe-core ~4.14.0` to 4.14.1, published 2026-11-16, ten days before it was added. The two-week rule is written for the package you add, not what it pulls in.
  - **Licence and network:** both are MPL-2.0. axe runs inside the page, so the suite stays offline.
  - **Why:** Playwright's own [accessibility guide](https://playwright.dev/docs/accessibility-testing) uses it. Lint, through oxlint's `jsx-a11y`, sees only static JSX. axe checks the rendered page: contrast, target size, and names computed at run time.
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
  - **Not built on 2026-11-26:** the first runs found three barriers, and all were fixable, so there was no snapshot to keep.
- **Undecided results are attached, not failed.**
  - **Why:** axe returns a check it can't settle as `incomplete`, such as contrast it can't measure, and those need a person ([why contrast changes outside a real browser](https://dev.to/jangwook_kim_e31e7291ad98/why-color-contrast-disappears-when-you-put-axe-core-in-ci-2ak8)).
  - **On the first run,** the only one was the app bar badge's decorative `·`, over its blurred background.
- **What the first runs found and fixed:**
  - **Label in Name (WCAG 2.5.3):** the app bar's restaurant button was named "Restaurant details for …", which left out the date and meal it showed. It was renamed by what it shows, followed by a hidden "(restaurant details)".
  - **Contrast (1.4.3):** the room id in the restaurant window was light grey on white, about 2.6:1. It was darkened.
  - **Target size (2.5.8):** the identity window's remove buttons were 22px. They were enlarged to 30px.
- **Automated checks are a floor.** Deque reports that its axe-core rules found [57% of issues by volume](https://www.deque.com/blog/automated-testing-study-identifies-57-percent-of-digital-accessibility-issues) in 2021, covering 16 of WCAG 2.1 AA's 50 criteria. Deque sells axe tools, so treat the figure with care. Component tests check what axe can't, such as focus, Escape and keyboard behaviour.

Why features are written in Gherkin with a Screenplay, linted and formatted, and why unused steps fail lint, moved with the rules to [feature testing conventions' sidecar](feature-testing-conventions.meta.md).
