import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./check-firewall-config.sh', import.meta.url));

/** Where a value sits inside a JSON value: each key or index on the way to it. */
type Path = readonly (string | number)[];

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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

function liveWith(changes: object, ruleChanges: object = {}) {
  return { active: { ...live, ...changes, rules: [{ ...liveRule, ...ruleChanges }] } };
}

describe.skipIf(process.platform !== 'linux')('the firewall check', () => {
  it('passes when every setting in the file is live, ignoring fields Vercel adds, and prints the live rules', () => {
    const result = check(file, liveWith({}));
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toStrictEqual({ firewallEnabled: true, rules: [liveRule] });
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
  ])('fails on %s, and prints the live configuration', (_change, response) => {
    const result = check(file, response);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe(
      `The live configuration differs from the file.\nThe live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
    );
  });

  it("fails on a rule Vercel marks invalid, naming it and Vercel's errors", () => {
    const response = liveWith({}, { valid: false, validationErrors: ['Unknown key'] });
    const result = check(file, response);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe(
      'Rule "Limit requests per IP" is not in force: valid false, active true, ["Unknown key"]\n' +
        `The live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
    );
  });

  it('fails on an inactive rule, both because it differs from the file and because it is not in force', () => {
    const response = liveWith({}, { active: false });
    const result = check(file, response);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe(
      'The live configuration differs from the file.\n' +
        'Rule "Limit requests per IP" is not in force: valid true, active false, null\n' +
        `The live configuration:\n${JSON.stringify(response.active, null, 2)}\n`,
    );
  });

  it('names both files it needs when one is missing', () => {
    const result = spawnSync('sh', [script, 'firewall.json'], { encoding: 'utf8' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Name the file holding the response Vercel gave to the PUT');
  });

  // Keys are lowercase, so a field added with an uppercase key is never one the file sets. No
  // key spells "rules", so no generated setting is read as a rule.
  const key = fc.string({ unit: fc.constantFrom('a', 'b', 'c'), minLength: 1, maxLength: 3 });
  const setting = fc.letrec<{ readonly value: unknown }>((tie) => ({
    value: fc.oneof(
      { depthSize: 'small', withCrossShrink: true },
      fc.boolean(),
      fc.integer(),
      fc.string({ maxLength: 4 }),
      fc.array(tie('value'), { maxLength: 3 }),
      fc.dictionary(key, tie('value'), { maxKeys: 3 }),
    ),
  })).value;
  const config = fc.dictionary(key, setting, { maxKeys: 4 });

  /** The value with a field Vercel might add in every object, at every depth. */
  function withAddedFields(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((v: unknown) => withAddedFields(v));
    if (!isObject(value)) return value;
    return {
      ...Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withAddedFields(v)])),
      Id: 'added',
    };
  }

  /** The value's children, each with its key or index. */
  function children(value: unknown): readonly (readonly [string | number, unknown])[] {
    if (Array.isArray(value)) return value.map((v: unknown, i: number) => [i, v] as const);
    return isObject(value) ? Object.entries(value) : [];
  }

  /** The paths to every value that holds no other value. */
  function leaves(value: unknown, path: Path = []): readonly Path[] {
    const entries = children(value);
    if (entries.length === 0) return [path];
    return entries.flatMap(([step, v]) => leaves(v, [...path, step]));
  }

  /** The value with the one at the path replaced by something different. */
  function changedAt(value: unknown, path: Path): unknown {
    const [step, ...rest] = path;
    if (step === undefined) return typeof value === 'string' ? `${value}x` : 'changed';
    if (Array.isArray(value)) {
      return value.map((v: unknown, i: number) => (i === step ? changedAt(v, rest) : v));
    }
    if (!isObject(value)) return value;
    return { ...value, [step]: changedAt(value[step], rest) };
  }

  it('passes for any file whose settings are all live, whatever fields Vercel adds', () => {
    fc.assert(
      fc.property(config, (settings) => {
        expect(check(settings, { active: withAddedFields(settings) }).status).toBe(0);
      }),
      { numRuns: 40 },
    );
  });

  it('fails for any file with one setting live as a different value', () => {
    fc.assert(
      fc.property(
        config.filter((settings) => Object.keys(settings).length > 0),
        fc.nat(),
        (settings, pick) => {
          const paths = leaves(settings);
          const path = paths[pick % paths.length]!;
          expect(
            check(settings, { active: withAddedFields(changedAt(settings, path)) }).status,
          ).toBe(1);
        },
      ),
      { numRuns: 40 },
    );
  });
});
