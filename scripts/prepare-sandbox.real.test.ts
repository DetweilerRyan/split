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

// A repository with this script, a fake dependency setup beside it, and a fake Docker, data service CLI and apt, on a
// machine that has stress-ng only once apt installs it.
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
  // Convex's CLI, through npx: records each run, with the time zone and the agent mode it was
  // given, says something on standard error as the real one does, and fails while fail-data-service exists.
  writeFileSync(
    join(cwd, 'bin/npx'),
    '#!/bin/sh\necho "npx $* with TZ ${TZ-unset}, as ${CONVEX_AGENT_MODE-nobody}" >> calls\necho "what the CLI said" >&2\n[ ! -f fail-data-service ]\n',
    {
      mode: 0o755,
    },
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
  writeFileSync(
    join(cwd, 'test-environment/liveblocksDevServer.ts'),
    "export const LIVEBLOCKS_DEV_SERVER_IMAGE: string = 'example/dev-server@sha256:abc';\n",
  );
  // The script's other programs, by link, so a stress-ng this machine has isn't found.
  for (const program of ['cat', 'dirname', 'env', 'ln', 'node', 'sh', 'touch']) {
    const found = spawnSync('sh', ['-c', `command -v ${program}`], { encoding: 'utf8' });
    symlinkSync(found.stdout.trim(), join(cwd, 'bin', program));
  }
  // A time zone, as a sandbox sets one, which the data service won't start with.
  const env = { ...process.env, PATH: join(cwd, 'bin'), TZ: 'Europe/Zurich' };
  function run() {
    return spawnSync('sh', ['scripts/prepare-sandbox.sh'], { cwd, env, encoding: 'utf8' });
  }
  function calls() {
    return readFileSync(join(cwd, 'calls'), 'utf8');
  }
  return { cwd, run, calls };
}

const quick = '-o Acquire::http::Timeout=10 -o Acquire::https::Timeout=10';
const dataServiceCall =
  'npx --no-install convex dev --once --codegen disable with TZ unset, as anonymous\n';
const aptCalls = `apt-get update -qq ${quick} with the apt configuration
apt-get install -y --no-install-recommends ${quick} stress-ng with the apt configuration
`;

describe.skipIf(process.platform !== 'linux')('sandbox setup', () => {
  it('sets up the dependencies and stress-ng, then pulls the dev server image the end-to-end tests name, once', () => {
    const { run, calls } = fixture();
    expect(run()).toMatchObject({
      status: 0,
      stdout:
        "stress-ng installed.\nLiveblocks' dev server image pulled.\nThe data service is ready.\n",
      stderr: '',
    });
    expect(run()).toMatchObject({
      status: 0,
      stdout:
        "stress-ng is already installed.\nLiveblocks' dev server image is already pulled.\nThe data service is ready.\n",
      stderr: '',
    });
    expect(calls()).toBe(
      `dependencies\n${aptCalls}pull --quiet example/dev-server@sha256:abc\n${dataServiceCall}dependencies\n${dataServiceCall}`,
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
      stdout: 'stress-ng installed.\n',
      stderr: "ERROR: could not pull Liveblocks' dev server image.\n",
    });
    rmSync(join(cwd, 'fail-pull'));
    expect(run()).toMatchObject({
      status: 0,
      stdout:
        "stress-ng is already installed.\nLiveblocks' dev server image pulled.\nThe data service is ready.\n",
      stderr: '',
    });
  });

  it('fails when the data service cannot be run, and runs it on the next run', () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'fail-data-service'), '');
    expect(run()).toMatchObject({
      status: 1,
      stdout: "stress-ng installed.\nLiveblocks' dev server image pulled.\n",
      stderr: 'what the CLI said\nERROR: could not run the data service.\n',
    });
    rmSync(join(cwd, 'fail-data-service'));
    expect(run()).toMatchObject({
      status: 0,
      stdout:
        "stress-ng is already installed.\nLiveblocks' dev server image is already pulled.\nThe data service is ready.\n",
      stderr: '',
    });
  });

  it('goes on without stress-ng when it cannot be installed, and installs it on the next run', () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'fail-apt'), '');
    expect(run()).toMatchObject({
      status: 0,
      stdout: "Liveblocks' dev server image pulled.\nThe data service is ready.\n",
      stderr: 'WARNING: could not install stress-ng.\n',
    });
    rmSync(join(cwd, 'fail-apt'));
    expect(run()).toMatchObject({
      status: 0,
      stdout:
        "stress-ng installed.\nLiveblocks' dev server image is already pulled.\nThe data service is ready.\n",
      stderr: '',
    });
  });
});
