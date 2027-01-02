# End-to-end testing

## What this kind of test is

An end-to-end test checks a journey that a person or an assistant takes through the running app. One example is an assistant creating a room through the MCP server, and two people splitting it live. It's a feature test. [`playwright.config.ts`](../../../playwright.config.ts) sets it up, and `npm run test:e2e` runs them all. Its files are under `e2e/`:

| Path                             | Holds                                                                                                                                                                          |
| :------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `e2e/features/<journey>.feature` | Scenarios, in the words of the people at the table                                                                                                                             |
| `e2e/steps/<concept>.steps.ts`   | Step definitions                                                                                                                                                               |
| `e2e/screenplay/`                | The cast (`fixtures.ts`), actors and their abilities (`actor.ts`), the shared `tasks.ts` and `questions.ts`, and `matchers.ts`, Playwright's `expect` with matchers of its own |

## How the conventions apply

[Testing conventions](testing-conventions.md) and [feature testing conventions](feature-testing-conventions.md) apply as written, with these for end-to-end tests:

- **Each actor's abilities** are these:
  - a browser of their own: a separate context on a phone-sized screen, so each actor has their own storage and identity;
  - an MCP client session;
  - a plain request to the app, outside any browser, for what the app answers a link with.
- **Clicks, typing and tool calls belong in tasks, and reading the page or a tool result in questions.** Add them to `tasks.ts` and `questions.ts`.
- **The root [`.gplintrc`](../../../.gplintrc)'s `no-restricted-patterns` list bans the words for how the app is built,** like a tool's name, `button` or `seed`.
- **Make assertions specific,** as [testing conventions](testing-conventions.md#what-a-test-checks) says. For an end-to-end step, what the person reads on the row:

  ```ts
  // ✅ Specific: the price the guest reads on the booking
  await expect(actorCalled(guest).answer(BookingRow(booking))).toContainText(price);

  // ❌ Vague: the row is on the page
  await expect(actorCalled(guest).answer(BookingRow(booking))).toBeVisible();
  ```

- **End-to-end tests use servers on this machine only:** the app, and the data service, which Playwright starts with [`convex/`](../../../convex/README.md)'s functions deployed before it builds the app. [`test-environment/convexBackend.ts`](../../../test-environment/convexBackend.ts) holds its command and address.
- **Read the data service's address from the actor,** whose cast takes it from the `dataServiceUrl` option `playwright.config.ts` sets, as [Code layout](../code-layout.md#imports) says.
- **Every actor's browser may reach only the app and the data service.** For any other server, by host and port, every actor's browser:
  - refuses every HTTP request and WebSocket, a worker's included;
  - registers no service worker;
  - fails to resolve its name or address, so WebTransport and other connections fail too;
  - sends WebRTC no UDP, so it reaches no STUN server, and no TCP to a TURN server or peer.
- **These blocks cover actors' browsers only.** Nothing stops the app's server, the MCP client, Docker or the build reaching another server. Point each at this machine's servers through its settings, such as the data service's URL.
- **Test when a control takes a tap in component and motion tests, not in a scenario.** In the end-to-end tests' build, which [`playwright.config.ts`](../../../playwright.config.ts) sets up, a control takes one at once.
  - Wrong: a screenplay task that waits 500 ms after a sheet rises before each tap.
- **Use receipts in USD,** so nothing fetches an exchange rate. A scenario that needs another outside service waits until a test can replace that service at its edge.
- **Find elements as [testing conventions](testing-conventions.md#what-a-test-checks) says,** by role and accessible name first, and assert the text a user reads.

## Rules of its own

### Before a run

Stop `npm run data-service`. The tests run the data service themselves, from the same folder, `.convex/`, and only one runs at a time. A room made by the tests or in development shows in both.

### When to write one

[Scenarios](feature-testing-conventions.md#scenarios) in feature testing conventions says when a scenario is worth writing.

### Writing one

- **A question that reads the page returns a `Locator`,** so `await expect(locator)` retries until it passes, with no waits of your own.
- **Write each scenario that opens the app to pass twice.** `playwright.config.ts` runs it twice in Chromium: once as it is, and once with `Temporal` deleted, as on an iPhone.
- **Tag a scenario that opens no browser `@no-browser`,** such as one that only calls the MCP server or makes a plain request to the app. The run without `Temporal` skips it.

### Scanning for accessibility barriers

- **Every passing scenario is scanned where each actor ends it,** with axe's WCAG 2.0 to 2.2 A and AA rules. A barrier fails the scenario. Change the rules only in [`e2e/screenplay/accessibility.ts`](../../../e2e/screenplay/accessibility.ts), which holds the configuration.
- **Scan a screen a journey passes through with `Then <actor> finds no accessibility barriers on the screen`,** after a task that waits for that screen, such as an open window. [`use-the-room-without-barriers.feature`](../../../e2e/features/use-the-room-without-barriers.feature) scans each of the room's windows and pages. When the app gets a new window or page, add it to that feature's examples.
- **Fix a barrier a scan finds, in the same change.** Don't `exclude()` an element or disable a rule to pass. If one can't be fixed there, ask the owner. The agreed way to record it is a snapshot of its rule and the elements it hit, as Playwright's guide shows. `disableRules()` is for a short time only, with an issue.
- **Checks axe can't decide don't fail a scenario.** They're attached to its report as "accessibility checks to do by eye", such as contrast over a blurred background. Look at them when you change what they name.

### When one fails

In testing conventions, [Fixing a bug](testing-conventions.md#fixing-a-bug) applies as written. In feature testing conventions, [Steps and the Screenplay](feature-testing-conventions.md#steps-and-the-screenplay) says what fails, and what to do, for each of these:

- a step with no definition;
- a step that two definitions match;
- a step definition no feature uses.

If the data service won't start because the program that runs it can't be downloaded, run `sh scripts/prepare-sandbox.sh`, which fetches it.

A run fails with "A local backend is still running" when `npm run data-service` is running, as [Before a run](#before-a-run) says.

If a run fails that way with no `npm run data-service` running, an earlier run was killed and left the data service or the app running. Stop them, then run again:

```bash
pkill -f convex-local-backend
pkill -f next-server
```

## Changing this document

The reasons for these rules, their sources, and the options not taken are in [end-to-end-testing.meta.md](end-to-end-testing.meta.md). Read it only when changing or questioning a rule here.
