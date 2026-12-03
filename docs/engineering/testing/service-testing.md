# Service testing

## What this kind of test is

A test of a module that calls a third-party service from the app's server, run against a local copy of that service. Its file is `<module>.service.test.ts`, beside the module it covers. It runs in Vitest's `service` project, as [the project table](testing-conventions.md#which-project-a-test-belongs-in) says.

- **`npm run test:service` runs it, and `npm test` doesn't.** The copy runs in Docker, which the dev container lacks.
- **The one service today is Liveblocks.** [`app/service-tests.global-setup.ts`](../../../app/service-tests.global-setup.ts) starts its [dev server](https://liveblocks.io/docs/tools/dev-server) before the tests and stops it after. CI runs the dev server as a service instead, and names it in `LIVEBLOCKS_DEV_SERVER_URL`.

## How the conventions apply

[Testing conventions](testing-conventions.md) apply as written, with these for service tests:

- **Make assertions specific,** as [testing conventions](testing-conventions.md#what-a-test-checks) says. For a service test, what the service holds or answers, in full:

  ```ts
  // ✅ Specific: the room's access, as Liveblocks holds it
  expect((await liveblocks.getRoom(roomId)).defaultAccesses).toStrictEqual(['room:write']);

  // ❌ Vague: only that the call didn't fail
  await expect(rooms.create(roomId)).resolves.toBeUndefined();
  ```

- **It reaches only the local copy,** as [Tests stay offline](testing-conventions.md#tests-stay-offline) says. Use the copy's fixed keys, such as `sk_localdev`, never a real one.
- **It's the module's contract test.** It checks what the fakes of the module promise, as [Collaboration and contract tests](collaboration-testing-conventions.md#collaboration-and-contract-tests) says.

## Rules of its own

### When to write one

Write one for each module that calls a third-party service from the app's server, such as `app/api/mcp/_mcp-route/liveblocksRooms.ts`. Test each behaviour that the code using the module relies on, refusals and timeouts included. Test the code that uses the module over a fake, in its own unit test.

### Writing one

- **Give each test its own state in the service,** such as a new room id. The copy keeps everything until it stops, so tests mustn't depend on each other or on an earlier run.
- **Read what the module wrote through the service's own client,** not through the module under test.
- **Test a timeout against a local server that never answers.** The copy always answers.

### When one fails

[Fixing a bug](testing-conventions.md#fixing-a-bug) in testing conventions applies as written. If it fails after the copy's image was updated, check the real service's documentation before changing the module.

If the dev server won't start with "No such image", run `sh scripts/prepare-sandbox.sh` to pull it.

An interrupted run leaves its dev server's container running. It doesn't block the next run, but remove it:

```bash
docker rm -f $(docker ps -q --filter label=split-service-tests)
```

## Changing this document

The reasons for these rules are in [service-testing.meta.md](service-testing.meta.md). Read it only when changing or questioning a rule here.
