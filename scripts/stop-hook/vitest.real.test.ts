import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { vitest } from './vitest.ts';

describe('vitest', { timeout: 60_000 }, () => {
  it('runs the repository’s own Vitest through npm, each argument as it’s given, and gives what it printed', () => {
    const root = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-'));
    onTestFinished(() => rmSync(root, { recursive: true }));
    writeFileSync(join(root, 'package.json'), '{}');
    mkdirSync(join(root, 'node_modules/.bin'), { recursive: true });
    const program = join(root, 'node_modules/.bin/vitest');
    writeFileSync(
      program,
      '#!/usr/bin/env node\nconsole.log(JSON.stringify(process.argv.slice(2)));\nprocess.exit(3);\n',
    );
    chmodSync(program, 0o755);
    const args = ['run', '--project', 'browser (chromium)', '-c', 'x.config.ts', '--version'];

    const result = vitest(root, args);

    expect(result.status).toBe(3);
    expect(JSON.parse(result.stdout)).toStrictEqual(args);
  });
});
