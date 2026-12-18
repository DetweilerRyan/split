// The Liveblocks dev server and the Convex backend the service tests run against, which
// `npm run test:service` starts before them and stops after. CI runs Liveblocks' as a service instead, and
// names it in LIVEBLOCKS_DEV_SERVER_URL. Each test reads what it needs with `inject()`: this setup is the tests'
// root, the one service-test module that imports test-environment/.

import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { TestProject } from 'vitest/node';

import { newRoomPassKeys } from '../scripts/room-pass-keys';
import { convexBackendProgram } from '../test-environment/convexBackend';
import {
  LIVEBLOCKS_DEV_SECRET_KEY,
  LIVEBLOCKS_DEV_SERVER_IMAGE,
  LIVEBLOCKS_DEV_SERVER_PORT,
  liveblocksDevServerExternalUrl,
} from '../test-environment/liveblocksDevServer';

// oxlint-disable-next-line ambient/no-global-declarations -- Vitest types `inject()` by augmenting `vitest`'s ProvidedContext; this adds only strings.
declare module 'vitest' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Vitest declares ProvidedContext as an interface, and only an interface can add to it.
  export interface ProvidedContext {
    /** Where the service tests' Liveblocks dev server listens. */
    readonly liveblocksDevServerUrl: string;
    /** The secret key that dev server accepts. */
    readonly liveblocksDevSecretKey: string;
    /** Where the Convex backend listens, with the functions in convex/ deployed to it. */
    readonly convexUrl: string;
    /** The private key that signs the room passes that backend takes, as the server's variable. */
    readonly roomPassPrivateKey: string;
    /** That backend's admin key, which may run the functions Convex runs by the clock. */
    readonly convexAdminKey: string;
  }
}

/** The label on each container the service tests start, so a leftover one can be found. */
const SERVICE_TESTS_LABEL = 'split-service-tests';

/** How long the dev server may take to start answering. */
const STARTUP_TIMEOUT_MS = 30_000;

type Provider = Readonly<Pick<TestProject, 'provide'>>;
type Stop = () => void;

export default async function setup(project: Provider): Promise<Stop> {
  const stopLiveblocks = await startLiveblocks(project);
  try {
    const stopConvex = await startConvex(project);
    return () => {
      stopConvex();
      stopLiveblocks?.();
    };
  } catch (error) {
    stopLiveblocks?.();
    throw error;
  }
}

/**
 * Starts a Convex backend of this run's own, with an empty database and a key made for it, and
 * deploys convex/'s functions to it.
 */
async function startConvex(project: Provider): Promise<Stop> {
  if (!existsSync(convexBackendProgram)) {
    throw new Error(
      "Convex's backend isn't downloaded. Run `node test-environment/prepareConvexBackend.ts`.",
    );
  }
  const folder = mkdtempSync(join(tmpdir(), 'split-service-tests-convex-'));
  const [port, sitePort] = await freePorts();
  const url = `http://127.0.0.1:${String(port)}`;
  const instance = ['--instance-name', 'split-service-tests'];
  const secret = ['--instance-secret', randomBytes(32).toString('hex')];
  // The backend refuses to start while TZ is set.
  const { TZ: _unset, ...env } = process.env;
  const backend = spawn(
    convexBackendProgram,
    [
      '--interface=127.0.0.1',
      `--port=${String(port)}`,
      `--site-proxy-port=${String(sitePort)}`,
      `--local-storage=${join(folder, 'files')}`,
      ...instance,
      ...secret,
      join(folder, 'db.sqlite3'),
    ],
    { cwd: folder, env, stdio: 'ignore' },
  );
  function stop() {
    backend.kill();
    rmSync(folder, { recursive: true, force: true });
  }
  try {
    await answering(url, "Convex's backend");
    const keygen = ['keygen', 'admin-key', ...instance, ...secret];
    const key = execFileSync(convexBackendProgram, keygen, { encoding: 'utf8', env }).trim();
    const convexEnv = { ...env, CONVEX_SELF_HOSTED_URL: url, CONVEX_SELF_HOSTED_ADMIN_KEY: key };
    function convex(...args: readonly string[]) {
      const program = 'node_modules/convex/bin/main.js';
      execFileSync(process.execPath, [program, ...args], { env: convexEnv, stdio: 'pipe' });
    }
    const passKeys = newRoomPassKeys();
    convex('env', 'set', 'ROOM_PASS_PUBLIC_KEYS', passKeys.publicKeys);
    project.provide('roomPassPrivateKey', passKeys.privateKey);
    project.provide('convexAdminKey', key);
    // `npm run typecheck` checks the functions, and nothing uses the generated code.
    convex('deploy', '--typecheck=disable', '--codegen=disable');
  } catch (error) {
    stop();
    throw error;
  }
  project.provide('convexUrl', url);
  return stop;
}

/** Two ports nothing listens on, which the system picks, so runs at once don't clash. */
async function freePorts(): Promise<readonly [number, number]> {
  const servers = [createServer(), createServer()] as const;
  const [first, second] = await Promise.all(
    servers.map(
      (server) =>
        new Promise<number>((resolve, reject) => {
          server.once('error', reject);
          server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            if (address === null || typeof address === 'string') reject(new Error('No port.'));
            else resolve(address.port);
          });
        }),
    ),
  );
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
  if (first === undefined || second === undefined) throw new Error('No free ports.');
  return [first, second];
}

async function startLiveblocks(project: Provider): Promise<Stop | undefined> {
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
    await answering(url, "Liveblocks' dev server");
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
async function answering(url: string, name: string): Promise<void> {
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
    `${name} didn't answer at "${url}" within ${String(STARTUP_TIMEOUT_MS / 1_000)} s.`,
  );
}
