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
  const folder = mkdtempSync(join(tmpdir(), `${name}-convex-`));
  const [listenPort, sitePort] = [port ?? (await freePort()), await freePort()];
  const url = `http://127.0.0.1:${String(listenPort)}`;
  const instance = ['--instance-name', name];
  const secret = ['--instance-secret', randomBytes(32).toString('hex')];
  // The backend refuses to start while TZ is set.
  const { TZ: _unset, ...env } = process.env;
  const backend = spawn(
    convexBackendProgram,
    [
      `--interface=${hostname}`,
      `--port=${String(listenPort)}`,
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
  // A backend that stops as it starts, as when another holds its port, mustn't be mistaken for
  // that other, which would answer in its place.
  const stoppedEarly = new Promise<never>((_resolve, reject) => {
    backend.once('exit', (code) => {
      reject(
        new Error(
          `Convex's backend stopped as it started, with code ${String(code)}. Is another running on port ${String(listenPort)}, such as one a killed run left? \`pkill -f convex-local-backend\` stops them all.`,
        ),
      );
    });
  });
  // Stopping it later is no failure to report.
  stoppedEarly.catch(() => undefined);
  try {
    await Promise.race([answering(url), stoppedEarly]);
    const keygen = ['keygen', 'admin-key', ...instance, ...secret];
    const adminKey = execFileSync(convexBackendProgram, keygen, { encoding: 'utf8', env }).trim();
    const convexEnv = {
      ...env,
      CONVEX_SELF_HOSTED_URL: url,
      CONVEX_SELF_HOSTED_ADMIN_KEY: adminKey,
    };
    function convex(...args: readonly string[]) {
      const program = 'node_modules/convex/bin/main.js';
      execFileSync(process.execPath, [program, ...args], { env: convexEnv, stdio: 'pipe' });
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
