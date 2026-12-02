import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Plugin } from 'vitest/config';
import { createViteServer } from 'vitest/node';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { logFailedRequests } from './log-failed-requests';

/** A route that never answers, so a client can give up on it. */
const NEVER: Plugin = {
  name: 'never-answers',
  configureServer(server) {
    server.middlewares.use('/never', () => undefined);
  },
};

/**
 * A real Vite dev server, serving a folder with `ok.ts` in it, that logs through `log`. It closes,
 * and the folder goes, when the test ends. Gives the server's address.
 */
async function startServer(log: (line: string) => void): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'log-failed-requests-'));
  await writeFile(path.join(root, 'ok.ts'), 'export const ok = 1;\n');
  const server = await createViteServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [logFailedRequests(log), NEVER],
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
    const base = await startServer(log);
    const sent = request(`${base}/never`);
    sent.on('error', () => undefined);
    sent.end();
    // Long enough for the request to reach the server, which then never answers it.
    setTimeout(() => sent.destroy(), 200);
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalledExactlyOnceWith(
        '[browser test server] no answer: GET /never, closed first',
      );
    });
  });
});
