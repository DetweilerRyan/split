// Starts the Convex backend the tests and local development run against, with convex/'s functions
// deployed to it and a key pair of its own for room passes. A run never reaches Convex itself.
// docs/engineering/dependency-direction.md names who may import this.

import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { newRoomPassKeys } from '../scripts/room-pass-keys.ts';
import { convexBackendProgram } from './convexBackend.ts';

/** How long one run of the backend's or Convex's own command-line program may take. */
const CLI_TIMEOUT_MS = 120_000;

/** How long the backend may take to start answering. */
const STARTUP_TIMEOUT_MS = 30_000;

/** A backend that's running, and what its callers need to reach it. */
export type ConvexBackend = {
  /** Where it listens. */
  readonly url: string;
  /** Its admin key, which may run the functions Convex runs by the clock. */
  readonly adminKey: string;
  /** The private key that signs the room passes it takes, as the server's variable holds it. */
  readonly roomPassPrivateKey: string;
  /** Stops it, and deletes what it stored. */
  readonly stop: () => void;
};

/** A port nothing listens on, which the system picks, so runs at once don't clash. */
async function freePort(): Promise<number> {
  const server = createServer();
  const port = await new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') reject(new Error('No port.'));
      else resolve(address.port);
    });
  });
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** Whether nothing listens on `port` at `hostname`. */
async function isFree(port: number, hostname: string): Promise<boolean> {
  const server = createServer();
  return new Promise((resolve) => {
    server.once('error', () => resolve(false));
    server.listen(port, hostname, () => server.close(() => resolve(true)));
  });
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
    `Convex's backend didn't answer at "${url}" within ${String(STARTUP_TIMEOUT_MS / 1_000)} s.`,
  );
}

/** Where a backend listens: a port, or one the system picks, on this machine alone unless told. */
export type ConvexBackendAt = { readonly port?: number; readonly hostname?: string };

/**
 * Starts a Convex backend named `name`, with an empty database and keys made for it, and deploys
 * convex/'s functions to it.
 */
export async function startConvexBackend(
  name: string,
  { port, hostname = '127.0.0.1' }: ConvexBackendAt = {},
): Promise<ConvexBackend> {
  if (!existsSync(convexBackendProgram)) {
    throw new Error(
      "Convex's backend isn't downloaded. Run `node test-environment/prepareConvexBackend.ts`.",
    );
  }
  const [listenPort, sitePort] = [port ?? (await freePort()), await freePort()];
  // Another backend on the port, such as one a killed run left, would answer in this one's place.
  if (!(await isFree(listenPort, hostname))) {
    throw new Error(
      `Port ${String(listenPort)} is taken, so Convex's backend can't start. If a killed run left one, \`pkill -f "instance-name ${name}"\` stops it.`,
    );
  }
  const folder = mkdtempSync(join(tmpdir(), `${name}-convex-`));
  const url = `http://127.0.0.1:${String(listenPort)}`;
  const instance = ['--instance-name', name];
  const secret = ['--instance-secret', randomBytes(32).toString('hex')];
  // The backend refuses to start while TZ is set. And nothing here may reach a deployment of
  // Convex's own: its CLI would take one named in the environment over the backend it's given.
  const {
    TZ: _tz,
    CONVEX_DEPLOY_KEY: _deployKey,
    CONVEX_DEPLOYMENT: _deployment,
    CONVEX_DEPLOYMENT_TOKEN: _deploymentToken,
    ...env
  } = process.env;
  const backend = spawn(
    convexBackendProgram,
    [
      `--interface=${hostname}`,
      `--port=${String(listenPort)}`,
      `--site-proxy-port=${String(sitePort)}`,
      `--local-storage=${join(folder, 'files')}`,
      // It would otherwise report to Convex now and then, and tests stay on this machine.
      '--disable-beacon',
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
  // However this process ends, the backend ends with it.
  process.once('exit', stop);
  const stoppedEarly = new Promise<never>((_resolve, reject) => {
    backend.once('exit', (code) => {
      reject(new Error(`Convex's backend stopped as it started, with code ${String(code)}.`));
    });
  });
  // Stopping it later is no failure to report.
  stoppedEarly.catch(() => undefined);
  try {
    await Promise.race([answering(url), stoppedEarly]);
    const keygen = ['keygen', 'admin-key', ...instance, ...secret];
    const adminKey = execFileSync(convexBackendProgram, keygen, {
      encoding: 'utf8',
      env,
      timeout: CLI_TIMEOUT_MS,
    }).trim();
    /** Convex's CLI, told the backend outright, so it reads no deployment from a file or variable. */
    function convex(...args: readonly string[]) {
      const program = 'node_modules/convex/bin/main.js';
      execFileSync(process.execPath, [program, ...args, '--url', url, '--admin-key', adminKey], {
        env,
        stdio: 'pipe',
        timeout: CLI_TIMEOUT_MS,
      });
    }
    const passKeys = newRoomPassKeys();
    convex('env', 'set', 'ROOM_PASS_PUBLIC_KEYS', passKeys.publicKeys);
    // `npm run typecheck` checks the functions, and nothing uses the generated code.
    convex('deploy', '--typecheck=disable', '--codegen=disable');
    return { url, adminKey, roomPassPrivateKey: passKeys.privateKey, stop };
  } catch (error) {
    stop();
    throw error;
  }
}
