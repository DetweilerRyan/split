import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { Plugin } from 'vitest/config';
import { createViteServer } from 'vitest/node';

import { logFailedRequests } from './log-failed-requests';

/**
 * Routes that stall, so a client can give up on them: `/never` never answers, and `/cut` sends its
 * headers and part of its body. Each calls `arrived` once it has the request.
 */
function stalling(arrived: () => void): Plugin {
  return {
    name: 'stalling',
    configureServer(server) {
      server.middlewares.use('/never', () => {
        arrived();
      });
      server.middlewares.use('/cut', (_request, response) => {
        response.writeHead(200, { 'content-type': 'text/javascript' });
        response.write('export const');
        arrived();
      });
    },
  };
}

/** A promise that settles when `arrived` is called, as a stalling route does. */
function arrivalSignal() {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  return {
    arrival: promise,
    arrived: () => {
      resolve(undefined);
    },
  };
}

/** Requests `url`, and closes the connection once the server has the request. */
async function giveUp(url: string, arrival: Promise<undefined>): Promise<void> {
  const sent = request(url);
  sent.on('error', () => undefined);
  sent.end();
  await arrival;
  sent.destroy();
}

/**
 * A real Vite dev server, serving a folder with `ok.ts` in it, that logs through `log`. It closes,
 * and the folder goes, when the test ends. Gives the server's address.
 */
async function startServer(log: (line: string) => void, arrived = () => {}): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'log-failed-requests-'));
  await writeFile(path.join(root, 'ok.ts'), 'export const ok = 1;\n');
  const server = await createViteServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [logFailedRequests(log), stalling(arrived)],
    server: { port: 0, host: '127.0.0.1' },
  });
  onTestFinished(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (address === null || address === undefined || typeof address === 'string') {
    throw new Error('The server has no port');
  }
  return `http://127.0.0.1:${String(address.port)}`;
}

describe('logFailedRequests', () => {
  it('logs a request the server answers with an error status', async () => {
    const log = vi.fn<(line: string) => void>();
    const base = await startServer(log);
    const response = await fetch(`${base}/missing.ts?import`);
    expect(response.status).toBe(404);
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalledExactlyOnceWith(
        '[browser test server] 404: GET /missing.ts?import',
      );
    });
  });

  it('logs nothing for a request the server answers', async () => {
    const log = vi.fn<(line: string) => void>();
    const base = await startServer(log);
    const response = await fetch(`${base}/ok.ts`);
    expect(response.status).toBe(200);
    await response.text();
    await fetch(`${base}/missing.ts`);
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalledOnce();
    });
    expect(log).not.toHaveBeenCalledWith(expect.stringContaining('/ok.ts'));
  });

  it('logs a request closed before the server answered it', async () => {
    const log = vi.fn<(line: string) => void>();
    const { arrival, arrived } = arrivalSignal();
    const base = await startServer(log, arrived);
    await giveUp(`${base}/never`, arrival);
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalledExactlyOnceWith(
        '[browser test server] no answer: GET /never, closed first',
      );
    });
  });

  it('logs an answer cut off partway, with its status', async () => {
    const log = vi.fn<(line: string) => void>();
    const { arrival, arrived } = arrivalSignal();
    const base = await startServer(log, arrived);
    await giveUp(`${base}/cut`, arrival);
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalledExactlyOnceWith('[browser test server] 200, cut off: GET /cut');
    });
  });
});
