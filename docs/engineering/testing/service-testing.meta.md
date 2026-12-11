# Service testing: reasons

The reasons for [Service testing](service-testing.md)'s rules.

## Why there are service tests

- **Collaboration testing requires them.** On 2026-12-11, `createReceiptRoom.test.ts` and `issueRoomToken.test.ts` faked `liveblocks.ts`, and [Collaboration and contract tests](collaboration-testing-conventions.md#collaboration-and-contract-tests) allows that fake only when the real module's contract tests check what the code relies on.
- **Found by the first independent review of [#242](https://github.com/DetweilerRyan/split/pull/242).** Until #242 merged on 2026-12-08, nothing on `main` checked that a created room was open to browsers. Dropping `defaultAccesses: ['room:write']` would have passed every check and broken every link in production.

## Their own command

- **The owner's choice,** on [#242](https://github.com/DetweilerRyan/split/pull/242#issuecomment-7391635209): "I like the new service.test idea but I don't really want it to be run by the e2e test suit. Maybe add it as its own test npm command."
- **Not in `npm test`:** on 2026-12-11, `npm test` ran in the dev container, which had no Docker ([dev container reasons](../../../.devcontainer/README.meta.md)).
- **Precedent for a project and a script of its own:**
  - Vitest's [projects guide](https://main.vitest.dev/guide/projects) gives an `integration` project its own file pattern, and [Epic Web](https://react-component-testing-with-vitest.epicweb.dev/exercise/02/05/solution) runs one project per script with `--project`.
  - Prisma's [testing series](https://blog.prisma.io/blog/testing-series-3-aBUyF8nxAn) runs its tests against a real database as their own script, `test:int`.
  - Martin Fowler's [Contract Test](https://martinfowler.com/bliki/ContractTest.html) says contract tests against a real service "need not be run as part of your regular deployment pipeline". On 2026-12-11, this repository ran them in CI's Definition of done job, since a local copy makes them fast and reliable.
  - Liveblocks' [dev server documentation](https://liveblocks.io/docs/tools/dev-server) suggests running tests against it. Its [CI guide](https://liveblocks.io/docs/guides/how-to-set-up-continuous-integration-ci-testing) runs it as a GitHub Actions service, as `ci.yml` did on 2026-12-11.

## The name

- **`.service.`** names what the test reaches, as `.real.` names what a real test runs ([real testing reasons](real-testing.meta.md#the-real-project)). The owner took it from the options offered on #242.
- **Not `.integration.`,** for the reason real testing gives: "integration" names a test's scope, and a service test's scope is one module.

## Writing one

- **A port Docker picks:** Vitest doesn't run its teardown when a run is interrupted, so the container stays. On a fixed port, it then blocked every later run, as the second review of #242 found. Two runs at once, such as from two worktrees, don't collide either.
- **Fixed keys only:** the dev server accepts only `sk_localdev`, and a real key never enters a sandbox ([Sandbox secrets](../../sandbox/secrets.md)).
- **A timeout needs a server that never answers.** The dev server answers at once, so it can't show one.

## What the local copy doesn't show

- **Whether real Liveblocks enforces `defaultAccesses` and tokens' permissions.** The dev server stores a room's access, and on 2026-12-11 the tests read it back, but it ignores permissions. A Preview deploy is the first place a browser without a token is refused. The owner accepted that on [#237](https://github.com/DetweilerRyan/split/issues/237#issuecomment-7413500220).
- **The dev server accepts only the older permission names,** such as `room:write`, and refuses `*:write`. Liveblocks treats `room:write` as `*:write`, so on 2026-12-11 tokens used it.
- **Real Liveblocks' refusal of an unknown key:** checked by hand on 2026-12-03. Like the dev server, it answers 403, "Invalid secret key".
