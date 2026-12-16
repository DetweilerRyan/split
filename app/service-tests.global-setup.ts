// The Liveblocks dev server the service tests run against, which `npm run test:service` starts
// before them and stops after. CI runs it as a service instead, and names it in
// LIVEBLOCKS_DEV_SERVER_URL. Each test reads its URL with `inject('liveblocksDevServerUrl')`, and
// the secret key it accepts with `inject('liveblocksDevSecretKey')`: this setup is the tests'
// root, the one service-test module that imports test-environment/.

import { execFileSync } from 'node:child_process';

import type { TestProject } from 'vitest/node';

import {
  LIVEBLOCKS_DEV_SECRET_KEY,
  LIVEBLOCKS_DEV_SERVER_IMAGE,
  LIVEBLOCKS_DEV_SERVER_PORT,
  liveblocksDevServerExternalUrl,
} from '../test-environment/liveblocksDevServer';

// oxlint-disable-next-line ambient/no-global-declarations -- Vitest types `inject()` by augmenting `vitest`'s ProvidedContext; this adds only two strings.
declare module 'vitest' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Vitest declares ProvidedContext as an interface, and only an interface can add to it.
  export interface ProvidedContext {
    /** Where the service tests' Liveblocks dev server listens. */
    readonly liveblocksDevServerUrl: string;
    /** The secret key that dev server accepts. */
    readonly liveblocksDevSecretKey: string;
  }
}

/** The label on each container the service tests start, so a leftover one can be found. */
const SERVICE_TESTS_LABEL = 'split-service-tests';

/** How long the dev server may take to start answering. */
const STARTUP_TIMEOUT_MS = 30_000;

export default async function setup(
  project: Readonly<Pick<TestProject, 'provide'>>,
): Promise<(() => void) | undefined> {
  project.provide('liveblocksDevSecretKey', LIVEBLOCKS_DEV_SECRET_KEY);
  if (liveblocksDevServerExternalUrl !== undefined) {
    project.provide('liveblocksDevServerUrl', liveblocksDevServerExternalUrl);
    return undefined;
  }
  const container = `split-service-tests-${String(process.pid)}`;
  // A port Docker picks, so a container an interrupted run left behind, which Vitest doesn't
  // stop, never blocks the next run. `--pull never`, as playwright.config.ts does: setup pulls
  // the image, and a test never downloads anything.
  docker([
    'run',
    '--detach',
    '--rm',
    '--init',
    '--pull',
    'never',
    '--name',
    container,
    '--label',
    SERVICE_TESTS_LABEL,
    '--publish',
    `127.0.0.1::${String(LIVEBLOCKS_DEV_SERVER_PORT)}`,
    LIVEBLOCKS_DEV_SERVER_IMAGE,
  ]);
  function stop() {
    docker(['stop', container]);
  }
  let url: string;
  try {
    // Such as `127.0.0.1:49153`.
    const published = docker(['port', container, `${String(LIVEBLOCKS_DEV_SERVER_PORT)}/tcp`]);
    url = `http://${published.trim().split('\n')[0] ?? ''}`;
    await answering(url);
  } catch (error) {
    stop();
    throw error;
  }
  project.provide('liveblocksDevServerUrl', url);
  return stop;
}

/** Runs Docker, and gives back what it prints; its errors print as Docker writes them. */
function docker(args: readonly string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

/** Resolves once `url` answers any request, or rejects after `STARTUP_TIMEOUT_MS`. */
async function answering(url: string): Promise<void> {
  const deadline = performance.now() + STARTUP_TIMEOUT_MS;
  while (performance.now() < deadline) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(1_000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error(
    `Liveblocks' dev server didn't answer at "${url}" within ${String(STARTUP_TIMEOUT_MS / 1_000)} s.`,
  );
}
