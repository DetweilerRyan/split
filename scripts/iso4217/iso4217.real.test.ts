import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./iso4217.ts', import.meta.url));
const FILE = 'src/domain/money/iso4217.json';
const HISTORIC = 'scripts/iso4217/historic-minor-units.json';

/** List One holding `codes`, each with `minorUnits` minor units, two unless it says. */
function listOne(codes: readonly string[], minorUnits = 2): string {
  const entries = codes.map(
    (code) =>
      `<CcyNtry><CtryNm>X</CtryNm><CcyNm>Name</CcyNm><Ccy>${code}</Ccy><CcyNbr>001</CcyNbr><CcyMnrUnts>${minorUnits}</CcyMnrUnts></CcyNtry>`,
  );
  return `<ISO_4217 Pblshd="2026-09-17"><CcyTbl>${entries.join('')}</CcyTbl></ISO_4217>`;
}

/** List Three holding `codes`. */
function listThree(codes: readonly string[]): string {
  const entries = codes.map((code) => `<HstrcCcyNtry><Ccy>${code}</Ccy></HstrcCcyNtry>`);
  return `<ISO_4217 Pblshd="2026-01-01"><HstrcCcyTbl>${entries.join('')}</HstrcCcyTbl></ISO_4217>`;
}

/** A historic table giving each of `codes` the minor units beside it. */
function historic(codes: Readonly<Record<string, number>>): string {
  const entries = Object.entries(codes).map(([code, minorUnits]) => ({
    code,
    minorUnits,
    source: 'https://example.com/table_a1.xml',
  }));
  return JSON.stringify({ $comment: 'Withdrawn codes.', codes: entries });
}

/**
 * A throwaway project with src/domain/money/, the lists, as files, and a historic table, empty
 * unless `withdrawn` says otherwise.
 */
function project(one: string, three: string, withdrawn: Readonly<Record<string, number>> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-iso4217-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  mkdirSync(join(cwd, 'src/domain/money'), { recursive: true });
  mkdirSync(join(cwd, 'scripts/iso4217'), { recursive: true });
  writeFileSync(join(cwd, 'one.xml'), one);
  writeFileSync(join(cwd, 'three.xml'), three);
  writeFileSync(join(cwd, HISTORIC), historic(withdrawn));
  return cwd;
}

function run(
  cwd: string,
  args: readonly string[],
  env: Readonly<NodeJS.ProcessEnv> = process.env,
  nodeArgs: readonly string[] = [],
) {
  const result = spawnSync(process.execPath, [...nodeArgs, script, ...args], {
    cwd,
    encoding: 'utf8',
    env,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe('iso4217', () => {
  it('writes the file from the two lists, and says which codes it added', () => {
    const cwd = project(listOne(['EUR', 'JPY']), listThree(['DEM']));
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 0,
      stdout: `Wrote ${FILE}.\nAdded: DEM EUR JPY.\nKept, though neither list holds them: none.\nMinor units changed: none.\n`,
      stderr: '',
    });
    expect(readFileSync(join(cwd, FILE), 'utf8')).toContain(
      '"known": [\n    "DEM",\n    "EUR",\n    "JPY"\n  ],\n  "minorUnits": {\n    "DEM": 2,\n    "EUR": 2,\n    "JPY": 2\n  }\n}\n',
    );
  });

  it('says which codes List One now gives other minor units, and writes them', () => {
    const cwd = project(listOne(['EUR', 'JPY']), listThree(['DEM']));
    run(cwd, ['one.xml', 'three.xml']);
    writeFileSync(join(cwd, 'one.xml'), listOne(['EUR', 'JPY'], 0));
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 0,
      stdout: `Wrote ${FILE}.\nAdded: none.\nKept, though neither list holds them: none.\nMinor units changed: EUR 2 to 0, JPY 2 to 0.\n`,
      stderr: '',
    });
    expect(readFileSync(join(cwd, FILE), 'utf8')).toContain(
      '"minorUnits": {\n    "DEM": 2,\n    "EUR": 0,\n    "JPY": 0\n  }\n}\n',
    );
  });

  it("gives a withdrawn code the historic table's minor units", () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM', 'ITL']), { ITL: 0 });
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 0,
      stdout: `Wrote ${FILE}.\nAdded: DEM EUR ITL.\nKept, though neither list holds them: none.\nMinor units changed: none.\n`,
      stderr: '',
    });
    expect(readFileSync(join(cwd, FILE), 'utf8')).toContain(
      '"minorUnits": {\n    "DEM": 2,\n    "EUR": 2,\n    "ITL": 0\n  }\n}\n',
    );
  });

  it('says which codes the historic table gives other minor units than the file did', () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM', 'ITL']));
    run(cwd, ['one.xml', 'three.xml']);
    writeFileSync(join(cwd, HISTORIC), historic({ ITL: 0 }));
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 0,
      stdout: `Wrote ${FILE}.\nAdded: none.\nKept, though neither list holds them: none.\nMinor units changed: ITL 2 to 0.\n`,
      stderr: '',
    });
  });

  it('refuses to run without the historic table, without writing the file', () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM']));
    rmSync(join(cwd, HISTORIC));
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 1,
      stdout: '',
      stderr: `${HISTORIC} is missing. Run this from the repository root.\n`,
    });
    expect(existsSync(join(cwd, FILE))).toBe(false);
  });

  it('keeps a code the file knew after SIX drops it from both lists', () => {
    const cwd = project(listOne(['EUR', 'JPY']), listThree(['DEM']));
    run(cwd, ['one.xml', 'three.xml']);
    writeFileSync(join(cwd, 'three.xml'), listThree(['FRF']));
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 0,
      stdout: `Wrote ${FILE}.\nAdded: FRF.\nKept, though neither list holds them: DEM.\nMinor units changed: none.\n`,
      stderr: '',
    });
  });

  it('refuses one path, without writing the file', () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM']));
    expect(run(cwd, ['one.xml'])).toStrictEqual({
      status: 1,
      stdout: '',
      stderr: 'Pass no arguments, or the paths of List One and List Three, in that order.\n',
    });
  });

  it('refuses three paths, without writing the file', () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM']));
    expect(run(cwd, ['one.xml', 'three.xml', 'one.xml'])).toStrictEqual({
      status: 1,
      stdout: '',
      stderr: 'Pass no arguments, or the paths of List One and List Three, in that order.\n',
    });
  });

  it('refuses a file that is no list, without writing the file', () => {
    const cwd = project('<html>Not found</html>', listThree(['DEM']));
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 1,
      stdout: '',
      stderr: 'List One has no <CcyNtry> entries.\n',
    });
  });

  it("says to download the lists by hand when SIX can't be reached", () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM']));
    // Node's fetch sends every request through this proxy, on a port nothing listens on.
    const unreachable = {
      ...process.env,
      NODE_USE_ENV_PROXY: '1',
      HTTPS_PROXY: 'http://127.0.0.1:9',
      https_proxy: 'http://127.0.0.1:9',
      NO_PROXY: '',
      no_proxy: '',
    };
    expect(run(cwd, [], unreachable)).toStrictEqual({
      status: 1,
      stdout: '',
      stderr:
        '"https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml" couldn\'t be reached: fetch failed. Download it in a browser, then pass both files as arguments.\n',
    });
  });

  it('says to download the lists by hand when SIX answers with an error', () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM']));
    // Replaces fetch, at the network's edge, with one that answers as a server refusing the request.
    const forbidden = join(cwd, 'forbidden.mjs');
    writeFileSync(
      forbidden,
      "globalThis.fetch = async () => new Response('Forbidden', { status: 403 });\n",
    );
    expect(run(cwd, [], process.env, ['--import', forbidden])).toStrictEqual({
      status: 1,
      stdout: '',
      stderr:
        '"https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml" answered "403". Download it in a browser, then pass both files as arguments.\n',
    });
  });
});
