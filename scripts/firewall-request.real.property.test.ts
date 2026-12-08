import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./firewall-request.sh', import.meta.url));

/** Runs the script on a firewall file and Vercel's answer to the GET, both written to a temporary folder. */
function request(file: unknown, live: unknown) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-firewall-request-'));
  try {
    writeFileSync(join(cwd, 'firewall.json'), JSON.stringify(file));
    writeFileSync(join(cwd, 'live.json'), JSON.stringify(live));
    return spawnSync('sh', [script, 'firewall.json', 'live.json'], { cwd, encoding: 'utf8' });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

/** The request the script writes: the file's settings, with an id on some rules. */
type Sent = {
  readonly firewallEnabled: boolean;
  readonly rules: readonly {
    readonly id?: string;
    readonly name: string;
    readonly active: boolean;
    readonly action: { readonly mitigate: { readonly action: string } };
  }[];
};

describe.skipIf(process.platform !== 'linux')(
  'the firewall request, for any file and live rules',
  () => {
    // Plain objects, as JSON.parse gives back, so the request compares equal to the file.
    const plain = { noNullPrototype: true } as const;
    const action = fc.constantFrom('rate_limit', 'deny', 'log');
    const ruleAction = fc.record({ mitigate: fc.record({ action }, plain) }, plain);
    const fileRule = fc.record(
      { name: fc.string({ maxLength: 4 }), active: fc.boolean(), action: ruleAction },
      plain,
    );
    const liveRule = fc.record(
      {
        id: fc.string({ minLength: 1, maxLength: 4 }),
        name: fc.string({ maxLength: 4 }),
        action: ruleAction,
      },
      plain,
    );
    const file = fc.record(
      { firewallEnabled: fc.boolean(), rules: fc.array(fileRule, { maxLength: 4 }) },
      plain,
    );

    /** How many of the rules have this action. */
    function count(
      rules: readonly { readonly action: { readonly mitigate: { readonly action: string } } }[],
      kind: string,
    ) {
      return rules.filter((rule) => rule.action.mitigate.action === kind).length;
    }

    it("sends the file's rules unchanged but for ids, each from a live rule with the same action", () => {
      fc.assert(
        fc.property(file, fc.array(liveRule, { maxLength: 4 }), (settings, liveRules) => {
          const result = request(settings, { active: { firewallEnabled: true, rules: liveRules } });
          expect(result.status).toBe(0);
          expect(result.stderr).toBe('');
          const sent = JSON.parse(result.stdout) as Sent;
          expect({ ...sent, rules: sent.rules.map(({ id: _id, ...rest }) => rest) }).toStrictEqual(
            settings,
          );
          for (const rule of sent.rules.filter((r) => r.id !== undefined)) {
            expect(
              liveRules.some(
                (live) =>
                  live.id === rule.id &&
                  live.action.mitigate.action === rule.action.mitigate.action,
              ),
            ).toBe(true);
          }
        }),
      );
    });

    it('gives an id to as many rules with each action as the live configuration has to replace', () => {
      fc.assert(
        fc.property(
          file,
          fc.array(liveRule, { maxLength: 4 }),
          action,
          (settings, liveRules, kind) => {
            const result = request(settings, {
              active: { firewallEnabled: true, rules: liveRules },
            });
            expect(result.status).toBe(0);
            const sent = JSON.parse(result.stdout) as Sent;
            expect(
              count(
                sent.rules.filter((rule) => rule.id !== undefined),
                kind,
              ),
            ).toBe(Math.min(count(settings.rules, kind), count(liveRules, kind)));
          },
        ),
      );
    });
  },
);
