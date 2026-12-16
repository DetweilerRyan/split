import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./check-advisories.ts', import.meta.url));

const wsAdvisory = {
  source: 1_117_001,
  name: 'ws',
  dependency: 'ws',
  title: 'ws: memory exhaustion',
  url: 'https://github.com/advisories/GHSA-37g9-w4hg-h9qr',
  severity: 'high',
  range: '>=8.0.0 <8.23.0',
};
const withWs = {
  auditReportVersion: 2,
  vulnerabilities: { ws: { name: 'ws', via: [wsAdvisory] } },
};
const clean = { auditReportVersion: 2, vulnerabilities: {} };

/** A fake `npm` audit: what it prints with and without `--omit=dev`. */
type FakeAudit = { readonly all: string; readonly shipped: string };

/**
 * Runs the script in a throwaway project holding `allowList` as allowed-advisories.json, or no
 * file when it's undefined, with a fake `npm` first on the PATH, which prints `audit`'s reports
 * and exits 1 as npm audit does when it finds an advisory. No request reaches the registry.
 */
function run(allowList: string | undefined, audit: FakeAudit) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-advisories-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  const bin = join(cwd, 'bin');
  mkdirSync(bin);
  writeFileSync(join(cwd, 'all.json'), audit.all);
  writeFileSync(join(cwd, 'shipped.json'), audit.shipped);
  writeFileSync(
    join(bin, 'npm'),
    '#!/bin/sh\n' +
      '[ "$1 $2" = "audit --json" ] || { echo "unexpected: $*" >&2; exit 2; }\n' +
      'case "$*" in *--omit=dev*) cat shipped.json ;; *) cat all.json ;; esac\n' +
      'exit 1\n',
  );
  chmodSync(join(bin, 'npm'), 0o755);
  if (allowList !== undefined) writeFileSync(join(cwd, 'allowed-advisories.json'), allowList);
  const result = spawnSync(process.execPath, [script], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe('check-advisories', () => {
  it('passes when npm audit reports no high or critical advisory', () => {
    expect(run('[]\n', { all: JSON.stringify(clean), shipped: JSON.stringify(clean) })).toEqual({
      status: 0,
      stdout:
        "npm audit reports no high or critical advisory that allowed-advisories.json doesn't allow.\n",
      stderr: '',
    });
  });

  it("fails on an advisory the list doesn't allow, saying it ships when the shipped audit has it", () => {
    expect(run('[]\n', { all: JSON.stringify(withWs), shipped: JSON.stringify(withWs) })).toEqual({
      status: 1,
      stdout: '',
      stderr:
        'high advisory GHSA-37g9-w4hg-h9qr in ws, which ships: ws: memory exhaustion https://github.com/advisories/GHSA-37g9-w4hg-h9qr\n' +
        'Update each package past its advisory, as docs/engineering/dependencies.md says. When ' +
        "that can't be done, or the advisory doesn't apply, ask the owner to allow it in allowed-advisories.json.\n",
    });
  });

  it('passes an advisory the list allows, and prints the entry', () => {
    const entry = {
      id: 'GHSA-37g9-w4hg-h9qr',
      package: 'ws',
      reason: 'Only the dev tools open a WebSocket.',
      added: '2999-01-01',
      expires: '2999-03-01',
    };
    expect(
      run(JSON.stringify([entry]), { all: JSON.stringify(withWs), shipped: JSON.stringify(clean) }),
    ).toEqual({
      status: 0,
      stdout:
        'Allowed until 2999-03-01: GHSA-37g9-w4hg-h9qr in ws. Only the dev tools open a WebSocket.\n' +
        "npm audit reports no high or critical advisory that allowed-advisories.json doesn't allow.\n",
      stderr: '',
    });
  });

  it('fails on an expired entry', () => {
    const entry = {
      id: 'GHSA-37g9-w4hg-h9qr',
      package: 'ws',
      reason: 'Only the dev tools open a WebSocket.',
      added: '2000-01-01',
      expires: '2000-02-01',
    };
    expect(
      run(JSON.stringify([entry]), { all: JSON.stringify(withWs), shipped: JSON.stringify(clean) }),
    ).toEqual({
      status: 1,
      stdout: '',
      stderr:
        "allowed-advisories.json's entry for GHSA-37g9-w4hg-h9qr in ws expired on 2000-02-01. " +
        'Update the package past the advisory, or give the entry a new reason, date and expiry.\n',
    });
  });

  it('fails on a malformed list before running npm audit', () => {
    expect(run('{}', { all: 'unused', shipped: 'unused' })).toEqual({
      status: 1,
      stdout: '',
      stderr: 'allowed-advisories.json must hold an array of entries.\n',
    });
  });

  it('fails when the list is missing', () => {
    expect(run(undefined, { all: JSON.stringify(clean), shipped: JSON.stringify(clean) })).toEqual({
      status: 1,
      stdout: '',
      stderr:
        'allowed-advisories.json is missing. It holds an array, [] when nothing is allowed.\n',
    });
  });

  it('fails with what npm printed when npm audit gives no report', () => {
    const error = JSON.stringify({
      error: { code: 'ENOLOCK', summary: 'This command requires a lockfile.' },
    });
    expect(run('[]', { all: error, shipped: JSON.stringify(clean) })).toEqual({
      status: 1,
      stdout: '',
      stderr: `npm audit --json gave no report:\n${error}\n`,
    });
  });
});
