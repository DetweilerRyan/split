import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./prepare-sandbox.sh', import.meta.url));

// A repository with this script, a fake dependency setup beside it, and a fake Docker.
function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-sandbox-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'bin'));
  mkdirSync(join(cwd, 'scripts'));
  mkdirSync(join(cwd, 'test-environment'));
  copyFileSync(script, join(cwd, 'scripts/prepare-sandbox.sh'));
  // Dependency setup: records each run, and fails while fail-dependencies exists.
  writeFileSync(
    join(cwd, 'scripts/prepare-dependencies.sh'),
    'echo dependencies >> calls\n[ ! -f fail-dependencies ]\n',
  );
  // Docker: records each pull, which fails while fail-pull exists. A pulled image is present.
  writeFileSync(
    join(cwd, 'bin/docker'),
    `#!/bin/sh
case "$1" in
  image) [ -f pulled ] ;;
  pull) echo "$*" >> calls; [ ! -f fail-pull ] && touch pulled ;;
  *) exit 2 ;;
esac
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(cwd, 'test-environment/liveblocksDevServer.ts'),
    "export const LIVEBLOCKS_DEV_SERVER_IMAGE: string = 'example/dev-server@sha256:abc';\n",
  );
  // The Convex backend's download: records each run, and fails while fail-convex exists.
  writeFileSync(
    join(cwd, 'test-environment/prepareConvexBackend.ts'),
    `import { appendFileSync, existsSync } from 'node:fs';
appendFileSync('calls', 'convex\\n');
if (existsSync('fail-convex')) process.exit(1);
`,
  );
  const env = { ...process.env, PATH: `${join(cwd, 'bin')}:${process.env.PATH}` };
  function run() {
    return spawnSync('sh', ['scripts/prepare-sandbox.sh'], { cwd, env, encoding: 'utf8' });
  }
  function calls() {
    return readFileSync(join(cwd, 'calls'), 'utf8');
  }
  return { cwd, run, calls };
}

describe.skipIf(process.platform !== 'linux')('sandbox setup', () => {
  it("sets up the dependencies, pulls the dev server image the tests name once, then gets Convex's backend", () => {
    const { run, calls } = fixture();
    expect(run()).toMatchObject({
      status: 0,
      stdout: "Liveblocks' dev server image pulled.\n",
      stderr: '',
    });
    expect(run()).toMatchObject({
      status: 0,
      stdout: "Liveblocks' dev server image is already pulled.\n",
      stderr: '',
    });
    expect(calls()).toBe(
      'dependencies\npull --quiet example/dev-server@sha256:abc\nconvex\ndependencies\nconvex\n',
    );
  });

  it('stops before the image when dependency setup fails', () => {
    const { cwd, run, calls } = fixture();
    writeFileSync(join(cwd, 'fail-dependencies'), '');
    expect(run()).toMatchObject({ status: 1, stdout: '', stderr: '' });
    expect(calls()).toBe('dependencies\n');
  });

  it('fails when the image cannot be pulled, and pulls it on the next run', () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'fail-pull'), '');
    expect(run()).toMatchObject({
      status: 1,
      stdout: '',
      stderr: "ERROR: could not pull Liveblocks' dev server image.\n",
    });
    rmSync(join(cwd, 'fail-pull'));
    expect(run()).toMatchObject({
      status: 0,
      stdout: "Liveblocks' dev server image pulled.\n",
      stderr: '',
    });
  });

  it("fails when Convex's backend cannot be downloaded", () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'fail-convex'), '');
    expect(run()).toMatchObject({ status: 1, stderr: '' });
  });
});
