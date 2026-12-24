// Runs the app beside a Convex backend of its own, for local development and the end-to-end
// tests: `node test-environment/appWithConvex.ts dev` or `… start`, with Next's own options after.
// The backend starts empty each time, with convex/'s functions deployed and a key pair made for
// this run, which the app's server is given. Nothing reaches Convex itself.

import { type ChildProcess, spawn } from 'node:child_process';

import { CONVEX_DEV_PORT, CONVEX_E2E_PORT } from './convexBackend.ts';
import { startConvexBackend } from './startConvexBackend.ts';

const NEXT = 'node_modules/next/dist/bin/next';

/** The value Next was given for `--name`, such as `--hostname 0.0.0.0`, or undefined. */
function optionOf(options: readonly string[], name: string): string | undefined {
  const at = options.indexOf(`--${name}`);
  return at === -1 ? undefined : options[at + 1];
}

type Env = Readonly<NodeJS.ProcessEnv>;

/** Starts Next's `command`. */
function next(command: string, options: readonly string[], env: Env): ChildProcess {
  return spawn(process.execPath, [NEXT, command, ...options], { env, stdio: 'inherit' });
}

/** Resolves with `program`'s exit code, once it ends. */
async function ended(program: Readonly<Pick<ChildProcess, 'once'>>): Promise<number> {
  return new Promise((resolve) => {
    program.once('exit', (code: number | null) => resolve(code ?? 1));
  });
}

/** Runs the app in `mode` beside a backend of its own, until either stops. */
async function run(mode: 'dev' | 'start', options: readonly string[]): Promise<void> {
  // Asked to stop at any point, while the backend starts or the app builds included, it stops what
  // it started: so the handlers come first. The backend stops as this process exits, as
  // startConvexBackend.ts has it.
  const running: { program: ChildProcess | null } = { program: null };
  // Each ends with the code a shell gives a program that signal stopped.
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
    ['SIGHUP', 129],
  ] as const) {
    process.once(signal, () => {
      // Next stops its own server for SIGINT and SIGTERM, and leaves it running on SIGHUP.
      running.program?.kill(signal === 'SIGHUP' ? 'SIGTERM' : signal);
      process.exit(code);
    });
  }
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
  /** Runs Next's `command` to its end, and gives its exit code. */
  async function finished(command: string, its: readonly string[]): Promise<number> {
    running.program = next(command, its, env);
    return ended(running.program);
  }
  // A build reads NEXT_PUBLIC_ variables as it runs, so it's built with this run's backend.
  if (mode === 'start' && (await finished('build', [])) !== 0) process.exit(1);
  process.exit(await finished(mode, options));
}

const [mode, ...options] = process.argv.slice(2);
if (mode !== 'dev' && mode !== 'start') {
  throw new Error('Say `dev`, to develop, or `start`, to build the app and serve the build.');
}
await run(mode, options);
