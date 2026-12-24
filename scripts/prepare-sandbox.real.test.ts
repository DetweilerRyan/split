import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./prepare-sandbox.sh', import.meta.url));

// A repository with this script, a fake dependency setup beside it, and a fake apt, on a machine
// that has stress-ng only once apt installs it.
function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-sandbox-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'bin'));
  mkdirSync(join(cwd, 'scripts'));
  mkdirSync(join(cwd, 'test-environment'));
  copyFileSync(script, join(cwd, 'scripts/prepare-sandbox.sh'));
  writeFileSync(join(cwd, 'scripts/apt.conf'), 'the apt configuration\n');
  // Dependency setup: records each run, and fails while fail-dependencies exists.
  writeFileSync(
    join(cwd, 'scripts/prepare-dependencies.sh'),
    'echo dependencies >> calls\n[ ! -f fail-dependencies ]\n',
  );
  // apt-get, through sudo: records each call and its configuration, and fails while fail-apt exists.
  writeFileSync(join(cwd, 'bin/sudo'), '#!/bin/sh\nshift\nexec "$@"\n', { mode: 0o755 });
  writeFileSync(
    join(cwd, 'bin/apt-get'),
    `#!/bin/sh
echo "apt-get $* with $(cat "$APT_CONFIG")" >> calls
[ ! -f fail-apt ] || exit 100
[ "$1" != install ] || ln -s /bin/true bin/stress-ng
`,
    { mode: 0o755 },
  );
  // The Convex backend's download: records each run, and fails while fail-convex exists.
  writeFileSync(
    join(cwd, 'test-environment/prepareConvexBackend.ts'),
    `import { appendFileSync, existsSync } from 'node:fs';
appendFileSync('calls', 'convex\\n');
if (existsSync('fail-convex')) process.exit(1);
`,
  );
  // The script's other programs, by link, so a stress-ng this machine has isn't found.
  for (const program of ['cat', 'dirname', 'env', 'ln', 'node', 'sh', 'touch']) {
    const found = spawnSync('sh', ['-c', `command -v ${program}`], { encoding: 'utf8' });
    symlinkSync(found.stdout.trim(), join(cwd, 'bin', program));
  }
  const env = { ...process.env, PATH: join(cwd, 'bin') };
  function run() {
    return spawnSync('sh', ['scripts/prepare-sandbox.sh'], { cwd, env, encoding: 'utf8' });
  }
  function calls() {
    return readFileSync(join(cwd, 'calls'), 'utf8');
  }
  return { cwd, run, calls };
}

const quick = '-o Acquire::http::Timeout=10 -o Acquire::https::Timeout=10';
const aptCalls = `apt-get update -qq ${quick} with the apt configuration
apt-get install -y --no-install-recommends ${quick} stress-ng with the apt configuration
`;

describe.skipIf(process.platform !== 'linux')('sandbox setup', () => {
  it("sets up the dependencies and stress-ng once, then gets Convex's backend", () => {
    const { run, calls } = fixture();
    expect(run()).toMatchObject({ status: 0, stdout: 'stress-ng installed.\n', stderr: '' });
    expect(run()).toMatchObject({
      status: 0,
      stdout: 'stress-ng is already installed.\n',
      stderr: '',
    });
    expect(calls()).toBe(`dependencies\n${aptCalls}convex\ndependencies\nconvex\n`);
  });

  it('stops before the rest when dependency setup fails', () => {
    const { cwd, run, calls } = fixture();
    writeFileSync(join(cwd, 'fail-dependencies'), '');
    expect(run()).toMatchObject({ status: 1, stdout: '', stderr: '' });
    expect(calls()).toBe('dependencies\n');
  });

  it('goes on without stress-ng when it cannot be installed, and installs it on the next run', () => {
    const { cwd, run, calls } = fixture();
    writeFileSync(join(cwd, 'fail-apt'), '');
    expect(run()).toMatchObject({
      status: 0,
      stdout: '',
      stderr: 'WARNING: could not install stress-ng.\n',
    });
    expect(calls()).toContain('convex\n');
    rmSync(join(cwd, 'fail-apt'));
    expect(run()).toMatchObject({ status: 0, stdout: 'stress-ng installed.\n', stderr: '' });
  });

  it("fails when Convex's backend cannot be downloaded", () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'fail-convex'), '');
    expect(run()).toMatchObject({ status: 1, stderr: '' });
  });
});
