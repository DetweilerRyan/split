#!/usr/bin/env node
// Fails when `npm audit` reports a high or critical advisory in the dependencies, dev ones
// included, that allowed-advisories.json doesn't allow, or on that file's entries, by the rules
// docs/engineering/dependencies.md gives. It says which advisories reach what ships, from a second
// audit with `--omit=dev`. It exits 1 for those, and 2 when npm audit gives no report twice, as in
// an outage, so no advisory was checked.
// `npm run audit` runs it from the repository root, and so does the Audit workflow, daily.
// docs/engineering/dependencies.md says when to run it, what to do when it fails, and the allow
// list's format. Why it works this way is in docs/engineering/dependencies.meta.md, under
// "Checking for known advisories"; read that only when changing or questioning the script.
//
// Usage: node scripts/check-advisories.ts [--retry-after <seconds>]
//   --retry-after: how long to wait before asking npm audit again when it gave no report; 0, no
//   wait, by default. The Audit workflow waits 15 seconds.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/** The allow list, from the repository root. */
export const ALLOW_LIST = 'allowed-advisories.json';

/** The most days an allow-list entry may run, from the day it was added to its expiry. */
export const MAX_DAYS = 90;

/** The severities the check fails on. Moderate and low ones are left to the person updating. */
const FAILING: readonly string[] = ['high', 'critical'];

/** One advisory npm audit reports in one package. */
export type Advisory = {
  readonly id: string;
  readonly package: string;
  readonly severity: string;
  readonly title: string;
  readonly url: string;
};

/** An allow-list entry, as docs/engineering/dependencies.md describes it. */
export type Allowed = {
  readonly id: string;
  readonly package: string;
  readonly reason: string;
  readonly added: string;
  readonly expires: string;
};

const GHSA = /^GHSA(-[0-9a-z]{4}){3}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The GHSA id at the end of an advisory's GitHub URL, or '' when it has none. */
function ghsaOf(url: string): string {
  const id = url.split('/').at(-1) ?? '';
  return GHSA.test(id) ? id : '';
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * A string from npm's report, with each control character, newlines included, made a space, so it
 * prints on one line and can't start a line of its own, such as a GitHub Actions `::error::`
 * command.
 */
export function oneLine(value: unknown): string {
  return text(value).replaceAll(/\p{Cc}/gu, ' ');
}

/**
 * The high and critical advisories in `npm audit --json`'s report, one per id and package, sorted.
 * Each package's `via` holds an object for each advisory in the package itself, and a name for
 * each dependency that brings one in; the names are left out, since that package reports its own.
 */
export function advisoriesIn(report: unknown): readonly Advisory[] {
  const vulnerabilities = isRecord(report) ? report.vulnerabilities : undefined;
  if (!isRecord(vulnerabilities)) return [];
  const found = new Map<string, Advisory>();
  for (const entry of Object.values(vulnerabilities)) {
    const via = isRecord(entry) ? entry.via : undefined;
    for (const item of Array.isArray(via) ? via : []) {
      if (!isRecord(item)) continue;
      const url = oneLine(item.url);
      const advisory: Advisory = {
        id: ghsaOf(url) === '' ? url : ghsaOf(url),
        package: oneLine(item.name),
        severity: oneLine(item.severity),
        title: oneLine(item.title),
        url,
      };
      if (FAILING.includes(advisory.severity)) {
        found.set(`${advisory.id} ${advisory.package}`, advisory);
      }
    }
  }
  return [...found.values()].sort((a, b) => {
    const byPackage = a.package.localeCompare(b.package, 'en');
    return byPackage === 0 ? a.id.localeCompare(b.id, 'en') : byPackage;
  });
}

/** Whether `date` is a real calendar date written as YYYY-MM-DD. */
function isDate(date: string): boolean {
  if (!ISO_DATE.test(date)) return false;
  try {
    return Temporal.PlainDate.from(date, { overflow: 'reject' }).toString() === date;
  } catch {
    return false;
  }
}

/** What is wrong with an allow-list entry, at its index, or nothing when it's well formed. */
function entryProblems(entry: unknown, index: number): readonly string[] {
  const where = `${ALLOW_LIST}'s entry ${index + 1}`;
  if (!isRecord(entry)) return [`${where} isn't an object.`];
  const missing = ['id', 'package', 'reason', 'added', 'expires'].filter(
    (field) => text(entry[field]).trim() === '',
  );
  if (missing.length > 0) return [`${where} has no ${missing.join(', ')}.`];
  const id = text(entry.id);
  const added = text(entry.added);
  const expires = text(entry.expires);
  const named = `${where}, ${id} in ${text(entry.package)},`;
  const problems: string[] = [];
  if (!GHSA.test(id))
    problems.push(`${named} has an id that isn't a GHSA id, GHSA-xxxx-xxxx-xxxx.`);
  for (const [key, date] of [
    ['added', added],
    ['expires', expires],
  ] as const) {
    if (!isDate(date)) problems.push(`${named} has an ${key} date that isn't YYYY-MM-DD: ${date}.`);
  }
  if (problems.length > 0) return problems;
  const days = Temporal.PlainDate.from(added).until(expires).days;
  if (days < 1 || days > MAX_DAYS) {
    return [`${named} must expire 1 to ${MAX_DAYS} days after it was added, not ${days}.`];
  }
  return [];
}

/** The allow list's entries, or what is wrong with it. */
export function parseAllowList(
  json: string,
): { readonly entries: readonly Allowed[] } | { readonly errors: readonly string[] } {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    return { errors: [`${ALLOW_LIST} isn't valid JSON: ${String(error)}`] };
  }
  if (!Array.isArray(value)) return { errors: [`${ALLOW_LIST} must hold an array of entries.`] };
  const errors = value.flatMap((entry, index) => entryProblems(entry, index));
  if (errors.length > 0) return { errors };
  return {
    entries: value.filter(isRecord).map((entry) => ({
      id: text(entry.id),
      package: text(entry.package),
      reason: text(entry.reason),
      added: text(entry.added),
      expires: text(entry.expires),
    })),
  };
}

function key(item: { readonly id: string; readonly package: string }): string {
  return `${item.id} ${item.package}`;
}

/** What the check found: what fails it, and the allowed advisories that are still reported. */
export type Findings = { readonly errors: readonly string[]; readonly allowed: readonly string[] };

/**
 * Checks the advisories against the allow list on `today`, a YYYY-MM-DD date in UTC. `shipping`
 * holds the advisories that also reach what ships, from the audit with `--omit=dev`. An entry
 * expires at the start of its `expires` day, and fails when its `added` day is after today, which
 * would let it run past the limit.
 */
export function check(
  advisories: readonly Advisory[],
  shipping: readonly Advisory[],
  entries: readonly Allowed[],
  today: string,
): Findings {
  const ships = new Set(shipping.map(key));
  const allowedKeys = new Set(entries.map(key));
  const reported = new Set(advisories.map(key));
  const unallowed = advisories
    .filter((advisory) => !allowedKeys.has(key(advisory)))
    .map(
      (advisory) =>
        `${advisory.severity} advisory ${advisory.id} in ${advisory.package}, ` +
        `${ships.has(key(advisory)) ? 'which ships' : 'a dev dependency'}: ${advisory.title} ${advisory.url}`,
    );
  const expired = entries
    .filter((entry) => entry.expires <= today)
    .map(
      (entry) =>
        `${ALLOW_LIST}'s entry for ${entry.id} in ${entry.package} expired on ${entry.expires}. ` +
        'Update the package past the advisory, or give the entry a new reason, date and expiry.',
    );
  const future = entries
    .filter((entry) => entry.added > today)
    .map(
      (entry) =>
        `${ALLOW_LIST}'s entry for ${entry.id} in ${entry.package} was added on ${entry.added}, ` +
        `after today, ${today}, in UTC. Give it the day it was really added.`,
    );
  const stale = entries
    .filter((entry) => !reported.has(key(entry)))
    .map(
      (entry) =>
        `${ALLOW_LIST} allows ${entry.id} in ${entry.package}, which npm audit no longer reports ` +
        'as high or critical. Remove the entry.',
    );
  const advice =
    unallowed.length > 0
      ? [
          'Update each package past its advisory, as docs/engineering/dependencies.md says. When ' +
            `that can't be done, or the advisory doesn't apply, ask the owner to allow it in ${ALLOW_LIST}.`,
        ]
      : [];
  return {
    errors: [...unallowed, ...advice, ...future, ...expired, ...stale],
    allowed: entries
      .filter((entry) => entry.added <= today && entry.expires > today && reported.has(key(entry)))
      .map(
        (entry) =>
          `Allowed until ${entry.expires}: ${entry.id} in ${entry.package}. ${entry.reason}`,
      ),
  };
}

/** The registry npm audit asks unless told otherwise, the one that serves npm's advisories. */
export const NPM_REGISTRY = 'https://registry.npmjs.org/';

/**
 * The full audit's flags: every kind of dependency, even when `NODE_ENV=production`, an
 * `npm_config_omit` variable or an `.npmrc` would leave dev ones out.
 */
export const FULL_AUDIT: readonly string[] = [
  '--include=dev',
  '--include=optional',
  '--include=peer',
];

/** The audit of what ships. */
export const SHIPPED_AUDIT: readonly string[] = ['--omit=dev'];

/** What `run` exits with when npm audit gave no report, which no advisory causes. */
export const NO_REPORT = 2;

/**
 * What a run of npm gave. Node leaves `stdout` and `stderr` out when the program couldn't start,
 * such as `npm` on Windows without a shell, and says why in `error`.
 */
type Ran = {
  readonly stdout?: string;
  readonly stderr?: string;
  readonly status: number | null;
  readonly signal: string | null;
  readonly error?: { readonly message: string };
};

/**
 * Runs npm with `args`: the npm that runs this script, under `npm run`, through Node, so it works
 * on Windows, whose `npm` is `npm.cmd`; otherwise `npm` from the PATH, through a shell on Windows.
 */
function npm(args: readonly string[]): Ran {
  const options = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 } as const;
  const cli = process.env.npm_execpath;
  if (cli !== undefined && basename(cli).startsWith('npm')) {
    return spawnSync(process.execPath, [cli, ...args], options);
  }
  return spawnSync('npm', args, { ...options, shell: process.platform === 'win32' });
}

/** What npm printed, or why it couldn't run, for a message. */
function printed(result: Ran): string {
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  const failure = result.error === undefined ? '' : `${result.error.message}\n`;
  const shown = output === '' ? `It exited with ${result.status ?? result.signal}.` : output;
  return `${failure}${shown}`;
}

/**
 * `npm audit --json`'s report, with `args` added, or why there is none. A report holds both
 * `vulnerabilities` and `metadata`; npm audit exits 1 when it finds any advisory, so its status
 * says nothing on its own.
 */
function audit(args: readonly string[]): { readonly report: unknown } | { readonly error: string } {
  const result = npm(['audit', '--json', ...args]);
  try {
    const report: unknown = JSON.parse(result.stdout ?? '');
    if (isRecord(report) && isRecord(report.vulnerabilities) && isRecord(report.metadata)) {
      return { report };
    }
  } catch {
    // Not JSON: reported below with what npm printed.
  }
  return {
    error: `${['npm audit --json', ...args].join(' ')} gave no report:\n${printed(result)}`,
  };
}

/** Blocks for `seconds`, which the script can afford: it does nothing else meanwhile. */
function wait(seconds: number): void {
  if (seconds > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);
}

/**
 * The audit's report, asking again once, after `retryAfter` seconds, when the first try gave none,
 * such as in an outage.
 */
function auditTwice(
  args: readonly string[],
  retryAfter: number,
): { readonly report: unknown } | { readonly error: string } {
  const first = audit(args);
  if (!('error' in first)) return first;
  wait(retryAfter);
  return audit(args);
}

/** The seconds to wait before a retry, from the script's arguments, or what is wrong with them. */
export function parseArgs(
  args: readonly string[],
): { readonly retryAfter: number } | { readonly error: string } {
  if (args.length === 0) return { retryAfter: 0 };
  const [flag, value = ''] = args;
  const seconds = Number(value);
  if (flag !== '--retry-after' || args.length !== 2 || !/^\d+$/.test(value) || seconds > 300) {
    return {
      error:
        `Unexpected arguments: ${args.join(' ')}. ` +
        'Usage: node scripts/check-advisories.ts [--retry-after <seconds, 0 to 300>]',
    };
  }
  return { retryAfter: seconds };
}

/** A registry's address without its trailing slashes, which npm accepts either way. */
function withoutSlash(registry: string): string {
  return registry.replace(/\/+$/, '');
}

/** A warning when npm asks a registry other than npm's, which may not serve its advisories. */
function registryWarning(): readonly string[] {
  const registry = npm(['config', 'get', 'registry']).stdout?.trim() ?? '';
  return withoutSlash(registry) === withoutSlash(NPM_REGISTRY)
    ? []
    : [
        `Warning: npm's registry is ${registry === '' ? 'unknown' : registry}, not ${NPM_REGISTRY}. ` +
          "A registry that doesn't serve npm's advisories answers as if there were none.",
      ];
}

function run(args: readonly string[]): number {
  const parsed = parseArgs(args);
  if ('error' in parsed) {
    console.error(parsed.error);
    return 1;
  }
  const path = join(process.cwd(), ALLOW_LIST);
  if (!existsSync(path)) {
    console.error(`${ALLOW_LIST} is missing. It holds an array, [] when nothing is allowed.`);
    return 1;
  }
  const allowList = parseAllowList(readFileSync(path, 'utf8'));
  if ('errors' in allowList) {
    for (const error of allowList.errors) console.error(error);
    return 1;
  }
  for (const warning of registryWarning()) console.error(warning);
  const all = auditTwice(FULL_AUDIT, parsed.retryAfter);
  const shipped = 'error' in all ? all : auditTwice(SHIPPED_AUDIT, parsed.retryAfter);
  if ('error' in all || 'error' in shipped) {
    console.error(
      'No advisory was checked: npm audit gave no report, twice. This is npm or the registry ' +
        'failing, not an advisory. Run it again later.',
    );
    console.error('error' in all ? all.error : 'error' in shipped ? shipped.error : '');
    return NO_REPORT;
  }
  const { errors, allowed } = check(
    advisoriesIn(all.report),
    advisoriesIn(shipped.report),
    allowList.entries,
    // Expiry is by the UTC date, the same on every machine and in CI.
    Temporal.Now.plainDateISO('UTC').toString(),
  );
  for (const line of allowed) console.log(line);
  for (const error of errors) console.error(error);
  if (errors.length > 0) return 1;
  console.log(`npm audit reports no high or critical advisory that ${ALLOW_LIST} doesn't allow.`);
  return 0;
}

if (import.meta.main) process.exitCode = run(process.argv.slice(2));
