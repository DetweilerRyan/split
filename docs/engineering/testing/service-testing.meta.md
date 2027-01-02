# Service testing: reasons

The reasons for [Service testing](service-testing.md)'s rules.

## Why there are service tests

- **Collaboration testing requires them.** On 2026-12-11, `createReceiptRoom.test.ts` and `issueRoomToken.test.ts` faked `liveblocks.ts`, and [Collaboration and contract tests](collaboration-testing-conventions.md#collaboration-and-contract-tests) allows that fake only when the real module's contract tests check what the code relies on.
- **Found by the first independent review of [#242](https://github.com/DetweilerRyan/split/pull/242).** Until #242 merged on 2026-12-08, nothing on `main` checked that a created room was open to browsers. Dropping `defaultAccesses: ['room:write']` would have passed every check and broken every link in production.

## Which modules owe one

- **A module owes none when it reaches its service only through the service's own client, and calls only the app's own functions there.** Every part the app wrote then has a test that needs no copy of the service. On 2027-01-02 the room host on the data service was such a module:
  - its function's refusals had tests in process;
  - the compiler checked what it sent, against the generated references to the functions;
  - its unit tests ran the service's real client over a fake `fetch`, for how it reads that client's errors;
  - the end-to-end tests made a room through it on a real local backend.
  - **Option not taken: a service test of the room host.** Its setup would start the data service's backend. Convex's CLI keeps one local backend for a project, as [`convexBackend.meta.md`](../../../test-environment/convexBackend.meta.md) says. So the service tests, the end-to-end tests and `npm run data-service` couldn't run at once.
  - **Cost:** no test of ours runs the service's client hearing of a refusal from the service's server. A change in how a refusal travels between the two shows only if it also breaks making a room.
  - **Reopen when:** such a change gets past the tests, or a second local backend can run beside the first.
- **A module that calls the service's own operations through its client still owes one.** Nothing of ours runs those operations in process. The case [above](#why-there-are-service-tests) is one: dropping a created room's access would have passed every other check.

## Their own command

- **The owner's choice,** on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7391635209): "I like the new service.test idea but I don't really want it to be run by the e2e test suit. Maybe add it as its own test npm command."
- **Not in `npm test`:** on 2026-12-11, `npm test` ran in the dev container, which had no Docker ([dev container reasons](../../../.devcontainer/README.meta.md)).
- **Precedent for a project and a script of its own:**
  - Vitest's [projects guide](https://main.vitest.dev/guide/projects) gives an `integration` project its own file pattern, and [Epic Web](https://react-component-testing-with-vitest.epicweb.dev/exercise/02/05/solution) runs one project per script with `--project`.
  - Prisma's [testing series](https://blog.prisma.io/blog/testing-series-3-aBUyF8nxAn) runs its tests against a real database as their own script, `test:int`.
  - Martin Fowler's [Contract Test](https://martinfowler.com/bliki/ContractTest.html) says contract tests against a real service "need not be run as part of your regular deployment pipeline". On 2026-12-11, this repository ran them in CI's Definition of done job, since a local copy makes them fast and reliable.
  - Liveblocks' [dev server documentation](https://liveblocks.io/docs/tools/dev-server) suggests running tests against it. Its [CI guide](https://liveblocks.io/docs/guides/how-to-set-up-continuous-integration-ci-testing) runs it as a GitHub Actions service, as `ci.yml` did on 2026-12-11.

## Run only for a change that could affect them

- **The definition of done runs only the service tests a branch could affect,** so each kind of test `npm test` leaves out is run the same way. With none, the command starts no copy of a service.
  - **It saves little today.** On 2026-12-23, `npm run test:service` took about 3 s here: one file, 15 tests.
  - **It doesn't free the definition of done from Docker.** The workflow lint needs it too.
  - **Option not taken: every service test for every branch.** It's cheap while there's one service. With a second, on [#448](https://github.com/DetweilerRyan/split/pull/448), they took 29 s on 2026-12-23.
- **It chooses as [motion tests and stories](motion-testing.meta.md#run-only-for-a-change-that-could-affect-them) are chosen,** by what each test loads, through the same code. No folder is left out: a service test checks what its module sends, wherever that's worked out.
- **What runs every service test:**
  - **The setup that starts each copy, and what it loads,** which is where a copy's image and version are named.
  - **`tsconfig.json`,** for the reason the [motion tests' sidecar](motion-testing.meta.md#run-only-for-a-change-that-could-affect-them) gives.
  - **`vitest.config.ts` and the plugins it loads,** which set what the `service` project runs and how.
  - **`@liveblocks/node`, `vitest`, `yjs` and `zod`, when the installed version changes.** They're the service's client, what runs the tests, what the test builds a document with, and what the module under test reads the answers with. The list is a preference for few runs over catching every package a test loads.
- **What it misses:** these can change what a service test sees, and choose none. A CI run is what catches them.
  - **Code a test checks without loading it.** No test did on 2026-12-23. [#448](https://github.com/DetweilerRyan/split/pull/448)'s tests of the Convex functions would: its setup deploys them.
  - **A file that isn't TypeScript or JavaScript,** even one a service test's module loads. rev-dep 3.3.0 lists no JSON. None loaded one on 2026-12-23.
  - **A service whose copy changes with no change here.** Liveblocks' image is pinned by digest.
  - **Node's own version,** whose `fetch` the Liveblocks client sends with.
  - **A package outside the list.**
- **Each CI run runs every service test,** one for a pull request too. It catches what choosing misses, and costs seconds there: the job already runs their service.
  - **Cost:** a pull request without the `ci` label gets no CI run, so nothing runs every service test until the push to `main`.
  - **Option not taken: the chosen ones on a pull request,** as for motion tests and stories. That needs the job to fetch all of the repository's history to find the merge base, to save about 3 s.
  - **Reopen when:** the service tests take long enough in CI to matter.

## The name

- **`.service.`** names what the test reaches, as `.real.` names what a real test runs ([real testing reasons](real-testing.meta.md#the-real-project)). The owner took it from the options offered on #242.
- **Not `.integration.`,** for the reason real testing gives: "integration" names a test's scope, and a service test's scope is one module.

## Writing one

- **A port Docker picks:** Vitest doesn't run its teardown when a run is interrupted, so the container stays. On a fixed port, it then blocked every later run, as the second review of #242 found. Two runs at once, such as from two worktrees, don't collide either.
- **Fixed keys only:** the dev server accepts only `sk_localdev`, and a real key never enters a sandbox ([Sandbox secrets](../../sandbox/secrets.md)).
- **The dev server runs with `--init`:** without it, the server is the container's process 1, which ignores the stop signal, so the container outlives the run.
- **The dev server runs from its image, not `npx liveblocks dev`:** the CLI needs Bun, which on 2026-12-03 neither the sandbox nor CI's Playwright image had.
- **A timeout needs a server that never answers.** The dev server answers at once, so it can't show one.

## What the local copy doesn't show

- **Whether real Liveblocks enforces `defaultAccesses` and tokens' permissions.** The dev server stores a room's access, and on 2026-12-11 the tests read it back, but it ignores permissions. A Preview deploy is the first place a browser without a token is refused. The owner accepted that on [#237](https://github.com/DetweilerRyan/split/issues/237#issuecomment-7413500220).
- **The dev server accepts only the older permission names,** such as `room:write`, and refuses `*:write`. Liveblocks treats `room:write` as `*:write`, so on 2026-12-11 tokens used it.
- **Real Liveblocks' refusal of an unknown key:** checked by hand on 2026-12-03. Like the dev server, it answers 403, "Invalid secret key".
