// Runs the app beside a Convex backend of its own, for local development and the end-to-end
// tests: `node test-environment/appWithConvex.ts dev` or `… start`, with Next's own options after.
// The backend starts empty each time, with convex/'s functions deployed and a key pair made for
// this run, which the app's server is given. Nothing reaches Convex itself.

import { execFileSync, spawn } from 'node:child_process';

import { CONVEX_DEV_PORT, CONVEX_E2E_PORT } from './convexBackend.ts';
import { startConvexBackend } from './startConvexBackend.ts';

const NEXT = 'node_modules/next/dist/bin/next';

/** The value Next was given for `--name`, such as `--hostname 0.0.0.0`, or undefined. */
function optionOf(options: readonly string[], name: string): string | undefined {
  const at = options.indexOf(`--${name}`);
  return at === -1 ? undefined : options[at + 1];
}

/** Runs the app in `mode` beside a backend of its own, until either stops. */
async function run(mode: 'dev' | 'start', options: readonly string[]): Promise<void> {
  // The backend listens where the app does, so a browser that reaches one reaches the other.
  const hostname = optionOf(options, 'hostname');
  const backend = await startConvexBackend(`split-${mode}`, {
    port: mode === 'dev' ? CONVEX_DEV_PORT : CONVEX_E2E_PORT,
    ...(hostname === undefined ? {} : { hostname }),
  });
  const env = {
    ...process.env,
    NEXT_PUBLIC_CONVEX_URL: backend.url,
    ROOM_PASS_PRIVATE_KEY: backend.roomPassPrivateKey,
  };
  try {
    // A build reads NEXT_PUBLIC_ variables as it runs, so it's built with this run's backend.
    if (mode === 'start') {
      execFileSync(process.execPath, [NEXT, 'build'], { env, stdio: 'inherit' });
    }
  } catch (error) {
    backend.stop();
    throw error;
  }

  const app = spawn(process.execPath, [NEXT, mode, ...options], { env, stdio: 'inherit' });
  // Stopping the backend twice does nothing more.
  app.on('exit', (code) => {
    backend.stop();
    process.exitCode = code ?? 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      app.kill(signal);
    });
  }
}

const [mode, ...options] = process.argv.slice(2);
if (mode !== 'dev' && mode !== 'start') {
  throw new Error('Say `dev`, to develop, or `start`, to build the app and serve the build.');
}
await run(mode, options);
