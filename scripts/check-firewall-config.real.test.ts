import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./check-firewall-config.sh', import.meta.url));

/** Runs the check on a firewall file and Vercel's response, both written to a temporary folder. */
function check(file: unknown, response: unknown) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-firewall-'));
  try {
    writeFileSync(join(cwd, 'firewall.json'), JSON.stringify(file));
    writeFileSync(join(cwd, 'applied.json'), JSON.stringify(response));
    return spawnSync('sh', [script, 'firewall.json', 'applied.json'], { cwd, encoding: 'utf8' });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const rule = {
  name: 'Limit requests per IP',
  active: true,
  conditionGroup: [
    {
      conditions: [
        { type: 'path', op: 'eq', value: '/api/example' },
        { type: 'method', op: 'eq', value: 'POST' },
      ],
    },
  ],
  action: {
    mitigate: {
      action: 'rate_limit',
      rateLimit: {
        algo: 'fixed_window',
        window: 60,
        limit: 30,
        keys: ['ip'],
        action: 'rate_limit',
      },
    },
  },
};
const file = { firewallEnabled: true, rules: [rule] };

/** The rule as Vercel answers with it: the file's fields, and the ones Vercel adds. */
const liveRule = {
  ...rule,
  id: 'rule_limit-requests-per-ip_abc123',
  valid: true,
  validationErrors: null,
  conditionGroup: [
    {
      conditions: rule.conditionGroup[0]!.conditions.map((condition) => ({
        ...condition,
        neg: false,
      })),
    },
  ],
};
const live = { firewallEnabled: true, botIdEnabled: false, ips: [], version: 4, rules: [liveRule] };

/** The live rule with no action, as if Vercel had dropped the rate limit. */
const { action: _action, ...withoutAction } = liveRule;

function liveWith(changes: object, ruleChanges: object = {}) {
  return { active: { ...live, ...changes, rules: [{ ...liveRule, ...ruleChanges }] } };
}

describe.skipIf(process.platform !== 'linux')('the firewall check', () => {
  it('passes when every setting in the file is live, ignoring fields Vercel adds, and prints the live rules', () => {
    const result = check(file, liveWith({}));
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual({ firewallEnabled: true, rules: [liveRule] });
  });

  describe('on a rule matching a list of paths', () => {
    // Unsorted, as the real file's list is, so a check that sorts only one side fails.
    const paths = ['/api/two', '/api/one'];
    const method = { type: 'method', op: 'eq', value: 'POST' };

    /** The rule with one condition group: a path that is any of these, and a POST. */
    function matching(base: object, values: readonly string[]) {
      const path = { type: 'path', op: 'inc', value: values };
      return { ...base, conditionGroup: [{ conditions: [path, method] }] };
    }

    const listFile = { firewallEnabled: true, rules: [matching(rule, paths)] };

    /** Vercel's answer, its rule matching these paths. */
    function liveMatching(values: readonly string[]) {
      return { active: { ...live, rules: [matching(liveRule, values)] } };
    }

    it.each([
      ['in order', paths],
      ['in another order', [...paths].reverse()],
    ])('passes when the list is live %s', (_order, values) => {
      const result = check(listFile, liveMatching(values));
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toStrictEqual({
        firewallEnabled: true,
        rules: [matching(liveRule, values)],
      });
    });

    it('passes when a list of paths to leave out is live in another order', () => {
      function leavingOut(base: object, values: readonly string[]) {
        const path = { type: 'path', op: 'ninc', value: values };
        return { ...base, conditionGroup: [{ conditions: [method, path] }] };
      }
      const response = { active: { ...live, rules: [leavingOut(liveRule, [...paths].reverse())] } };
      const result = check({ firewallEnabled: true, rules: [leavingOut(rule, paths)] }, response);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toStrictEqual({
        firewallEnabled: true,
        rules: response.active.rules,
      });
    });

    it.each([
      ['a path dropped', ['/api/one']],
      ['a path added', [...paths, '/api/three']],
      ['a path repeated', [...paths, '/api/one']],
      ['a path changed', ['/api/one', '/api/three']],
    ])('fails with %s, and prints the live configuration', (_change, values) => {
      const response = liveMatching(values);
      const result = check(listFile, response);
      expect(result.status).toBe(1);
      expect(result.stderr).toBe('');
      expect(result.stdout).toBe(
        `The live configuration differs from the file.\nThe live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
      );
    });

    it("compares another op's list in order", () => {
      /** The rule with a POST, then an `eq` path condition whose value is a list. */
      function listUnder(base: object, values: readonly string[]) {
        const path = { type: 'path', op: 'eq', value: values };
        return { ...base, conditionGroup: [{ conditions: [method, path] }] };
      }
      const response = { active: { ...live, rules: [listUnder(liveRule, [...paths].reverse())] } };
      const result = check({ firewallEnabled: true, rules: [listUnder(rule, paths)] }, response);
      expect(result.status).toBe(1);
      expect(result.stderr).toBe('');
      expect(result.stdout).toBe(
        `The live configuration differs from the file.\nThe live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
      );
    });
  });

  it("compares any other list in order, such as a rate limit's keys", () => {
    function withKeys(keys: readonly string[]) {
      const rateLimit = { ...rule.action.mitigate.rateLimit, keys };
      return { mitigate: { ...rule.action.mitigate, rateLimit } };
    }
    const keysFile = {
      firewallEnabled: true,
      rules: [{ ...rule, action: withKeys(['ip', 'ja4']) }],
    };
    const response = liveWith({}, { action: withKeys(['ja4', 'ip']) });
    const result = check(keysFile, response);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(
      `The live configuration differs from the file.\nThe live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
    );
  });

  it.each([
    [
      'a changed limit',
      liveWith(
        {},
        {
          action: {
            mitigate: {
              ...rule.action.mitigate,
              rateLimit: { ...rule.action.mitigate.rateLimit, limit: 60 },
            },
          },
        },
      ),
    ],
    ['the firewall turned off', liveWith({ firewallEnabled: false })],
    ['a missing rule', { active: { ...live, rules: [] } }],
    ['an extra rule', { active: { ...live, rules: [liveRule, liveRule] } }],
    ['a setting Vercel left out', { active: { ...live, rules: [withoutAction] } }],
  ])('fails on %s, and prints the live configuration', (_change, response) => {
    const result = check(file, response);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(
      `The live configuration differs from the file.\nThe live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
    );
  });

  it("fails on a rule Vercel marks invalid, naming it and Vercel's errors", () => {
    const response = liveWith({}, { valid: false, validationErrors: ['Unknown key'] });
    const result = check(file, response);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(
      'Rule "Limit requests per IP" is not in force: valid false, active true, ["Unknown key"]\n' +
        `The live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
    );
  });

  it('fails on an inactive rule, both because it differs from the file and because it is not in force', () => {
    const response = liveWith({}, { active: false });
    const result = check(file, response);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(
      'The live configuration differs from the file.\n' +
        'Rule "Limit requests per IP" is not in force: valid true, active false, null\n' +
        `The live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
    );
  });

  it("fails on a rule Vercel doesn't say is valid", () => {
    const { valid: _valid, ...unvalidated } = liveRule;
    const response = { active: { ...live, rules: [unvalidated] } };
    const result = check(file, response);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(
      'Rule "Limit requests per IP" is not in force: valid null, active true, null\n' +
        `The live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
    );
  });

  it.each([
    [[], /^\S+: \d+: 1: Name the firewall file, such as vercel\/firewall\.json\n$/],
    [
      ['firewall.json'],
      /^\S+: \d+: 2: Name the file holding the response Vercel gave to the PUT or the GET\n$/,
    ],
  ])('names the file it needs when given %j', (args, message) => {
    const result = spawnSync('sh', [script, ...args], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(message);
  });
});
