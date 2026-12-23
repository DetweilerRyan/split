import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./check-merge-tests.ts', import.meta.url));

/** Runs the script on a throwaway project whose src/domain/ holds `files`. */
function check(files: Readonly<Record<string, string>>) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-merge-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  mkdirSync(join(cwd, 'src/domain'), { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(cwd, 'src/domain', name), text);
  }
  return spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' });
}

const builds = "import { shared } from '@/utils/shared-document/sharedDocument';\n";

it('fails, naming the module, until its merge test is there', () => {
  const without = check({ 'trip.ts': builds });
  expect(without.stderr).toContain('src/domain/trip.ts describes a shared document');
  expect(without.status).toBe(1);

  const tested = check({
    'trip.ts': builds,
    'trip.merge.property.test.ts': "describeMerging('a trip', {});\n",
  });
  expect(tested.stderr).toBe('');
  expect(tested.status).toBe(0);
});
