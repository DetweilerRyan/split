// The programs test-flaky.ts starts and stops: stress-ng, the load, and Vitest.

import { spawn, spawnSync } from 'node:child_process';

/** A program that was started. */
export type Running = {
  /** Settles once the program has ended, or couldn't start: with its exit status, if it had one. */
  readonly ended: Promise<number | null>;
  readonly hasEnded: () => boolean;
  /** What it has printed, and why it couldn't start if it couldn't. */
  readonly output: () => string;
  /** Ends the program, by its own PID, and settles once it has ended. */
  readonly stop: () => Promise<void>;
};

/** How long a program has to end once asked, before it's killed, unless `start` is told otherwise. */
const ENDS_WITHIN_MS = 10_000;

/** Starts a program, whose input is empty and whose output is kept. */
export function start(
  command: string,
  args: readonly string[],
  env: Readonly<NodeJS.ProcessEnv>,
  cwd: string,
  endsWithinMs = ENDS_WITHIN_MS,
): Running {
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  let over = false;
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', (text: string) => (output += text));
  }
  const { promise: ended, resolve } = Promise.withResolvers<number | null>();
  function end(status: number | null) {
    over = true;
    resolve(status);
  }
  child.on('error', (error) => {
    output += error.message;
    // A program that couldn't start never exits. This also reports a signal that wasn't sent.
    if (child.pid === undefined) end(null);
  });
  // `exit`, not `close`, which waits for whatever else still holds the output open.
  child.on('exit', end);
  return {
    ended,
    hasEnded: () => over,
    output: () => output,
    async stop() {
      if (over) return;
      child.kill('SIGTERM');
      const killing = setTimeout(() => child.kill('SIGKILL'), endsWithinMs);
      await ended;
      clearTimeout(killing);
    },
  };
}

/**
 * Runs stress-ng so that the kernel ends it if this process dies, however it dies, such as by
 * SIGKILL, which no handler here could see. setpriv replaces itself with stress-ng, so the PID is
 * stress-ng's, and it comes with util-linux, which Debian always has.
 */
const STRESS_NG = ['--pdeathsig', 'TERM', 'stress-ng'] as const;

/** Why stress-ng can't run here, or `undefined` when it can. */
export function whyNoLoad(env: Readonly<NodeJS.ProcessEnv>): string | undefined {
  const { status, error, stderr } = spawnSync('setpriv', [...STRESS_NG, '--version'], {
    env,
    encoding: 'utf8',
  });
  if (error !== undefined) return error.message;
  return status === 0 ? undefined : stderr.trim();
}

/**
 * Starts the load: work for every CPU, and processes that keep switching between them. `scratch` is
 * the folder stress-ng may write in. Its own time limit is only a last resort, longer than any run.
 */
export function startLoad(env: Readonly<NodeJS.ProcessEnv>, scratch: string): Running {
  const load = ['--cpu', '0', '--switch', '0', '--timeout', '1h', '--temp-path', scratch];
  return start('setpriv', [...STRESS_NG, ...load], env, scratch);
}
