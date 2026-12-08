import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./firewall-patch.sh', import.meta.url));

/** Runs the script on a firewall file and Vercel's answer to the GET, both written as given. */
function patch(file: string, live: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-firewall-patch-'));
  try {
    writeFileSync(join(cwd, 'firewall.json'), file);
    writeFileSync(join(cwd, 'live.json'), live);
    return spawnSync('sh', [script, 'firewall.json', 'live.json'], { cwd, encoding: 'utf8' });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

/** A rule with the given action, as the file holds it. */
function rule(name: string, action: string) {
  return {
    name,
    active: true,
    conditionGroup: [
      { conditions: [{ type: 'path', op: 'inc', value: ['/api/two', '/api/one'] }] },
    ],
    action: { mitigate: { action } },
  };
}

/** A rule as Vercel answers with it: with an id. */
function liveRule(id: string, action: string) {
  return { ...rule(`Live ${id}`, action), id, valid: true, validationErrors: null };
}

/** Vercel's answer to the GET, holding these rules. */
function liveWith(rules: unknown) {
  return JSON.stringify({ active: { firewallEnabled: true, version: 1, rules } });
}

function fileWith(rules: unknown) {
  return JSON.stringify({ firewallEnabled: true, rules });
}

describe.skipIf(process.platform !== 'linux')('the firewall PATCH', () => {
  it("updates the live rate limit rule to the file's, under the live rule's id", () => {
    const result = patch(
      fileWith([rule('Limit requests per IP', 'rate_limit')]),
      liveWith([liveRule('rule_limit_old_abc123', 'rate_limit')]),
    );
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual({
      action: 'rules.update',
      id: 'rule_limit_old_abc123',
      value: rule('Limit requests per IP', 'rate_limit'),
    });
  });

  it('leaves out an id the file gives the rule', () => {
    const result = patch(
      fileWith([{ ...rule('Limit requests per IP', 'rate_limit'), id: 'rule_own' }]),
      liveWith([liveRule('rule_live', 'rate_limit')]),
    );
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual({
      action: 'rules.update',
      id: 'rule_live',
      value: rule('Limit requests per IP', 'rate_limit'),
    });
  });

  it('pairs the first rate limit rule of each, past rules with other actions', () => {
    const file = fileWith([
      rule('Deny scanners', 'deny'),
      rule('Limit requests per IP', 'rate_limit'),
      rule('Limit again', 'rate_limit'),
    ]);
    const live = liveWith([
      liveRule('rule_deny', 'deny'),
      liveRule('rule_log', 'log'),
      liveRule('rule_limit_1', 'rate_limit'),
      liveRule('rule_limit_2', 'rate_limit'),
    ]);
    const result = patch(file, live);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual({
      action: 'rules.update',
      id: 'rule_limit_1',
      value: rule('Limit requests per IP', 'rate_limit'),
    });
  });

  // Found by a soak run on #280.
  it("takes the rate limit rule's id when a rule with another action has the same id", () => {
    const limit = { name: '', action: { mitigate: { action: 'rate_limit' } } };
    const result = patch(
      fileWith([limit]),
      liveWith([
        { id: 'live_E', name: '', action: { mitigate: { action: 'log' } } },
        { id: 'live_E', ...limit },
      ]),
    );
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual({
      action: 'rules.update',
      id: 'live_E',
      value: limit,
    });
  });

  it.each([
    ['no live rule with that action', liveWith([liveRule('rule_deny', 'deny')])],
    ['no live rules', liveWith([])],
    ['live rules that are not a list', liveWith({ a: liveRule('rule_limit', 'rate_limit') })],
    ["a 404's error", JSON.stringify({ error: { code: 'not_found', message: 'Not found' } })],
    ['an answer with no rules', JSON.stringify({ active: { firewallEnabled: true } })],
    ['an answer with no configuration', JSON.stringify({ active: null })],
    ['an empty answer', ''],
  ])('writes nothing for a file rate limit rule when there is %s', (_case, live) => {
    const result = patch(fileWith([rule('Limit requests per IP', 'rate_limit')]), live);
    expect(result).toMatchObject({ status: 0, stdout: '', stderr: '' });
  });

  it.each([
    ['holds only rules with other actions', fileWith([rule('Deny scanners', 'deny')])],
    ['has no rules', JSON.stringify({ firewallEnabled: true })],
    ['holds rules that are not a list', fileWith({ a: rule('Limit', 'rate_limit') })],
  ])('writes nothing when the file %s', (_case, file) => {
    const result = patch(file, liveWith([liveRule('rule_limit', 'rate_limit')]));
    expect(result).toMatchObject({ status: 0, stdout: '', stderr: '' });
  });

  it.each([
    ['is empty', ''],
    ['holds null', 'null'],
    ['holds an array', '[]'],
    ['holds two objects', '{} {}'],
  ])('fails, writing nothing, when the file %s', (_case, file) => {
    const result = patch(file, liveWith([liveRule('rule_limit', 'rate_limit')]));
    expect(result.status).toBe(5);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(
      'jq: error (at <unknown>): firewall.json must hold one JSON object\n',
    );
  });

  it.each([
    ['an array', '[]'],
    ['a string', '"x"'],
    ['null', 'null'],
    ['two objects', `${liveWith([liveRule('rule_limit', 'rate_limit')])} {}`],
  ])('fails, writing nothing, when the live answer holds %s', (_case, live) => {
    const result = patch(fileWith([rule('Limit requests per IP', 'rate_limit')]), live);
    expect(result.status).toBe(5);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(
      'jq: error (at <unknown>): live.json must be empty or hold one JSON object\n',
    );
  });

  it('fails, writing nothing, when the live answer is not JSON', () => {
    const result = patch(
      fileWith([rule('Limit requests per IP', 'rate_limit')]),
      '<html>Bad gateway</html>',
    );
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^jq: Bad JSON in --slurpfile live live\.json: .+\n$/);
  });

  it.each([
    [[], /^\S+: \d+: 1: Name the firewall file, such as vercel\/firewall\.json\n$/],
    [
      ['firewall.json'],
      /^\S+: \d+: 2: Name the file holding the response Vercel gave to the GET\n$/,
    ],
  ])('names the file it needs when given %j', (args, message) => {
    const result = spawnSync('sh', [script, ...args], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(message);
  });
});
