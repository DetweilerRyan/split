import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./firewall-request.sh', import.meta.url));

/** Runs the script on a firewall file and Vercel's answer to the GET, both written as given. */
function request(file: string, live: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-firewall-request-'));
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
    conditionGroup: [{ conditions: [{ type: 'path', op: 'eq', value: '/api/example' }] }],
    action: { mitigate: { action } },
  };
}

/** A rule as Vercel answers with it: with an id. */
function liveRule(id: string, action: string) {
  return { ...rule(`Live ${id}`, action), id, valid: true, validationErrors: null };
}

/** Vercel's answer to the GET, holding these rules. */
function liveWith(rules: readonly unknown[]) {
  return JSON.stringify({ active: { firewallEnabled: true, version: 1, rules } });
}

function fileWith(rules: readonly unknown[]) {
  return { firewallEnabled: true, rules };
}

describe.skipIf(process.platform !== 'linux')('the firewall request', () => {
  it("gives the file's rule the id of the live rule it replaces, and changes nothing else", () => {
    const file = fileWith([rule('Limit requests per IP', 'rate_limit')]);
    const result = request(
      JSON.stringify(file),
      liveWith([liveRule('rule_limit_old_abc123', 'rate_limit')]),
    );
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual(
      fileWith([{ ...rule('Limit requests per IP', 'rate_limit'), id: 'rule_limit_old_abc123' }]),
    );
  });

  it('matches rules by action and by place among rules with that action', () => {
    const file = fileWith([
      rule('Deny scanners', 'deny'),
      rule('Limit requests per IP', 'rate_limit'),
      rule('Deny bots', 'deny'),
    ]);
    const live = liveWith([
      liveRule('rule_limit', 'rate_limit'),
      liveRule('rule_deny_1', 'deny'),
      liveRule('rule_deny_2', 'deny'),
    ]);
    const result = request(JSON.stringify(file), live);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual(
      fileWith([
        { ...rule('Deny scanners', 'deny'), id: 'rule_deny_1' },
        { ...rule('Limit requests per IP', 'rate_limit'), id: 'rule_limit' },
        { ...rule('Deny bots', 'deny'), id: 'rule_deny_2' },
      ]),
    );
  });

  it.each([
    ['no live rule with its action', liveWith([liveRule('rule_deny', 'deny')])],
    ['fewer live rules with its action than the file has', liveWith([])],
    ["a 404's error", JSON.stringify({ error: { code: 'not_found', message: 'Not found' } })],
    ['an answer with no rules', JSON.stringify({ active: { firewallEnabled: true } })],
    ['an empty answer', ''],
  ])('sends a rule as the file has it when there is %s', (_case, live) => {
    const file = fileWith([rule('Limit requests per IP', 'rate_limit')]);
    const result = request(JSON.stringify(file), live);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual(file);
  });

  it('keeps an id the file gives a rule', () => {
    const file = fileWith([{ ...rule('Limit requests per IP', 'rate_limit'), id: 'rule_own' }]);
    const result = request(JSON.stringify(file), liveWith([liveRule('rule_live', 'rate_limit')]));
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual(file);
  });

  it('sends a file with no rules as it is', () => {
    const file = { firewallEnabled: false };
    const result = request(JSON.stringify(file), liveWith([liveRule('rule_live', 'rate_limit')]));
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toStrictEqual(file);
  });

  it.each([
    ['is empty', ''],
    ['holds null', 'null'],
    ['holds an array', '[]'],
    ['holds two objects', '{} {}'],
  ])('fails, writing nothing, when the file %s', (_case, file) => {
    const result = request(file, liveWith([]));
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
    ['two objects', '{} {}'],
  ])('fails, writing nothing, when the live answer holds %s', (_case, live) => {
    const file = fileWith([rule('Limit requests per IP', 'rate_limit')]);
    const result = request(JSON.stringify(file), live);
    expect(result.status).toBe(5);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(
      'jq: error (at <unknown>): live.json must be empty or hold one JSON object\n',
    );
  });

  it('fails, writing nothing, when the live answer is not JSON', () => {
    const file = fileWith([rule('Limit requests per IP', 'rate_limit')]);
    const result = request(JSON.stringify(file), '<html>Bad gateway</html>');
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
