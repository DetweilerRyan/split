import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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
const metadata = { vulnerabilities: { high: 0, critical: 0, total: 0 } };
const withWs = JSON.stringify({
  auditReportVersion: 2,
  vulnerabilities: { ws: { name: 'ws', via: [wsAdvisory] } },
  metadata,
});
const clean = JSON.stringify({ auditReportVersion: 2, vulnerabilities: {}, metadata });

const passed =
  "npm audit reports no high or critical advisory that allowed-advisories.json doesn't allow.\n";
const noReport =
  'No advisory was checked: npm audit gave no report, twice. This is npm or the registry ' +
  'failing, not an advisory. Run it again later.\n';
const fullAudit = ['audit', '--json', '--include=dev', '--include=optional', '--include=peer'];
const shippedAudit = ['audit', '--json', '--omit=dev'];
const registry = ['config', 'get', 'registry'];

/**
 * A fake npm CLI. It logs each call's arguments to calls.log, and answers from files in its
 * working directory: `config get registry` with registry.txt, the full audit with all.json and
 * the shipped one (`--omit=dev`) with shipped.json. It refuses a full audit without
 * `--include=dev`, and fails an audit as many times as fail-all.txt or fail-shipped.txt says, as
 * npm does when the registry can't be reached. An audit exits 1, as npm audit does when it finds
 * an advisory.
 */
const fakeCli = `
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync('calls.log', JSON.stringify(args) + '\\n');
const read = (file, fallback) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : fallback);
if (args.join(' ') === 'config get registry') {
  process.stdout.write(read('registry.txt', 'https://registry.npmjs.org/') + '\\n');
  process.exit(0);
}
if (args[0] !== 'audit' || args[1] !== '--json') {
  process.stderr.write('unexpected: ' + args.join(' ') + '\\n');
  process.exit(3);
}
const kind = args.includes('--omit=dev') ? 'shipped' : 'all';
if (kind === 'all' && !args.includes('--include=dev')) {
  process.stderr.write('the full audit left out --include=dev\\n');
  process.exit(3);
}
const failures = Number(read('fail-' + kind + '.txt', '0'));
if (failures > 0) {
  fs.writeFileSync('fail-' + kind + '.txt', String(failures - 1));
  process.stderr.write('npm error code ETIMEDOUT\\n');
  process.exit(1);
}
process.stdout.write(read(kind + '.json', ''));
process.exit(1);
`;

type Project = {
  /** allowed-advisories.json, or no file when undefined. */
  readonly allowList: string | undefined;
  readonly all?: string;
  readonly shipped?: string;
  readonly registry?: string;
  /** How many times each audit fails before it answers. */
  readonly failAll?: number;
  readonly failShipped?: number;
  /**
   * How the script finds npm: through `npm_execpath`, as under `npm run`; through an `npm` on the
   * PATH; or with no npm at all.
   */
  readonly npm?: 'execpath' | 'path' | 'none';
  /** The script's arguments. */
  readonly args?: readonly string[];
};

/**
 * Runs the script in a throwaway project, with the fake npm CLI. No request reaches the
 * registry. Returns what it printed and the arguments of each npm call, in order.
 */
function run(project: Project) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-advisories-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  const bin = join(cwd, 'bin');
  mkdirSync(bin);
  const cli = join(bin, 'npm-cli.cjs');
  writeFileSync(cli, fakeCli);
  writeFileSync(join(bin, 'npm'), `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`);
  chmodSync(join(bin, 'npm'), 0o755);
  const files: Readonly<Record<string, string | undefined>> = {
    'allowed-advisories.json': project.allowList,
    'all.json': project.all ?? clean,
    'shipped.json': project.shipped ?? clean,
    'registry.txt': project.registry,
    'fail-all.txt': project.failAll === undefined ? undefined : String(project.failAll),
    'fail-shipped.txt': project.failShipped === undefined ? undefined : String(project.failShipped),
  };
  for (const [name, content] of Object.entries(files)) {
    if (content !== undefined) writeFileSync(join(cwd, name), content);
  }
  const { npm_execpath: _inherited, PATH: path, ...inherited } = process.env;
  const how = project.npm ?? 'execpath';
  const env = {
    ...inherited,
    // With no npm, the PATH is the project folder, which holds none.
    PATH: how === 'path' ? `${bin}${delimiter}${path ?? ''}` : how === 'none' ? cwd : (path ?? ''),
    ...(how === 'execpath' ? { npm_execpath: cli } : {}),
  };
  const result = spawnSync(process.execPath, [script, ...(project.args ?? [])], {
    cwd,
    encoding: 'utf8',
    env,
  });
  const log = join(cwd, 'calls.log');
  const calls = existsSync(log)
    ? readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .map((line): unknown => JSON.parse(line))
    : [];
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, calls };
}

/** A UTC date `days` from today, as YYYY-MM-DD. */
function fromToday(days: number): string {
  return Temporal.Now.plainDateISO('UTC').add({ days }).toString();
}

/** The allow list, with one entry for ws's advisory, from `added` to `expires`. */
function wsEntry(added: string, expires: string): string {
  return JSON.stringify([
    {
      id: 'GHSA-37g9-w4hg-h9qr',
      package: 'ws',
      reason: 'Only the dev tools open a WebSocket.',
      added,
      expires,
    },
  ]);
}

describe('check-advisories', () => {
  it('passes when npm audit reports no high or critical advisory, auditing every kind of dependency, then what ships', () => {
    expect(run({ allowList: '[]\n' })).toEqual({
      status: 0,
      stdout: passed,
      stderr: '',
      calls: [registry, fullAudit, shippedAudit],
    });
  });

  it("fails on an advisory the list doesn't allow, saying it ships when the shipped audit has it", () => {
    expect(run({ allowList: '[]\n', all: withWs, shipped: withWs })).toEqual({
      status: 1,
      stdout: '',
      stderr:
        'high advisory GHSA-37g9-w4hg-h9qr in ws, which ships: ws: memory exhaustion https://github.com/advisories/GHSA-37g9-w4hg-h9qr\n' +
        'Update each package past its advisory, as docs/engineering/dependencies.md says. When ' +
        "that can't be done, or the advisory doesn't apply, ask the owner to allow it in allowed-advisories.json.\n",
      calls: [registry, fullAudit, shippedAudit],
    });
  });

  it('passes an advisory the list allows, and prints the entry', () => {
    const [added, expires] = [fromToday(-10), fromToday(20)];
    expect(run({ allowList: wsEntry(added, expires), all: withWs })).toMatchObject({
      status: 0,
      stdout: `Allowed until ${expires}: GHSA-37g9-w4hg-h9qr in ws. Only the dev tools open a WebSocket.\n${passed}`,
      stderr: '',
    });
  });

  it('fails on an expired entry', () => {
    expect(run({ allowList: wsEntry('2000-01-01', '2000-02-01'), all: withWs })).toMatchObject({
      status: 1,
      stdout: '',
      stderr:
        "allowed-advisories.json's entry for GHSA-37g9-w4hg-h9qr in ws expired on 2000-02-01. " +
        'Update the package past the advisory, or give the entry a new reason, date and expiry.\n',
    });
  });

  it('fails on an entry added after today, which would run past the limit', () => {
    const [added, expires] = [fromToday(1), fromToday(30)];
    expect(run({ allowList: wsEntry(added, expires), all: withWs })).toMatchObject({
      status: 1,
      stdout: '',
      stderr:
        `allowed-advisories.json's entry for GHSA-37g9-w4hg-h9qr in ws was added on ${added}, ` +
        `after today, ${fromToday(0)}, in UTC. Give it the day it was really added.\n`,
    });
  });

  it('fails on a malformed list before running npm', () => {
    expect(run({ allowList: '{}' })).toEqual({
      status: 1,
      stdout: '',
      stderr: 'allowed-advisories.json must hold an array of entries.\n',
      calls: [],
    });
  });

  it('fails when the list is missing', () => {
    expect(run({ allowList: undefined })).toMatchObject({
      status: 1,
      stdout: '',
      stderr:
        'allowed-advisories.json is missing. It holds an array, [] when nothing is allowed.\n',
    });
  });

  it('exits 2, saying no advisory was checked, when the full audit gives no report twice', () => {
    expect(run({ allowList: '[]', failAll: 2 })).toEqual({
      status: 2,
      stdout: '',
      stderr:
        noReport +
        'npm audit --json --include=dev --include=optional --include=peer gave no report:\n' +
        'npm error code ETIMEDOUT\n',
      calls: [registry, fullAudit, fullAudit],
    });
  });

  it('exits 2 when only the audit of what ships gives no report twice', () => {
    expect(run({ allowList: '[]', failShipped: 2 })).toEqual({
      status: 2,
      stdout: '',
      stderr: `${noReport}npm audit --json --omit=dev gave no report:\nnpm error code ETIMEDOUT\n`,
      calls: [registry, fullAudit, shippedAudit, shippedAudit],
    });
  });

  it('treats a report without its metadata as no report', () => {
    const bare = JSON.stringify({ vulnerabilities: {} });
    expect(run({ allowList: '[]', all: bare })).toMatchObject({
      status: 2,
      stderr: `${noReport}npm audit --json --include=dev --include=optional --include=peer gave no report:\n${bare}\n`,
    });
  });

  it('asks again once when an audit gives no report, and passes when the second answers', () => {
    expect(run({ allowList: '[]', failAll: 1, failShipped: 1 })).toEqual({
      status: 0,
      stdout: passed,
      stderr: '',
      calls: [registry, fullAudit, fullAudit, shippedAudit, shippedAudit],
    });
  });

  it("warns when npm's registry isn't npm's own, and still checks", () => {
    expect(run({ allowList: '[]', registry: 'https://mirror.example.com/' })).toMatchObject({
      status: 0,
      stdout: passed,
      stderr:
        "Warning: npm's registry is https://mirror.example.com/, not https://registry.npmjs.org/. " +
        "A registry that doesn't serve npm's advisories answers as if there were none.\n",
    });
  });

  it("doesn't warn about npm's own registry written without its trailing slash", () => {
    expect(run({ allowList: '[]', registry: 'https://registry.npmjs.org' })).toMatchObject({
      status: 0,
      stdout: passed,
      stderr: '',
    });
  });

  it('waits the seconds --retry-after gives before asking again', () => {
    const started = performance.now();
    expect(run({ allowList: '[]', failAll: 1, args: ['--retry-after', '1'] })).toEqual({
      status: 0,
      stdout: passed,
      stderr: '',
      calls: [registry, fullAudit, fullAudit, shippedAudit],
    });
    expect(performance.now() - started).toBeGreaterThanOrEqual(1000);
  });

  it("refuses arguments it doesn't know, before running npm", () => {
    expect(run({ allowList: '[]', args: ['--retry-after', 'soon'] })).toEqual({
      status: 1,
      stdout: '',
      stderr:
        'Unexpected arguments: --retry-after soon. ' +
        'Usage: node scripts/check-advisories.ts [--retry-after <seconds, 0 to 300>]\n',
      calls: [],
    });
  });

  it('runs the npm on the PATH when no npm runs it', () => {
    expect(run({ allowList: '[]', npm: 'path' })).toEqual({
      status: 0,
      stdout: passed,
      stderr: '',
      calls: [registry, fullAudit, shippedAudit],
    });
  });

  it("exits 2 with the reason when npm can't start", () => {
    const result = run({ allowList: '[]', npm: 'none' });
    expect(result.status).toBe(2);
    expect(result.stderr.split('\n').slice(0, 3)).toEqual([
      "Warning: npm's registry is unknown, not https://registry.npmjs.org/. A registry that doesn't serve npm's advisories answers as if there were none.",
      noReport.trim(),
      'npm audit --json --include=dev --include=optional --include=peer gave no report:',
    ]);
    expect(result.stderr).toContain('spawnSync npm ENOENT');
  });
});
