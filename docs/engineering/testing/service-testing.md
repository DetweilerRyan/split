# Service testing

## What this kind of test is

A test of a module that calls a third-party service from the app's server, run against a local copy of that service. Its file is `<module>.service.test.ts`, beside the module it covers. It runs in Vitest's `service` project, as [the project table](testing-conventions.md#which-project-a-test-belongs-in) says.

- **`npm test` and the Stop hook run none.** The copy runs in Docker, which the dev container lacks. [Running them](#running-them) says which command to use.
- **[`app/service-tests.global-setup.ts`](../../../app/service-tests.global-setup.ts) starts each service's local copy** before the tests and stops it after. Liveblocks' copy, for example, is its [dev server](https://liveblocks.io/docs/tools/dev-server). CI runs the copy as a service instead, and names it in an environment variable.

## How the conventions apply

[Testing conventions](testing-conventions.md) apply as written, with these for service tests:

- **Make assertions specific,** as [testing conventions](testing-conventions.md#what-a-test-checks) says. For a service test, what the service holds or answers, in full:

  ```ts
  // ✅ Specific: the bucket's access, as the service holds it
  expect((await storage.getBucket(bucketName)).publicAccess).toBe(false);

  // ❌ Vague: only that the call didn't fail
  await expect(buckets.create(bucketName)).resolves.toBeUndefined();
  ```

- **It reaches only the local copy,** as [Tests stay offline](testing-conventions.md#tests-stay-offline) says. Use the copy's fixed keys, such as `sk_localdev`, never a real one.
- **Read the copy's address and keys with `inject()`,** from what the global setup provides, as [Code layout](../code-layout.md#imports) says.
- **It's the module's contract test.** It checks what the fakes of the module promise, as [Collaboration and contract tests](collaboration-testing-conventions.md#collaboration-and-contract-tests) says.

## Rules of its own

### When to write one

- **Write one for each module that calls a third-party service from the app's server,** but for the kind the next bullet names. A module that builds its own requests to a service owes one.
  - **Test each behaviour that the code using the module relies on,** refusals and timeouts included.
- **Write none for a module that reaches the service only through the service's own client, and calls only the app's own functions there.**
  - **Test each function in process.** For the data service, [Convex](../convex.md#tests) says how.
  - **Test the module against that client, in its unit test.**
  - Wrong: a `seatHost.service.test.ts` for an adapter that calls our own seating function through the data service's client.
- **Test the code that uses the module over a fake,** in its own unit test.

### Writing one

- **Give each test its own state in the service,** such as a new room id. The copy keeps everything until it stops, so tests mustn't depend on each other or on an earlier run.
- **Read what the module wrote through the service's own client,** not through the module under test.
- **Test a timeout against a local server that never answers.** The copy always answers.

### Running them

The [definition of done](../../../AGENTS.md#definition-of-done) runs the first of these commands:

| Command                        | What it runs                                                                                     |
| :----------------------------- | :----------------------------------------------------------------------------------------------- |
| `npm run test:service:changed` | The service tests this branch could affect, uncommitted changes included. With none, it says so. |
| `npm run test:service`         | Every service test, or only the files you name after `--`.                                       |

- **With none to run, the first starts no copy of a service,** so it needs no Docker.
- **While you write or fix a service test, run its file alone:** `npm run test:service -- <file>`.
- **When the command chooses no test for a change that could alter what a service is sent, or how it answers, name the test yourself.** The command chooses each service test that loads a changed TypeScript file, in any folder. [Its script](../../../scripts/service-tests.ts) lists what runs them all, the setup that starts each copy among them.
  - **A test that doesn't load the code it checks needs that code named in the script,** such as functions the setup deploys to the copy. Add its folder to the script's `sharedPaths` with the test.
- Wrong: running every service test for a change that no service test loads.

Each [CI](../ci.md) run runs every one.

### When one fails

[Fixing a bug](testing-conventions.md#fixing-a-bug) in testing conventions applies as written. If it fails after the copy's image was updated, check the real service's documentation before changing the module.

If the dev server won't start with "No such image", run `sh scripts/prepare-sandbox.sh` to pull it.

An interrupted run leaves its dev server's container running. It doesn't block the next run, but remove it:

```bash
docker rm -f $(docker ps -q --filter label=split-service-tests)
```

## Changing this document

The reasons for these rules are in [service-testing.meta.md](service-testing.meta.md). Read it only when changing or questioning a rule here.
