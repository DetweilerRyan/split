// The Liveblocks dev server the service tests run against, which `npm run test:service` starts
// before them and stops after. CI runs it as a service instead, and names it in
// LIVEBLOCKS_DEV_SERVER_URL. Each test reads its URL with `inject('liveblocksDevServerUrl')`.
import { execFileSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';
import {
  LIVEBLOCKS_DEV_SERVER_IMAGE,
  LIVEBLOCKS_DEV_SERVER_PORT,
  LIVEBLOCKS_SERVICE_TEST_SERVER_PORT,
  liveblocksDevServerExternalUrl,
} from '../e2e/liveblocksDevServer';

declare module 'vitest' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Vitest declares ProvidedContext as an interface, and only an interface can add to it.
  export interface ProvidedContext {
    /** Where the service tests' Liveblocks dev server listens. */
    readonly liveblocksDevServerUrl: string;
  }
}

/** How long the dev server may take to start answering. */
const STARTUP_TIMEOUT_MS = 30_000;

export default async function setup(
  project: Readonly<Pick<TestProject, 'provide'>>,
): Promise<(() => void) | undefined> {
  if (liveblocksDevServerExternalUrl !== undefined) {
    project.provide('liveblocksDevServerUrl', liveblocksDevServerExternalUrl);
    return undefined;
  }
  const container = `split-service-tests-${String(process.pid)}`;
  // `--pull never`, as playwright.config.ts does: setup pulls the image, and a test never
  // downloads anything.
  execFileSync('docker', [
    'run',
    '--detach',
    '--rm',
    '--init',
    '--pull',
    'never',
    '--name',
    container,
    '--publish',
    `${String(LIVEBLOCKS_SERVICE_TEST_SERVER_PORT)}:${String(LIVEBLOCKS_DEV_SERVER_PORT)}`,
    LIVEBLOCKS_DEV_SERVER_IMAGE,
  ]);
  function stop() {
    execFileSync('docker', ['stop', container], { stdio: 'ignore' });
  }
  const url = `http://localhost:${String(LIVEBLOCKS_SERVICE_TEST_SERVER_PORT)}`;
  try {
    await answering(url);
  } catch (error) {
    stop();
    throw error;
  }
  project.provide('liveblocksDevServerUrl', url);
  return stop;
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
    `Liveblocks' dev server didn't answer at ${url} within ${String(STARTUP_TIMEOUT_MS / 1_000)} s.`,
  );
}
