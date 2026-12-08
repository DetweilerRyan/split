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

describe.skipIf(process.platform !== 'linux')('the firewall check, for any file', () => {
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
  const nonEmptyConfig = fc.dictionary(key, setting, { minKeys: 1, maxKeys: 4 });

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
        const response = { active: withAddedFields(settings) };
        const result = check(settings, response);
        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        expect(result.stdout).toBe(
          `${JSON.stringify({ firewallEnabled: null, rules: null }, null, 2)}\n`,
        );
      }),
    );
  });

  /** The value without the one at the path: its key or array element dropped. */
  function removedAt(value: unknown, path: Path): unknown {
    const [step, ...rest] = path;
    if (Array.isArray(value)) {
      if (rest.length === 0) return value.filter((_: unknown, i: number) => i !== step);
      return value.map((v: unknown, i: number) => (i === step ? removedAt(v, rest) : v));
    }
    if (!isObject(value)) return value;
    if (rest.length === 0)
      return Object.fromEntries(Object.entries(value).filter(([k]) => k !== step));
    return { ...value, [String(step)]: removedAt(value[String(step)], rest) };
  }

  it('fails for any file with one setting live as a different value, or not live at all', () => {
    fc.assert(
      fc.property(nonEmptyConfig, fc.nat(), fc.boolean(), (settings, pick, remove) => {
        const paths = leaves(settings);
        const path = paths[pick % paths.length]!;
        const live = remove ? removedAt(settings, path) : changedAt(settings, path);
        const response = { active: withAddedFields(live) };
        const result = check(settings, response);
        expect(result.status).toBe(1);
        expect(result.stderr).toBe('');
        expect(result.stdout).toBe(
          'The live configuration differs from the file.\nThe live configuration:\n' +
            `${JSON.stringify(response.active, null, 2)}\n`,
        );
      }),
    );
  });
});

describe.skipIf(process.platform !== 'linux')(
  'the firewall check, for any list a rule matches',
  () => {
    // Unique, so a reversed list always differs from the list. No element is "z", so adding or
    // changing one to "z" always changes the list.
    const element = fc.string({ unit: fc.constantFrom('a', 'b', 'c'), minLength: 1, maxLength: 3 });
    const lists = fc.uniqueArray(element, { minLength: 2, maxLength: 5 }).chain((list) =>
      fc.record({
        list: fc.constant(list),
        reordered: fc.shuffledSubarray(list, { minLength: list.length, maxLength: list.length }),
      }),
    );
    const op = fc.constantFrom('inc', 'ninc');

    /** A file whose one rule matches any of the values, and has its own keys list. */
    function fileWith(kind: string, values: readonly string[], keys: readonly string[]) {
      const condition = { type: 'path', op: kind, value: values };
      return {
        firewallEnabled: true,
        rules: [{ active: true, conditionGroup: [{ conditions: [condition] }], keys }],
      };
    }

    /** Vercel's answer for that file, with the fields Vercel adds. */
    function liveWith(kind: string, values: readonly string[], keys: readonly string[]) {
      const condition = { type: 'path', op: kind, value: values, neg: false };
      const rule = { active: true, conditionGroup: [{ conditions: [condition] }], keys };
      return {
        active: {
          firewallEnabled: true,
          version: 2,
          rules: [{ ...rule, id: 'rule_abc', valid: true, validationErrors: null }],
        },
      };
    }

    /** What the check prints when the answer differs from the file. */
    function differs(response: { readonly active: unknown }) {
      return (
        'The live configuration differs from the file.\nThe live configuration:\n' +
        `${JSON.stringify(response.active, null, 2)}\n`
      );
    }

    it('passes for any `inc` or `ninc` list live in any order', () => {
      fc.assert(
        fc.property(op, lists, (kind, { list, reordered }) => {
          const response = liveWith(kind, reordered, list);
          const result = check(fileWith(kind, list, list), response);
          expect(result.status).toBe(0);
          expect(result.stderr).toBe('');
          expect(JSON.parse(result.stdout)).toStrictEqual({
            firewallEnabled: true,
            rules: response.active.rules,
          });
        }),
      );
    });

    it('fails for any `inc` or `ninc` list live with an element dropped, added or changed', () => {
      fc.assert(
        fc.property(
          op,
          lists,
          fc.constantFrom('dropped', 'added', 'changed'),
          fc.nat(),
          (kind, { list, reordered }, change, pick) => {
            const at = pick % reordered.length;
            const changed = {
              dropped: reordered.filter((_, index) => index !== at),
              added: [...reordered, 'z'],
              changed: reordered.map((value, index) => (index === at ? 'z' : value)),
            }[change];
            const response = liveWith(kind, changed, list);
            const result = check(fileWith(kind, list, list), response);
            expect(result.status).toBe(1);
            expect(result.stderr).toBe('');
            expect(result.stdout).toBe(differs(response));
          },
        ),
      );
    });

    it('fails for any other list live in another order', () => {
      fc.assert(
        fc.property(op, lists, (kind, { list }) => {
          const response = liveWith(kind, list, [...list].reverse());
          const result = check(fileWith(kind, list, list), response);
          expect(result.status).toBe(1);
          expect(result.stderr).toBe('');
          expect(result.stdout).toBe(differs(response));
        }),
      );
    });
  },
);
