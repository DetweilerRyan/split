import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { connect, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./iso4217.ts', import.meta.url));
const MODULE = 'src/domain/money/iso4217.ts';

/** List One holding `codes`, each with two minor units. */
function listOne(codes: readonly string[]): string {
  const entries = codes.map(
    (code) =>
      `<CcyNtry><CtryNm>X</CtryNm><CcyNm>Name</CcyNm><Ccy>${code}</Ccy><CcyNbr>001</CcyNbr><CcyMnrUnts>2</CcyMnrUnts></CcyNtry>`,
  );
  return `<ISO_4217 Pblshd="2026-09-17"><CcyTbl>${entries.join('')}</CcyTbl></ISO_4217>`;
}

/** List Three holding `codes`. */
function listThree(codes: readonly string[]): string {
  const entries = codes.map((code) => `<HstrcCcyNtry><Ccy>${code}</Ccy></HstrcCcyNtry>`);
  return `<ISO_4217 Pblshd="2026-01-01"><HstrcCcyTbl>${entries.join('')}</HstrcCcyTbl></ISO_4217>`;
}

/** A throwaway project with src/domain/money/, and the lists, as files. */
function project(one: string, three: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-iso4217-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  mkdirSync(join(cwd, 'src/domain/money'), { recursive: true });
  writeFileSync(join(cwd, 'one.xml'), one);
  writeFileSync(join(cwd, 'three.xml'), three);
  return cwd;
}

function run(cwd: string, args: readonly string[], env: Readonly<NodeJS.ProcessEnv> = process.env) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', env });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Runs the script while this process stays free to answer it, as a local server must. */
async function runAsync(cwd: string, env: Readonly<NodeJS.ProcessEnv>) {
  const child = spawn(process.execPath, [script], { cwd, env });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
  const status = await new Promise<number | null>((resolve) => child.on('close', resolve));
  return { status, stdout, stderr };
}

/** Listens on a free local port, closing when the test finishes, and gives the port. */
async function listen(server: Readonly<Server>): Promise<number> {
  onTestFinished(() => void server.close());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

/**
 * A proxy that passes each request on to a local HTTPS server answering 403 Forbidden, as an
 * organization's TLS-inspecting proxy does for a host it blocks. Gives the environment that sends
 * the script's requests through it, trusting a certificate made for the test.
 */
async function forbiddingProxy(cwd: string): Promise<NodeJS.ProcessEnv> {
  const key = join(cwd, 'key.pem');
  const cert = join(cwd, 'cert.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-keyout',
      key,
      '-out',
      cert,
      '-subj',
      '/CN=www.six-group.com',
      '-addext',
      'subjectAltName=DNS:www.six-group.com',
    ],
    { stdio: 'ignore' },
  );
  const site = createHttpsServer(
    { key: readFileSync(key), cert: readFileSync(cert) },
    (_, response) => response.writeHead(403).end('Forbidden'),
  );
  const sitePort = await listen(site);
  const proxy = createHttpServer();
  proxy.on('connect', (_, client) => {
    const upstream = connect(sitePort, '127.0.0.1', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.pipe(client).pipe(upstream);
    });
  });
  const url = `http://127.0.0.1:${await listen(proxy)}`;
  return {
    ...process.env,
    NODE_EXTRA_CA_CERTS: cert,
    NODE_USE_ENV_PROXY: '1',
    HTTPS_PROXY: url,
    https_proxy: url,
    NO_PROXY: '',
    no_proxy: '',
  };
}

describe('iso4217', () => {
  it('writes the module from the two lists, and says which codes it added', () => {
    const cwd = project(listOne(['EUR', 'JPY']), listThree(['DEM']));
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 0,
      stdout: `Wrote ${MODULE}.\nAdded: DEM EUR JPY.\nKept, though neither list holds them: none.\n`,
      stderr: '',
    });
    expect(readFileSync(join(cwd, MODULE), 'utf8')).toContain(
      "export const KNOWN_CURRENCIES: readonly string[] = [\n  'DEM',\n  'EUR',\n  'JPY',\n];\n",
    );
  });

  it('keeps a code the module knew after SIX drops it from both lists', () => {
    const cwd = project(listOne(['EUR', 'JPY']), listThree(['DEM']));
    run(cwd, ['one.xml', 'three.xml']);
    writeFileSync(join(cwd, 'three.xml'), listThree(['FRF']));
    expect(run(cwd, ['one.xml', 'three.xml'])).toStrictEqual({
      status: 0,
      stdout: `Wrote ${MODULE}.\nAdded: FRF.\nKept, though neither list holds them: DEM.\n`,
      stderr: '',
    });
  });

  it('refuses one path, without writing the module', () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM']));
    expect(run(cwd, ['one.xml'])).toStrictEqual({
      status: 1,
      stdout: '',
      stderr: 'Pass no arguments, or the paths of List One and List Three, in that order.\n',
    });
  });

  it('refuses three paths, without writing the module', () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM']));
    expect(run(cwd, ['one.xml', 'three.xml', 'one.xml'])).toStrictEqual({
      status: 1,
      stdout: '',
      stderr: 'Pass no arguments, or the paths of List One and List Three, in that order.\n',
    });
  });

  it('refuses a file that is no list, without writing the module', () => {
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
        "https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml couldn't be reached: fetch failed. Download it in a browser, then pass both files as arguments.\n",
    });
  });

  it('says to download the lists by hand when SIX answers with an error', async () => {
    const cwd = project(listOne(['EUR']), listThree(['DEM']));
    expect(await runAsync(cwd, await forbiddingProxy(cwd))).toStrictEqual({
      status: 1,
      stdout: '',
      stderr:
        'https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml answered 403. Download it in a browser, then pass both files as arguments.\n',
    });
  });
});
