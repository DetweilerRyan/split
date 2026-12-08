import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./firewall-patch.sh', import.meta.url));

/** Runs the script on a firewall file and Vercel's answer to the GET, both written to a temporary folder. */
function patch(file: unknown, live: unknown) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-firewall-patch-'));
  try {
    writeFileSync(join(cwd, 'firewall.json'), JSON.stringify(file));
    writeFileSync(join(cwd, 'live.json'), JSON.stringify(live));
    return spawnSync('sh', [script, 'firewall.json', 'live.json'], { cwd, encoding: 'utf8' });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

type Rule = {
  readonly id?: string;
  readonly name: string;
  readonly action: { readonly mitigate: { readonly action: string } };
};

function isLimit(rule: Rule) {
  return rule.action.mitigate.action === 'rate_limit';
}

describe.skipIf(process.platform !== 'linux')(
  'the firewall PATCH, for any file and live rules',
  () => {
    // Plain objects, as JSON.parse gives back, so the PATCH's value compares equal to the rule.
    const plain = { noNullPrototype: true } as const;
    const action = fc.constantFrom('rate_limit', 'deny', 'log');
    const ruleAction = fc.record({ mitigate: fc.record({ action }, plain) }, plain);
    // A file rule may have an id of its own, never one a live rule has.
    const fileRule = fc.record(
      {
        id: fc.string({ maxLength: 4 }).map((id) => `own_${id}`),
        name: fc.string({ maxLength: 4 }),
        action: ruleAction,
      },
      { ...plain, requiredKeys: ['name', 'action'] },
    );
    const liveRule = fc.record(
      {
        id: fc.string({ minLength: 1, maxLength: 4 }).map((id) => `live_${id}`),
        name: fc.string({ maxLength: 4 }),
        action: ruleAction,
      },
      plain,
    );
    const fileRules = fc.array(fileRule, { maxLength: 4 });
    // Vercel gives each live rule an id of its own.
    function liveRules(minLength: number) {
      return fc.uniqueArray(liveRule, { selector: (rule) => rule.id, minLength, maxLength: 5 });
    }

    it('writes a PATCH exactly when both have a rate limit rule, and else nothing', () => {
      fc.assert(
        fc.property(fileRules, liveRules(0), (file, live) => {
          const result = patch({ rules: file }, { active: { rules: live } });
          expect(result.status).toBe(0);
          expect(result.stderr).toBe('');
          expect(result.stdout === '').toBe(!file.some(isLimit) || !live.some(isLimit));
        }),
      );
    });

    it("updates the earliest live rate limit rule to the file's earliest, less its id", () => {
      const log = { mitigate: { action: 'log' } } as const;
      fc.assert(
        fc.property(fileRules, fileRule, liveRules(1), (before, fileLimit, liveSide) => {
          // Each side ends with a rate limit rule, after any number of rules of every action.
          const limit = { mitigate: { action: 'rate_limit' } };
          const file = [...before, { ...fileLimit, action: limit }];
          const live = [...liveSide.slice(0, -1), { ...liveSide.at(-1)!, action: limit }];
          const result = patch({ rules: file }, { active: { rules: live } });
          expect(result.status).toBe(0);
          // The earliest rate limit rule on each side, found by place, not by id.
          const { id: _id, ...own } = file[file.findIndex(isLimit)]!;
          expect(JSON.parse(result.stdout)).toStrictEqual({
            action: 'rules.update',
            id: live[live.findIndex(isLimit)]!.id,
            value: own,
          });
        }),
        {
          examples: [
            // Found by a soak run on #280.
            [
              [],
              { name: '', action: log },
              [
                { id: 'live_E', name: '', action: log },
                { id: 'live_E', name: '', action: log },
              ],
            ],
          ],
        },
      );
    });
  },
);
