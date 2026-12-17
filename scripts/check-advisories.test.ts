import { describe, expect, it } from 'vitest';

import {
  type Advisory,
  type Allowed,
  advisoriesIn,
  check,
  oneLine,
  parseAllowList,
  parseArgs,
} from './check-advisories.ts';

const wsAdvisory = {
  source: 1_117_001,
  name: 'ws',
  dependency: 'ws',
  title: 'ws: memory exhaustion',
  url: 'https://github.com/advisories/GHSA-37g9-w4hg-h9qr',
  severity: 'high',
  range: '>=8.0.0 <8.23.0',
};

/** A report shaped as `npm audit --json` writes it, holding `vulnerabilities`. */
function report(vulnerabilities: Readonly<Record<string, unknown>>) {
  return { auditReportVersion: 2, vulnerabilities, metadata: {} };
}

const ws: Advisory = {
  id: 'GHSA-37g9-w4hg-h9qr',
  package: 'ws',
  severity: 'high',
  title: 'ws: memory exhaustion',
  url: 'https://github.com/advisories/GHSA-37g9-w4hg-h9qr',
};

const crossSpawn: Advisory = {
  id: 'GHSA-ghv9-86vm-4v8m',
  package: 'cross-spawn',
  severity: 'critical',
  title: 'cross-spawn: command injection on Windows',
  url: 'https://github.com/advisories/GHSA-ghv9-86vm-4v8m',
};

const allowWs: Allowed = {
  id: 'GHSA-37g9-w4hg-h9qr',
  package: 'ws',
  reason: 'The app never opens a WebSocket server.',
  added: '2026-12-16',
  expires: '2027-01-16',
};

const advice =
  'Update each package past its advisory, as docs/engineering/dependencies.md says. When ' +
  "that can't be done, or the advisory doesn't apply, ask the owner to allow it in allowed-advisories.json.";

describe('advisoriesIn', () => {
  it('lists each high or critical advisory in a package, by its GHSA id', () => {
    expect(
      advisoriesIn(
        report({
          ws: { name: 'ws', severity: 'high', via: [wsAdvisory] },
          'cross-spawn': {
            name: 'cross-spawn',
            severity: 'critical',
            via: [
              {
                ...wsAdvisory,
                name: 'cross-spawn',
                severity: 'critical',
                title: 'cross-spawn: command injection on Windows',
                url: 'https://github.com/advisories/GHSA-ghv9-86vm-4v8m',
              },
            ],
          },
        }),
      ),
    ).toEqual([crossSpawn, ws]);
  });

  it('leaves out moderate and low advisories, and the names of dependencies that bring one in', () => {
    expect(
      advisoriesIn(
        report({
          qs: {
            name: 'qs',
            severity: 'moderate',
            via: [{ ...wsAdvisory, name: 'qs', severity: 'moderate' }],
          },
          semver: {
            name: 'semver',
            severity: 'low',
            via: [{ ...wsAdvisory, name: 'semver', severity: 'low' }],
          },
          'typed-rest-client': { name: 'typed-rest-client', severity: 'high', via: ['ws'] },
        }),
      ),
    ).toEqual([]);
  });

  it('lists an advisory once when its package reports it twice', () => {
    expect(advisoriesIn(report({ ws: { via: [wsAdvisory, wsAdvisory] } }))).toEqual([ws]);
  });

  it('keeps an advisory whose URL has no GHSA id under its URL', () => {
    const url = 'https://example.com/advisory/1';
    expect(advisoriesIn(report({ ws: { via: [{ ...wsAdvisory, url }] } }))).toEqual([
      { ...ws, id: url, url },
    ]);
  });

  it('puts a title holding a newline on one line, so it starts no workflow command', () => {
    const title = 'ws: memory exhaustion\n::error::not from us\r\tend';
    expect(advisoriesIn(report({ ws: { via: [{ ...wsAdvisory, title }] } }))).toEqual([
      { ...ws, title: 'ws: memory exhaustion ::error::not from us  end' },
    ]);
  });

  it('finds nothing in a report without vulnerabilities', () => {
    expect(advisoriesIn({ error: { code: 'ENOLOCK' } })).toEqual([]);
    expect(advisoriesIn(null)).toEqual([]);
  });
});

describe('parseAllowList', () => {
  it('reads an empty list, and a list of well-formed entries', () => {
    expect(parseAllowList('[]')).toEqual({ entries: [] });
    expect(parseAllowList(JSON.stringify([allowWs]))).toEqual({ entries: [allowWs] });
  });

  it('accepts an entry that expires 90 days after it was added', () => {
    const entry = { ...allowWs, added: '2026-12-16', expires: '2027-03-16' };
    expect(parseAllowList(JSON.stringify([entry]))).toEqual({ entries: [entry] });
  });

  it('refuses an entry that runs more than 90 days, or expires the day it was added or before', () => {
    expect(parseAllowList(JSON.stringify([{ ...allowWs, expires: '2027-03-17' }]))).toEqual({
      errors: [
        "allowed-advisories.json's entry 1, GHSA-37g9-w4hg-h9qr in ws, must expire 1 to 90 days after it was added, not 91.",
      ],
    });
    expect(parseAllowList(JSON.stringify([{ ...allowWs, expires: '2026-12-16' }]))).toEqual({
      errors: [
        "allowed-advisories.json's entry 1, GHSA-37g9-w4hg-h9qr in ws, must expire 1 to 90 days after it was added, not 0.",
      ],
    });
  });

  it('refuses an entry missing a field, or with a blank one, naming each', () => {
    const { reason: _reason, ...noReason } = allowWs;
    expect(parseAllowList(JSON.stringify([allowWs, { ...noReason, package: ' ' }]))).toEqual({
      errors: ["allowed-advisories.json's entry 2 has no package, reason."],
    });
  });

  it("refuses an id that isn't a GHSA id, and dates that aren't real YYYY-MM-DD dates", () => {
    expect(
      parseAllowList(
        JSON.stringify([
          { ...allowWs, id: 'CVE-2026-1234', added: '2026-02-30', expires: '16/01/2027' },
        ]),
      ),
    ).toEqual({
      errors: [
        "allowed-advisories.json's entry 1, CVE-2026-1234 in ws, has an id that isn't a GHSA id, GHSA-xxxx-xxxx-xxxx.",
        "allowed-advisories.json's entry 1, CVE-2026-1234 in ws, has an added date that isn't YYYY-MM-DD: 2026-02-30.",
        "allowed-advisories.json's entry 1, CVE-2026-1234 in ws, has an expires date that isn't YYYY-MM-DD: 16/01/2027.",
      ],
    });
  });

  it("refuses a file that isn't an array of objects, or isn't JSON", () => {
    expect(parseAllowList('{}')).toEqual({
      errors: ['allowed-advisories.json must hold an array of entries.'],
    });
    expect(parseAllowList('["GHSA-37g9-w4hg-h9qr"]')).toEqual({
      errors: ["allowed-advisories.json's entry 1 isn't an object."],
    });
    const result = parseAllowList('[');
    expect('errors' in result && result.errors[0]).toMatch(
      /^allowed-advisories.json isn't valid JSON: SyntaxError: /,
    );
  });
});

describe('check', () => {
  const today = '2026-12-16';

  it('passes when npm audit reports no high or critical advisory', () => {
    expect(check([], [], [], today)).toEqual({ errors: [], allowed: [] });
  });

  it("fails on an advisory the list doesn't allow, saying whether it ships, then advises", () => {
    expect(check([crossSpawn, ws], [ws], [], today)).toEqual({
      errors: [
        'critical advisory GHSA-ghv9-86vm-4v8m in cross-spawn, a dev dependency: cross-spawn: command injection on Windows https://github.com/advisories/GHSA-ghv9-86vm-4v8m',
        'high advisory GHSA-37g9-w4hg-h9qr in ws, which ships: ws: memory exhaustion https://github.com/advisories/GHSA-37g9-w4hg-h9qr',
        advice,
      ],
      allowed: [],
    });
  });

  it('passes an allowed advisory until the day its entry expires, and lists it', () => {
    expect(check([ws], [ws], [allowWs], '2027-01-15')).toEqual({
      errors: [],
      allowed: [
        'Allowed until 2027-01-16: GHSA-37g9-w4hg-h9qr in ws. The app never opens a WebSocket server.',
      ],
    });
  });

  it('fails from the day an entry expires', () => {
    expect(check([ws], [], [allowWs], '2027-01-16')).toEqual({
      errors: [
        "allowed-advisories.json's entry for GHSA-37g9-w4hg-h9qr in ws expired on 2027-01-16. Update the package past the advisory, or give the entry a new reason, date and expiry.",
      ],
      allowed: [],
    });
  });

  it('allows an advisory only in the package its entry names', () => {
    const elsewhere = { ...ws, package: 'ws-fork' };
    expect(check([elsewhere], [], [allowWs], today).errors).toEqual([
      'high advisory GHSA-37g9-w4hg-h9qr in ws-fork, a dev dependency: ws: memory exhaustion https://github.com/advisories/GHSA-37g9-w4hg-h9qr',
      advice,
      'allowed-advisories.json allows GHSA-37g9-w4hg-h9qr in ws, which npm audit no longer reports as high or critical. Remove the entry.',
    ]);
  });

  it('marks as shipping only the advisory the shipped audit has, when one package has two', () => {
    const second: Advisory = { ...ws, id: 'GHSA-aaaa-bbbb-cccc', title: 'ws: another', url: 'u' };
    expect(check([ws, second], [second], [], today).errors).toEqual([
      'high advisory GHSA-37g9-w4hg-h9qr in ws, a dev dependency: ws: memory exhaustion https://github.com/advisories/GHSA-37g9-w4hg-h9qr',
      'high advisory GHSA-aaaa-bbbb-cccc in ws, which ships: ws: another u',
      advice,
    ]);
  });

  it('fails on an entry added after today, and lists it as allowed only from its added day', () => {
    const later = { ...allowWs, added: '2026-12-17', expires: '2027-01-16' };
    expect(check([ws], [], [later], today)).toEqual({
      errors: [
        "allowed-advisories.json's entry for GHSA-37g9-w4hg-h9qr in ws was added on 2026-12-17, after today, 2026-12-16, in UTC. Give it the day it was really added.",
      ],
      allowed: [],
    });
    expect(check([ws], [], [later], '2026-12-17').errors).toEqual([]);
  });

  it('fails on an entry for an advisory npm audit no longer reports', () => {
    expect(check([], [], [allowWs], today)).toEqual({
      errors: [
        'allowed-advisories.json allows GHSA-37g9-w4hg-h9qr in ws, which npm audit no longer reports as high or critical. Remove the entry.',
      ],
      allowed: [],
    });
  });
});

describe('oneLine', () => {
  it('makes each control character a space, and keeps other text', () => {
    expect(oneLine('a\nb\u0000c\u007fd\u0085e é – 🙂')).toBe('a b c d e é – 🙂');
    expect(oneLine(42)).toBe('');
  });
});

describe('parseArgs', () => {
  it('waits no time before a retry by default, or the seconds --retry-after gives', () => {
    expect(parseArgs([])).toEqual({ retryAfter: 0 });
    expect(parseArgs(['--retry-after', '15'])).toEqual({ retryAfter: 15 });
    expect(parseArgs(['--retry-after', '300'])).toEqual({ retryAfter: 300 });
  });

  it.each([
    [['--retry-after']],
    [['--retry-after', '-1']],
    [['--retry-after', '1.5']],
    [['--retry-after', '301']],
    [['--retry-after', '15', 'x']],
    [['--wait', '15']],
  ])('refuses %j', (args) => {
    expect(parseArgs(args)).toEqual({
      error:
        `Unexpected arguments: ${args.join(' ')}. ` +
        'Usage: node scripts/check-advisories.ts [--retry-after <seconds, 0 to 300>]',
    });
  });
});
