import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./prepare-dependencies.sh', import.meta.url));
const runCommand = promisify(execFile);

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-setup-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'bin'));
  writeFileSync(join(cwd, 'package.json'), '{}');
  writeFileSync(join(cwd, 'package-lock.json'), '{}');
  writeFileSync(
    join(cwd, 'bin/npm'),
    `#!/bin/sh
if [ "$1" = "--version" ]; then echo 1.0; exit 0; fi
echo install >> installs
if [ -f fail-install ]; then exit 1; fi
sleep 0.1
mkdir -p node_modules
`,
    { mode: 0o755 },
  );
  // Playwright's CLI: records each call and, for an install, leaves a fake headless shell and a
  // fake WebKit where Playwright would put them. An install-deps for a browser records the apt
  // configuration it's given in apt-config, fails while fail-deps-<browser> exists, and otherwise
  // installs what missing-libs-<browser> lists.
  writeFileSync(
    join(cwd, 'bin/npx'),
    `#!/bin/sh
echo "$*" >> browser-calls
if [ "$3" = "install" ]; then
  shell="$PLAYWRIGHT_BROWSERS_PATH/chromium_headless_shell-1/chrome-headless-shell-linux64"
  mkdir -p "$shell"
  touch "$shell/chrome-headless-shell"
  webkit="$PLAYWRIGHT_BROWSERS_PATH/webkit-1/minibrowser-wpe"
  mkdir -p "$webkit/bin" "$webkit/lib"
  touch "$webkit/bin/MiniBrowser" "$webkit/lib/libWPEWebKit-2.0.so.1"
fi
if [ "$3" = "install-deps" ] && [ -n "\${APT_CONFIG:-}" ]; then cat "$APT_CONFIG" >> apt-config; fi
if [ "$3" = "install-deps" ] && [ -f "fail-deps-$4" ]; then exit 1; fi
if [ "$3" = "install-deps" ]; then rm -f "missing-libs-$4"; fi
exit 0
`,
    { mode: 0o755 },
  );
  // ldd reports each library listed in missing-libs-chromium as not found in Chromium's files, and
  // each in missing-libs-webkit in WebKit's.
  writeFileSync(
    join(cwd, 'bin/ldd'),
    `#!/bin/sh
case "$1" in *webkit*) missing=missing-libs-webkit ;; *) missing=missing-libs-chromium ;; esac
if [ -f "$missing" ]; then sed 's/.*/\t& => not found/' "$missing"; fi
echo "\tlibc.so.6 => /lib/libc.so.6"
`,
    { mode: 0o755 },
  );
  // apt: apt-cache lists the versions in served/<package>, newest first, as apt's sources serve
  // them, then each in source/<package> as a source package's; dpkg-query gives the version in
  // installed/<package>; apt-get records each call.
  mkdirSync(join(cwd, 'served'));
  mkdirSync(join(cwd, 'installed'));
  mkdirSync(join(cwd, 'source'));
  writeFileSync(
    join(cwd, 'bin/apt-cache'),
    `#!/bin/sh
[ -f "served/$2" ] && sed "s/.*/ $2 | & | http:\\/\\/example trixie\\/main amd64 Packages/" "served/$2"
[ -f "source/$2" ] && sed "s/.*/ $2 | & | http:\\/\\/example trixie\\/main Sources/" "source/$2"
exit 0
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(cwd, 'bin/dpkg-query'),
    `#!/bin/sh
for package; do :; done
[ -f "installed/$package" ] || exit 1
tr -d '\n' < "installed/$package"
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(cwd, 'bin/apt-get'),
    '#!/bin/sh\necho "$*" >> apt-calls\necho "apt-get $1" >> browser-calls\n',
    { mode: 0o755 },
  );
  writeFileSync(join(cwd, 'bin/ldconfig'), '#!/bin/sh\necho ldconfig >> browser-calls\n', {
    mode: 0o755,
  });
  writeFileSync(join(cwd, 'bin/sudo'), '#!/bin/sh\n[ "$1" = "-n" ] && shift\nexec "$@"\n', {
    mode: 0o755,
  });
  // The launch check fails while fail-launch exists.
  mkdirSync(join(cwd, 'scripts'));
  writeFileSync(
    join(cwd, 'scripts/check-browser.ts'),
    `import { existsSync } from 'node:fs';
if (existsSync('fail-launch')) { console.error('browser did not launch'); process.exit(1); }
console.log('Headless Chromium launched and rendered a page.');
`,
  );
  execFileSync('git', ['init', '--quiet'], { cwd });
  const env = {
    ...process.env,
    PATH: `${join(cwd, 'bin')}:${process.env.PATH}`,
    PLAYWRIGHT_BROWSERS_PATH: join(cwd, 'browsers'),
  };
  function run() {
    return spawnSync('sh', [script], { cwd, env, encoding: 'utf8' });
  }
  function runAsync() {
    return runCommand('sh', [script], { cwd, env });
  }
  return { cwd, run, runAsync };
}

describe.skipIf(process.platform !== 'linux')('sandbox dependency setup', () => {
  it('reuses an installation until the lockfile changes', () => {
    const { cwd, run } = fixture();
    expect(run().status).toBe(0);
    expect(run().stdout).toContain('already installed');
    expect(readFileSync(join(cwd, 'installs'), 'utf8')).toBe('install\n');
    writeFileSync(join(cwd, 'package-lock.json'), '{"changed":true}');
    expect(run().status).toBe(0);
    expect(readFileSync(join(cwd, 'installs'), 'utf8')).toBe('install\ninstall\n');
  });

  it('does not mark a failed install as ready and can retry', () => {
    const { cwd, run } = fixture();
    expect(run().status).toBe(0);
    writeFileSync(join(cwd, 'package-lock.json'), '{"changed":true}');
    writeFileSync(join(cwd, 'fail-install'), '');
    expect(run().status).not.toBe(0);
    rmSync(join(cwd, 'fail-install'));
    writeFileSync(join(cwd, 'package-lock.json'), '{}');
    expect(run().status).toBe(0);
    expect(readFileSync(join(cwd, 'installs'), 'utf8')).toBe('install\ninstall\ninstall\n');
  });

  it('installs the browser on every run, even when dependencies are already installed', () => {
    const { cwd, run } = fixture();
    expect(run().status).toBe(0);
    const second = run();
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('already installed');
    expect(readFileSync(join(cwd, 'installs'), 'utf8')).toBe('install\n');
    expect(readFileSync(join(cwd, 'browser-calls'), 'utf8')).toBe(
      '--no-install playwright install --only-shell chromium webkit\n'.repeat(2),
    );
    expect(second.stdout).toContain('Headless Chromium and WebKit are already installed.');
    expect(second.stdout).toContain("Chromium's system libraries are already installed.");
    expect(second.stdout).toContain("WebKit's system libraries are already installed.");
    expect(second.stdout).toContain('Headless Chromium launched and rendered a page.');
  });

  it("installs the browser's system libraries only while some are missing", () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'missing-libs-chromium'), 'libglib-2.0.so.0\n');
    expect(run().status).toBe(0);
    expect(run().status).toBe(0);
    const calls = readFileSync(join(cwd, 'browser-calls'), 'utf8').split('\n');
    expect(calls.filter((call) => call.includes('install-deps'))).toEqual([
      '--no-install playwright install-deps chromium',
    ]);
  });

  it('carries on to the launch check when the library install fails, and names what is missing', () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'missing-libs-chromium'), 'libglib-2.0.so.0\n');
    writeFileSync(join(cwd, 'fail-deps-chromium'), '');
    writeFileSync(join(cwd, 'fail-launch'), '');
    const result = run();
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain('WARNING');
    expect(result.stdout + result.stderr).toContain('libglib-2.0.so.0');
    expect(result.stdout + result.stderr).toContain('browser did not launch');
  });

  it("installs WebKit's system libraries only while some are missing", () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'missing-libs-webkit'), 'libgstreamer-1.0.so.0\n');
    expect(run().status).toBe(0);
    expect(run().status).toBe(0);
    const calls = readFileSync(join(cwd, 'browser-calls'), 'utf8').split('\n');
    expect(calls.filter((call) => call.includes('install-deps'))).toEqual([
      '--no-install playwright install-deps webkit',
    ]);
  });

  it("replaces the image's own builds with the served ones before installing WebKit's libraries", () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'missing-libs-webkit'), 'libgstreamer-1.0.so.0\n');
    writeFileSync(join(cwd, 'served/libcairo2'), '1.18.4-1+deb13u0+dhi0\n1.18.4-1+b1\n');
    writeFileSync(join(cwd, 'installed/libcairo2'), '1.18.4-1+dhi0\n');
    // The image's build's source package is listed, but no binary package of it is served.
    writeFileSync(join(cwd, 'source/libcairo2'), '1.18.4-1+dhi0\n');
    writeFileSync(join(cwd, 'served/libegl1'), '1.7.0-1+deb13u0+dhi1\n');
    const result = run();
    expect(result.status).toBe(0);
    expect(readFileSync(join(cwd, 'apt-calls'), 'utf8')).toBe(
      'update -qq\ninstall -y --allow-downgrades --no-install-recommends libcairo2=1.18.4-1+deb13u0+dhi0 libegl1=1.7.0-1+deb13u0+dhi1\n' +
        'install -y --no-install-recommends libbacktrace0\n',
    );
    const calls = readFileSync(join(cwd, 'browser-calls'), 'utf8').split('\n');
    expect(calls.slice(1, 6)).toEqual([
      'apt-get update',
      'apt-get install',
      '--no-install playwright install-deps webkit',
      'apt-get install',
      'ldconfig',
    ]);
  });

  it("keeps the machine's own config files when WebKit's libraries replace a package", () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'missing-libs-webkit'), 'libgstreamer-1.0.so.0\n');
    expect(run().status).toBe(0);
    expect(readFileSync(join(cwd, 'apt-config'), 'utf8')).toBe(
      'Dpkg::Options { "--force-confdef"; "--force-confold"; };\n',
    );
  });

  it('leaves every build alone when each installed one is served', () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'missing-libs-webkit'), 'libgstreamer-1.0.so.0\n');
    writeFileSync(join(cwd, 'served/libcairo2'), '1.18.4-1+deb13u0+dhi0\n1.18.4-1+b1\n');
    writeFileSync(join(cwd, 'installed/libcairo2'), '1.18.4-1+b1\n');
    expect(run().status).toBe(0);
    expect(readFileSync(join(cwd, 'apt-calls'), 'utf8')).toBe(
      'install -y --no-install-recommends libbacktrace0\n',
    );
  });

  it("names the WebKit libraries still missing when WebKit's install fails", () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'missing-libs-webkit'), 'libgstreamer-1.0.so.0\n');
    writeFileSync(join(cwd, 'fail-deps-webkit'), '');
    writeFileSync(join(cwd, 'fail-launch'), '');
    const result = run();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("WARNING: could not install WebKit's system libraries.");
    expect(result.stdout).toContain('WebKit is missing these system libraries:');
    expect(result.stdout).toContain('libgstreamer-1.0.so.0');
  });

  it('fails when the browser does not launch', () => {
    const { cwd, run } = fixture();
    writeFileSync(join(cwd, 'fail-launch'), '');
    expect(run().status).not.toBe(0);
    rmSync(join(cwd, 'fail-launch'));
    expect(run().status).toBe(0);
  });

  it('serializes concurrent setup attempts', async () => {
    const { cwd, runAsync } = fixture();
    await Promise.all([runAsync(), runAsync()]);
    expect(readFileSync(join(cwd, 'installs'), 'utf8')).toBe('install\n');
  });
});
