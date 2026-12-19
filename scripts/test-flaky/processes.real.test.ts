import { tmpdir } from 'node:os';

import { describe, expect, it, onTestFinished } from 'vitest';

import { start } from './processes.ts';

describe.skipIf(process.platform === 'win32')('start', () => {
  it('kills a program that ignores being asked to end', async () => {
    // `exec` keeps the ignored signal ignored, and the PID the program's.
    const script = 'trap "" TERM; echo $$; exec sleep 60';
    const program = start('sh', ['-c', script], process.env, tmpdir(), 200);
    await expect.poll(program.output).toMatch(/^\d+\n$/);
    const pid = Number(program.output());
    onTestFinished(() => {
      if (!program.hasEnded()) process.kill(pid, 'SIGKILL');
    });
    await program.stop();
    expect(() => process.kill(pid, 0)).toThrow('ESRCH');
  });

  it("says why a program couldn't start, as ended with no status", async () => {
    const program = start('./no-such-program', [], process.env, tmpdir());
    expect(await program.ended).toBeNull();
    expect(program.output()).toContain('ENOENT');
    await program.stop();
  });
});
