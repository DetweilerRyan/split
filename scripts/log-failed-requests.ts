// A Vite plugin that logs each request reaching Vite's middleware that the dev server answers with
// an error status, cuts off, or closes without answering. Vitest answers its own pages before this
// runs, so they aren't logged. vitest.config.ts adds it to the browser, motion and storybook
// projects, so when a test file fails to import, as in #227, the log says whether the server
// answered 404, 500, or not at all. Usage: `plugins: [logFailedRequests()]`, or
// `logFailedRequests(log)` to send the lines elsewhere.

import type { Plugin } from 'vitest/config';

/** The prefix of each line, so a reader can find them in a test run's output. */
const PREFIX = '[browser test server]';

/** Logs each failed request to the dev server through `log`, which is `console.warn` by default. */
export function logFailedRequests(log: (line: string) => void = console.warn): Plugin {
  return {
    name: 'log-failed-requests',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const what = `${request.method ?? 'GET'} ${request.url ?? ''}`;
        response.on('close', () => {
          const status = String(response.statusCode);
          if (!response.headersSent) log(`${PREFIX} no answer: ${what}, closed first`);
          else if (!response.writableFinished) log(`${PREFIX} ${status}, cut off: ${what}`);
          else if (response.statusCode >= 400) log(`${PREFIX} ${status}: ${what}`);
        });
        next();
      });
    },
  };
}
